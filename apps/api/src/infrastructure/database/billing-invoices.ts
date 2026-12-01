import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { PrismaClient, type Prisma } from '../../generated/prisma/client.js';
import {
  PAYMENT_TERMS_DAYS,
  REMINDER_DAYS,
  monthStartOf,
  monthlyDrafts,
  nextMonthStartOf,
  prorationLine,
  sumLines,
  type InvoiceLineDraft,
} from '../../common/billing/invoicing.js';
import type { PlanTerms, StoredCharges } from '../../common/billing/pricing.js';
import { databaseTime, readPlan } from './prisma-quota.repository.js';
import { PlanAdminError, assignInTransaction } from './plan-admin.js';
import type { BillTo } from '../../modules/platform/billing-profile.js';
import {
  REPORT_GRACE_DAYS,
  walletNames,
  type PaymentReportRecord,
  type Wallet,
} from '../../modules/platform/payment-report.js';
import type { ReceiptType } from '../../common/billing/receipt-file.js';
import {
  reportColumns,
  toReportRecord,
} from './prisma-payment-report.repository.js';

/**
 * Invoices and payments (ADR 0026). Used by the operator scripts and by
 * applyPlanChange; payment providers will call recordPayment from their
 * verified callbacks.
 */
export const SYSTEM_ACTOR = 'billing-system@myanlex.invalid';
const DAY_MS = 86_400_000;

export type InvoiceWithLines = Prisma.InvoiceGetPayload<{
  include: {
    lines: true;
    payments: true;
    organization: { select: { slug: true; name: true } };
  };
}>;

const withDetails = {
  lines: { orderBy: { position: 'asc' } },
  payments: { orderBy: { receivedAt: 'asc' } },
  organization: { select: { slug: true, name: true } },
} as const;

/**
 * An invoice with its lines, payments and organization, loaded one query at a
 * time: inside an interactive transaction (one connection), a multi-relation
 * include would run queries concurrently on that connection.
 */
async function loadInvoice(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<InvoiceWithLines> {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id } });
  const lines = await tx.invoiceLine.findMany({
    where: { invoiceId: id },
    orderBy: { position: 'asc' },
  });
  const payments = await tx.payment.findMany({
    where: { invoiceId: id },
    orderBy: { receivedAt: 'asc' },
  });
  const organization = await tx.organization.findUniqueOrThrow({
    where: { id: invoice.organizationId },
    select: { slug: true, name: true },
  });
  return { ...invoice, lines, payments, organization };
}

/** The next gap-free number for `year`, taken under the sequence row lock. */
async function nextNumber(tx: Prisma.TransactionClient, year: number) {
  const [row] = await tx.$queryRaw<{ last_number: number }[]>`
    INSERT INTO invoice_sequences (year, last_number) VALUES (${year}, 1)
    ON CONFLICT (year) DO UPDATE SET last_number = invoice_sequences.last_number + 1
    RETURNING last_number`;
  return `MLX-${year}-${String(row!.last_number).padStart(6, '0')}`;
}

/** Issues an invoice inside the caller's transaction, with its audit event. */
export async function createInvoice(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    kind: 'monthly' | 'proration';
    periodStart: Date;
    periodEnd: Date;
    currency: string;
    lines: readonly InvoiceLineDraft[];
    planChangeId?: string | null;
    actorEmail: string;
  },
) {
  const now = await databaseTime(tx);
  const total = sumLines(input.lines);
  const invoice = await tx.invoice.create({
    data: {
      billTo: await billToSnapshot(tx, input.organizationId),
      number: await nextNumber(tx, now.getUTCFullYear()),
      organizationId: input.organizationId,
      kind: input.kind,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      currency: input.currency,
      subtotalMinor: total,
      totalMinor: total,
      issuedAt: now,
      dueAt: new Date(now.getTime() + PAYMENT_TERMS_DAYS * DAY_MS),
      planChangeId: input.planChangeId ?? null,
      lines: {
        create: input.lines.map((line, index) => ({
          position: index + 1,
          ...line,
        })),
      },
    },
  });
  await tx.auditEvent.create({
    data: {
      organizationId: input.organizationId,
      actorUserId: null,
      actorEmail: input.actorEmail,
      action: 'billing.invoice_issued',
      targetType: 'organization',
      targetId: input.organizationId,
      metadata: {
        number: invoice.number,
        kind: invoice.kind,
        currency: invoice.currency,
        totalMinor: invoice.totalMinor.toString(),
      },
    },
  });
  return loadInvoice(tx, invoice.id);
}

/**
 * The prorated invoice for a plan change applied mid-month, or null when
 * nothing is owed (a downgrade, Free, a change starting on the 1st, or a
 * plan no dearer than the current one).
 */
export async function issueProration(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    from: PlanTerms | null;
    to: PlanTerms;
    startsAt: Date;
    planChangeId: string | null;
    actorEmail: string;
  },
) {
  if (input.startsAt.getTime() === monthStartOf(input.startsAt).getTime())
    return null; // The monthly invoice covers a change on the 1st.
  const line = prorationLine(input.from, input.to, input.startsAt);
  if (!line) return null;
  return createInvoice(tx, {
    organizationId: input.organizationId,
    kind: 'proration',
    periodStart: input.startsAt,
    periodEnd: nextMonthStartOf(input.startsAt),
    currency: input.to.currency,
    lines: [line],
    planChangeId: input.planChangeId,
    actorEmail: input.actorEmail,
  });
}

/** The bill-to details in effect now, kept on the invoice as issued. */
async function billToSnapshot(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<BillTo & Prisma.InputJsonObject> {
  const organization = await tx.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { name: true },
  });
  const profile = await tx.billingProfile.findUnique({
    where: { organizationId },
  });
  return {
    name: profile?.legalName ?? organization.name,
    address: profile?.address ?? null,
    taxId: profile?.taxId ?? null,
    note: profile?.invoiceNote ?? null,
  };
}

/**
 * Invoice mail recipients: the workspace's confirmed billing emails when it
 * has any, otherwise members who can manage billing.
 */
export async function billingContacts(
  tx: Prisma.TransactionClient | PrismaClient,
  organizationId: string,
) {
  const confirmed = await tx.billingEmail.findMany({
    where: { organizationId, verifiedAt: { not: null } },
    select: { email: true },
    orderBy: { email: 'asc' },
  });
  if (confirmed.length > 0) return confirmed.map((row) => row.email);
  const rows = await tx.$queryRaw<{ email: string }[]>`
    SELECT DISTINCT u.email FROM organization_members m
    JOIN users u ON u.id = m.user_id
    JOIN role_permissions rp ON rp.role_id = m.role_id
    JOIN permissions p ON p.id = rp.permission_id AND p.key = 'billing.manage'
    WHERE m.organization_id = ${organizationId}::uuid
    ORDER BY u.email`;
  return rows.map((row) => row.email);
}

export interface MonthlyRun {
  readonly issued: InvoiceWithLines[];
  /** Workspaces whose previous month has usage but no closed statement yet. */
  readonly waitingForStatement: string[];
}

export interface DunningAction {
  readonly invoice: InvoiceWithLines;
  readonly kind: 'reminder' | 'suspended';
  readonly reminder?: number;
  readonly suspendedPlan?: string;
}

export interface PaymentInput {
  invoiceNumber: string;
  method: 'bank_transfer' | 'cash' | 'wallet' | 'provider';
  provider?: string | undefined;
  externalRef?: string | undefined;
  amountMinor?: bigint | undefined;
  currency?: string | undefined;
  note?: string | undefined;
  /** When the money arrived; defaults to now. */
  receivedAt?: Date | undefined;
  /** The payment report this payment confirms, if any. */
  reportId?: string | undefined;
  actorEmail: string;
}

export interface ReportForReview {
  readonly report: PaymentReportRecord;
  readonly invoice: {
    readonly number: string;
    readonly currency: string;
    readonly totalMinor: bigint;
    readonly status: string;
  };
  readonly organization: { readonly slug: string; readonly name: string };
}

async function lockPendingReport(
  tx: Prisma.TransactionClient,
  reportId: string,
) {
  const [locked] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM payment_reports WHERE id = ${reportId}::uuid FOR UPDATE`;
  if (!locked) throw new PlanAdminError(`No payment report ${reportId}.`);
  const report = await tx.paymentReport.findUniqueOrThrow({
    where: { id: reportId },
  });
  if (report.status !== 'pending')
    throw new PlanAdminError(
      `Payment report ${reportId} is already ${report.status}.`,
    );
  return report;
}

/**
 * Records a full payment inside the caller's transaction (see
 * InvoiceAdmin.recordPayment). A pending payment report on the invoice is
 * closed as confirmed by this payment.
 */
export async function recordPaymentInTransaction(
  tx: Prisma.TransactionClient,
  input: PaymentInput,
) {
  const actorEmail = input.actorEmail;
  const [locked] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM invoices WHERE number = ${input.invoiceNumber} FOR UPDATE`;
  if (!locked) throw new PlanAdminError(`No invoice ${input.invoiceNumber}.`);
  const invoice = await tx.invoice.findUniqueOrThrow({
    where: { id: locked.id },
  });
  if (invoice.status !== 'open')
    throw new PlanAdminError(
      `Invoice ${invoice.number} is already ${invoice.status}.`,
    );
  const amount = input.amountMinor ?? invoice.totalMinor;
  if (amount !== invoice.totalMinor)
    throw new PlanAdminError(
      `The payment must be the full ${invoice.totalMinor} (${invoice.currency} minor units); partial payments aren't supported.`,
    );
  if (input.currency && input.currency !== invoice.currency)
    throw new PlanAdminError(
      `Invoice ${invoice.number} is in ${invoice.currency}, not ${input.currency}.`,
    );
  const now = await databaseTime(tx);
  const payment = await tx.payment.create({
    data: {
      invoiceId: invoice.id,
      method: input.method,
      provider: input.provider ?? null,
      externalRef: input.externalRef ?? null,
      amountMinor: amount,
      currency: invoice.currency,
      receivedAt: input.receivedAt ?? now,
      recordedBy: actorEmail,
      note: input.note?.trim().slice(0, 500) || null,
    },
  });
  await tx.invoice.update({
    where: { id: invoice.id },
    data: { status: 'paid', paidAt: now },
  });
  // Whatever paid it, a report still waiting is settled by this payment.
  const pending = await tx.paymentReport.findFirst({
    where: { invoiceId: invoice.id, status: 'pending' },
    select: { id: true },
  });
  if (input.reportId && pending?.id !== input.reportId)
    throw new PlanAdminError(
      `Payment report ${input.reportId} is not pending.`,
    );
  if (pending)
    await tx.paymentReport.update({
      where: { id: pending.id },
      data: {
        status: 'confirmed',
        decidedAt: now,
        decidedBy: actorEmail,
        paymentId: payment.id,
      },
    });
  await tx.auditEvent.create({
    data: {
      organizationId: invoice.organizationId,
      actorUserId: null,
      actorEmail,
      action: 'billing.invoice_paid',
      targetType: 'organization',
      targetId: invoice.organizationId,
      metadata: {
        number: invoice.number,
        method: input.method,
        ...(input.provider ? { provider: input.provider } : {}),
        ...(pending ? { reportId: pending.id } : {}),
        totalMinor: invoice.totalMinor.toString(),
        currency: invoice.currency,
      },
    },
  });
  let restored: string | null = null;
  if (invoice.restoresPlanSlug) {
    const [organization] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM organizations WHERE id = ${invoice.organizationId}::uuid FOR UPDATE`;
    const current = await readPlan(tx, organization!.id, now);
    const plan = await tx.plan.findUnique({
      where: { slug: invoice.restoresPlanSlug },
    });
    // Restore only while still on Free and the plan can be assigned.
    if (current.slug === 'free' && plan && !plan.archivedAt) {
      await assignInTransaction(tx, {
        organizationId: invoice.organizationId,
        planSlug: plan.slug,
        actorEmail,
        note: `Restored after payment of ${invoice.number}`,
      });
      await tx.auditEvent.create({
        data: {
          organizationId: invoice.organizationId,
          actorUserId: null,
          actorEmail,
          action: 'billing.plan_restored',
          targetType: 'organization',
          targetId: invoice.organizationId,
          metadata: { number: invoice.number, plan: plan.slug },
        },
      });
      restored = plan.slug;
    }
  }
  return {
    invoice: await loadInvoice(tx, invoice.id),
    restored,
  };
}

/**
 * Voids an open invoice inside the caller's transaction, withdrawing a
 * waiting payment report and expiring pending payment attempts.
 */
export async function voidInTransaction(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  reason: string,
  actorEmail: string,
) {
  const [locked] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`;
  if (!locked) throw new PlanAdminError('No such invoice.');
  const invoice = await tx.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
  });
  if (invoice.status !== 'open')
    throw new PlanAdminError(
      `Invoice ${invoice.number} is already ${invoice.status}.`,
    );
  const now = await databaseTime(tx);
  await tx.invoice.update({
    where: { id: invoice.id },
    data: { status: 'void', voidedAt: now, voidReason: reason },
  });
  // A report or a provider payment can't settle a void invoice.
  await tx.paymentReport.updateMany({
    where: { invoiceId: invoice.id, status: 'pending' },
    data: { status: 'cancelled', decidedAt: now, decidedBy: actorEmail },
  });
  await tx.paymentAttempt.updateMany({
    where: { invoiceId: invoice.id, status: 'pending' },
    data: {
      status: 'expired',
      completedAt: now,
      failureReason: 'Invoice voided',
    },
  });
  await tx.auditEvent.create({
    data: {
      organizationId: invoice.organizationId,
      actorUserId: null,
      actorEmail,
      action: 'billing.invoice_voided',
      targetType: 'organization',
      targetId: invoice.organizationId,
      metadata: { number: invoice.number, reason },
    },
  });
  return loadInvoice(tx, invoice.id);
}

export class InvoiceAdmin {
  private readonly client: PrismaClient;

  constructor(databaseUrl: string) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: databaseUrl,
        connectionTimeoutMillis: 5_000,
      }),
    });
  }

  close() {
    return this.client.$disconnect();
  }

  contacts(organizationId: string) {
    return billingContacts(this.client, organizationId);
  }

  /**
   * Issues the invoices for `monthStart` (default: the current month): the
   * base fee on the plan in effect on the 1st, plus the overage of the
   * closed previous month. Idempotent per workspace, month and currency.
   */
  async issueMonthly(monthStart?: Date): Promise<MonthlyRun> {
    const now = await this.client.$transaction((tx) => databaseTime(tx));
    const month = monthStartOf(monthStart ?? now);
    if (month > now) throw new PlanAdminError('That month has not started.');
    const previous = monthStartOf(new Date(month.getTime() - DAY_MS));
    const candidates = await this.client.$queryRaw<{ id: string }[]>`
      SELECT s.organization_id AS id FROM subscriptions s
      WHERE s.status = 'active' AND s.starts_at <= ${month.toISOString()}::timestamptz
        AND (s.ends_at IS NULL OR s.ends_at > ${month.toISOString()}::timestamptz)
      UNION
      SELECT q.organization_id FROM organization_quotas q
      WHERE q.month_start = ${previous.toISOString()}::timestamptz`;
    const issued: InvoiceWithLines[] = [];
    const waitingForStatement: string[] = [];
    for (const { id: organizationId } of candidates) {
      const result = await this.client
        .$transaction(async (tx) => {
          const plan = await readPlan(tx, organizationId, month);
          const statement = await tx.usageStatement.findUnique({
            where: {
              organizationId_monthStart: {
                organizationId,
                monthStart: previous,
              },
            },
          });
          const usedLastMonth = await tx.organizationQuota.findUnique({
            where: {
              organizationId_monthStart: {
                organizationId,
                monthStart: previous,
              },
            },
          });
          if (usedLastMonth && !statement) return 'waiting' as const;
          const drafts = monthlyDrafts(
            month,
            plan,
            statement
              ? {
                  monthStart: previous,
                  planSlug: (statement.plan as { slug: string }).slug,
                  charges: statement.charges as unknown as StoredCharges | null,
                }
              : null,
          );
          const created: InvoiceWithLines[] = [];
          for (const draft of drafts) {
            const exists = await tx.invoice.findFirst({
              where: {
                organizationId,
                kind: 'monthly',
                periodStart: month,
                currency: draft.currency,
              },
            });
            if (exists) continue;
            created.push(
              await createInvoice(tx, {
                organizationId,
                kind: 'monthly',
                periodStart: month,
                periodEnd: nextMonthStartOf(month),
                currency: draft.currency,
                lines: draft.lines,
                actorEmail: SYSTEM_ACTOR,
              }),
            );
          }
          return created;
        })
        // A concurrent run issued this workspace's invoice first.
        .catch((error: unknown) => {
          if ((error as { code?: string }).code === 'P2002') return [];
          throw error;
        });
      if (result === 'waiting') {
        const organization = await this.client.organization.findUnique({
          where: { id: organizationId },
          select: { slug: true },
        });
        waitingForStatement.push(organization?.slug ?? organizationId);
      } else issued.push(...result);
    }
    return { issued, waitingForStatement };
  }

  list(filter: {
    status?: 'open' | 'overdue' | 'paid' | 'void';
    workspace?: string;
  }) {
    const now = new Date();
    return this.client.invoice.findMany({
      where: {
        ...(filter.status === 'overdue'
          ? { status: 'open', dueAt: { lt: now } }
          : filter.status
            ? { status: filter.status }
            : {}),
        ...(filter.workspace
          ? { organization: { slug: filter.workspace } }
          : {}),
      },
      orderBy: [{ issuedAt: 'desc' }, { number: 'desc' }],
      take: 200,
      include: withDetails,
    });
  }

  async show(number: string) {
    const invoice = await this.client.invoice.findUnique({
      where: { number },
      include: withDetails,
    });
    if (!invoice) throw new PlanAdminError(`No invoice ${number}.`);
    return invoice;
  }

  /**
   * Records a full payment of an open invoice and, if dunning moved the
   * workspace to Free for it, restores the invoiced plan. The single entry
   * point for bank transfers now and provider callbacks later.
   */
  async recordPayment(input: PaymentInput) {
    const actorEmail = z.email().max(320).parse(input.actorEmail);
    return this.client.$transaction((tx) =>
      recordPaymentInTransaction(tx, { ...input, actorEmail }),
    );
  }

  /** Payment reports, oldest first: pending only, or the latest 100 of any status. */
  async reports(options: { all?: boolean } = {}): Promise<ReportForReview[]> {
    const where: Prisma.PaymentReportWhereInput = options.all
      ? {}
      : { status: 'pending' };
    const order: Prisma.SortOrder = options.all ? 'desc' : 'asc';
    const rows = await this.client.paymentReport.findMany({
      where,
      orderBy: [{ reportedAt: order }, { id: order }],
      take: options.all ? 100 : 500,
      select: {
        ...reportColumns,
        invoice: {
          select: {
            number: true,
            currency: true,
            totalMinor: true,
            status: true,
            organization: { select: { slug: true, name: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      report: toReportRecord(row),
      invoice: {
        number: row.invoice.number,
        currency: row.invoice.currency.trim(),
        totalMinor: row.invoice.totalMinor,
        status: row.invoice.status,
      },
      organization: row.invoice.organization,
    }));
  }

  /** Clears receipt files of reports decided before `before`; the reports stay. */
  async clearReceipts(before: Date) {
    const { count } = await this.client.paymentReport.updateMany({
      where: { decidedAt: { lt: before }, receiptType: { not: null } },
      data: { receiptData: null, receiptType: null, receiptSize: null },
    });
    return count;
  }

  /** The receipt file of a report, or null when it has none (or it was cleared). */
  async reportReceipt(reportId: string) {
    const row = await this.client.paymentReport.findUnique({
      where: { id: reportId },
      select: {
        receiptData: true,
        receiptType: true,
        invoice: { select: { number: true } },
      },
    });
    if (!row) throw new PlanAdminError(`No payment report ${reportId}.`);
    if (!row.receiptData || !row.receiptType) return null;
    return {
      type: row.receiptType as ReceiptType,
      data: Buffer.from(row.receiptData),
      invoiceNumber: row.invoice.number,
    };
  }

  /**
   * Confirms a pending report: records the payment (received on the day the
   * customer gave) and links it to the report, in one transaction.
   */
  async confirmReport(input: { reportId: string; actorEmail: string }) {
    const actorEmail = z.email().max(320).parse(input.actorEmail);
    return this.client.$transaction(async (tx) => {
      const report = await lockPendingReport(tx, input.reportId);
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: report.invoiceId },
        select: { number: true },
      });
      const how =
        report.method === 'wallet' && report.wallet
          ? walletNames[report.wallet as Wallet]
          : 'Bank transfer';
      const paid = await recordPaymentInTransaction(tx, {
        invoiceNumber: invoice.number,
        method: report.method as 'bank_transfer' | 'wallet',
        note: `${how} ${report.reference}`,
        receivedAt: report.paidOn,
        reportId: report.id,
        actorEmail,
      });
      return paid;
    });
  }

  /** Rejects a pending report with a reason the workspace sees; dunning resumes. */
  async rejectReport(input: {
    reportId: string;
    reason: string;
    actorEmail: string;
  }) {
    const actorEmail = z.email().max(320).parse(input.actorEmail);
    const reason = input.reason.trim().slice(0, 500);
    if (!reason) throw new PlanAdminError('Give a reason for rejecting.');
    return this.client.$transaction(async (tx) => {
      const report = await lockPendingReport(tx, input.reportId);
      const now = await databaseTime(tx);
      const row = await tx.paymentReport.update({
        where: { id: report.id },
        data: {
          status: 'rejected',
          decidedAt: now,
          decidedBy: actorEmail,
          rejectReason: reason,
        },
        select: reportColumns,
      });
      await tx.auditEvent.create({
        data: {
          organizationId: report.organizationId,
          actorUserId: null,
          actorEmail,
          action: 'billing.payment_report_rejected',
          targetType: 'organization',
          targetId: report.organizationId,
          metadata: { number: row.invoice.number, reportId: report.id, reason },
        },
      });
      return {
        report: toReportRecord(row),
        invoice: await loadInvoice(tx, report.invoiceId),
      };
    });
  }

  async void(input: {
    invoiceNumber: string;
    reason: string;
    actorEmail: string;
  }) {
    const actorEmail = z.email().max(320).parse(input.actorEmail);
    const reason = input.reason.trim().slice(0, 500);
    if (!reason) throw new PlanAdminError('Give a reason for voiding.');
    return this.client.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { number: input.invoiceNumber },
      });
      if (!invoice)
        throw new PlanAdminError(`No invoice ${input.invoiceNumber}.`);
      return voidInTransaction(tx, invoice.id, reason, actorEmail);
    });
  }

  /**
   * Sends due reminders (days 0, 3 and 6 after issue) and moves workspaces
   * with an overdue invoice to Free, remembering the plan to restore on
   * payment. Idempotent: each reminder and each suspension happens once.
   */
  async runDunning(only?: readonly string[]): Promise<DunningAction[]> {
    const actions: DunningAction[] = [];
    const open = await this.client.invoice.findMany({
      where: { status: 'open', ...(only ? { id: { in: [...only] } } : {}) },
      orderBy: { issuedAt: 'asc' },
      select: { id: true },
    });
    for (const { id } of open) {
      const action = await this.client.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM invoices WHERE id = ${id}::uuid AND status = 'open' FOR UPDATE`;
        if (!locked) return [];
        const invoice = await tx.invoice.findUniqueOrThrow({ where: { id } });
        const now = await databaseTime(tx);
        const done: DunningAction[] = [];
        // A checkout's invoice is paid at checkout or expires with it; it
        // is never mailed or dunned (ADR 0026, "Checkout").
        if (invoice.planChangeId) {
          const change = await tx.planChange.findUnique({
            where: { id: invoice.planChangeId },
            select: { status: true },
          });
          if (change?.status === 'awaiting_payment') return done;
        }
        // A payment report waiting for review: no reminders, and suspension
        // waits up to REPORT_GRACE_DAYS after the report.
        const report = await tx.paymentReport.findFirst({
          where: { invoiceId: id, status: 'pending' },
          select: { reportedAt: true },
        });
        if (report) {
          const graceEnds = new Date(
            report.reportedAt.getTime() + REPORT_GRACE_DAYS * DAY_MS,
          );
          if (now < invoice.dueAt || now < graceEnds) return done;
        }
        // Overdue: suspend once; no more reminders.
        if (now >= invoice.dueAt) {
          if (invoice.restoresPlanSlug) return done;
          await tx.$queryRaw`
            SELECT id FROM organizations WHERE id = ${invoice.organizationId}::uuid FOR UPDATE`;
          const current = await readPlan(tx, invoice.organizationId, now);
          if (current.slug !== 'free') {
            await assignInTransaction(tx, {
              organizationId: invoice.organizationId,
              planSlug: 'free',
              actorEmail: SYSTEM_ACTOR,
              note: `Invoice ${invoice.number} unpaid`,
            });
            await tx.invoice.update({
              where: { id },
              data: { restoresPlanSlug: current.slug },
            });
            const updated = await loadInvoice(tx, id);
            await tx.auditEvent.create({
              data: {
                organizationId: invoice.organizationId,
                actorUserId: null,
                actorEmail: SYSTEM_ACTOR,
                action: 'billing.suspended_for_nonpayment',
                targetType: 'organization',
                targetId: invoice.organizationId,
                metadata: { number: invoice.number, plan: current.slug },
              },
            });
            done.push({
              invoice: updated,
              kind: 'suspended',
              suspendedPlan: current.slug,
            });
          }
          return done;
        }
        const age = Math.floor(
          (now.getTime() - invoice.issuedAt.getTime()) / DAY_MS,
        );
        const due = REMINDER_DAYS.filter((day) => day <= age).length;
        if (due > invoice.remindersSent) {
          await tx.invoice.update({
            where: { id },
            data: { remindersSent: due },
          });
          const updated = await loadInvoice(tx, id);
          done.push({ invoice: updated, kind: 'reminder', reminder: due });
        }
        return done;
      });
      actions.push(...action);
    }
    return actions;
  }
}
