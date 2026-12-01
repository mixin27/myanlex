import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient, type Prisma } from '../../generated/prisma/client.js';
import type { PaymentProvider } from '../../common/billing/payment-provider.js';
import {
  SYSTEM_ACTOR,
  billingContacts,
  recordPaymentInTransaction,
  voidInTransaction,
  type InvoiceWithLines,
} from './billing-invoices.js';
import { applyPlanChange } from './plan-admin.js';
import { databaseTime } from './prisma-quota.repository.js';

/**
 * Checkout (ADR 0026, "Checkout"): invoices sent to a payment provider and
 * settled by its verified callbacks. Every payment still goes through
 * recordPaymentInTransaction; a checkout plan change is applied in the same
 * transaction as the payment of its proration invoice.
 */

/** A checkout plan change left unpaid this long expires (its invoice is voided). */
export const CHECKOUT_TTL_MS = 24 * 60 * 60 * 1000;
/** A pending attempt is reused only if it has at least this long left. */
const REUSE_MARGIN_MS = 60 * 1000;

export class CheckoutError extends Error {
  constructor(
    readonly code: 'not_found' | 'not_open',
    message: string,
  ) {
    super(message);
  }
}

export interface AttemptView {
  readonly provider: string;
  readonly externalRef: string;
  readonly status: 'pending' | 'paid' | 'failed' | 'expired';
  readonly invoiceNumber: string;
  readonly amountMinor: bigint;
  readonly currency: string;
  readonly redirectUrl: string | null;
  readonly qrPayload: string | null;
  readonly expiresAt: Date;
}

export type CallbackOutcome =
  | {
      readonly outcome: 'paid';
      readonly invoice: InvoiceWithLines;
      readonly restored: string | null;
      /** The plan a checkout plan change moved to, if this paid one. */
      readonly appliedPlan: string | null;
    }
  /** Replays of a callback already handled. */
  | { readonly outcome: 'duplicate' }
  /** No attempt with this reference. */
  | { readonly outcome: 'unknown' }
  /** Amount, currency or invoice differ from the attempt: not recorded. */
  | { readonly outcome: 'mismatch' }
  /** Money arrived for an invoice no longer open: needs a refund by hand. */
  | { readonly outcome: 'late'; readonly invoiceNumber: string }
  | {
      readonly outcome: 'failed';
      readonly invoiceNumber: string;
      readonly cancelledChange: boolean;
    };

const toView = (
  attempt: Prisma.PaymentAttemptGetPayload<{
    include: { invoice: { select: { number: true } } };
  }>,
): AttemptView => ({
  provider: attempt.provider,
  externalRef: attempt.externalRef,
  status: attempt.status as AttemptView['status'],
  invoiceNumber: attempt.invoice.number,
  amountMinor: attempt.amountMinor,
  currency: attempt.currency.trim(),
  redirectUrl: attempt.redirectUrl,
  qrPayload: attempt.qrPayload,
  expiresAt: attempt.expiresAt,
});

export class Checkouts {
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

  onApplicationShutdown() {
    return this.close();
  }

  contacts(organizationId: string) {
    return billingContacts(this.client, organizationId);
  }

  /**
   * Starts (or reuses) a payment for an open invoice. The provider is called
   * outside any transaction; two concurrent starts can create two attempts,
   * and a second payment for an already-paid invoice is reported as `late`.
   */
  async start(input: {
    organizationId: string;
    invoiceNumber: string;
    provider: PaymentProvider;
    userId: string | null;
    customerEmail: string;
    returnUrl: string;
  }): Promise<AttemptView> {
    const invoice = await this.client.invoice.findFirst({
      where: {
        organizationId: input.organizationId,
        number: input.invoiceNumber,
      },
      include: { organization: { select: { name: true } } },
    });
    if (!invoice) throw new CheckoutError('not_found', 'Invoice not found.');
    if (invoice.status !== 'open')
      throw new CheckoutError(
        'not_open',
        `Invoice ${invoice.number} is ${invoice.status}.`,
      );
    const now = await this.client.$transaction((tx) => databaseTime(tx));
    const reusable = await this.client.paymentAttempt.findFirst({
      where: {
        invoiceId: invoice.id,
        provider: input.provider.name,
        status: 'pending',
        expiresAt: { gt: new Date(now.getTime() + REUSE_MARGIN_MS) },
      },
      orderBy: { createdAt: 'desc' },
      include: { invoice: { select: { number: true } } },
    });
    if (reusable) return toView(reusable);

    const created = await input.provider.createPayment({
      number: invoice.number,
      organizationId: invoice.organizationId,
      currency: invoice.currency.trim(),
      totalMinor: invoice.totalMinor,
      description: `MyanLex invoice ${invoice.number} (${invoice.organization.name})`,
      customerEmail: input.customerEmail,
      returnUrl: input.returnUrl,
    });
    return this.client.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM invoices WHERE id = ${invoice.id}::uuid FOR UPDATE`;
      if (locked?.status !== 'open')
        throw new CheckoutError(
          'not_open',
          `Invoice ${invoice.number} is ${locked?.status ?? 'gone'}.`,
        );
      const attempt = await tx.paymentAttempt.create({
        data: {
          invoiceId: invoice.id,
          organizationId: invoice.organizationId,
          provider: input.provider.name,
          externalRef: created.externalRef,
          amountMinor: invoice.totalMinor,
          currency: invoice.currency,
          redirectUrl: created.redirectUrl ?? null,
          qrPayload: created.qrPayload ?? null,
          expiresAt:
            created.expiresAt ?? new Date(now.getTime() + CHECKOUT_TTL_MS),
          createdByUserId: input.userId,
          createdAt: await databaseTime(tx),
        },
        include: { invoice: { select: { number: true } } },
      });
      return toView(attempt);
    });
  }

  /** An attempt of this organization, for the test checkout page. */
  async attempt(organizationId: string, provider: string, externalRef: string) {
    const attempt = await this.client.paymentAttempt.findFirst({
      where: { organizationId, provider, externalRef },
      include: { invoice: { select: { number: true } } },
    });
    return attempt ? toView(attempt) : null;
  }

  /** A verified "paid" callback. Idempotent per (provider, reference). */
  complete(
    provider: string,
    paid: {
      readonly externalRef: string;
      readonly invoiceNumber: string;
      readonly amountMinor: bigint;
      readonly currency: string;
    },
  ): Promise<CallbackOutcome> {
    return this.client.$transaction(async (tx) => {
      const attempt = await lockAttempt(tx, provider, paid.externalRef);
      if (!attempt) return { outcome: 'unknown' } as const;
      if (attempt.status === 'paid') return { outcome: 'duplicate' } as const;
      const now = await databaseTime(tx);
      const finish = (status: 'paid' | 'failed', reason?: string) =>
        tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status, completedAt: now, failureReason: reason ?? null },
        });
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: attempt.invoiceId },
      });
      if (
        paid.invoiceNumber !== invoice.number ||
        paid.amountMinor !== attempt.amountMinor ||
        paid.currency !== attempt.currency.trim()
      ) {
        await finish('failed', 'Amount, currency or invoice mismatch');
        return { outcome: 'mismatch' } as const;
      }
      // Even an expired attempt is honoured while the invoice is open: the
      // money arrived.
      if (invoice.status !== 'open') {
        await finish('failed', `Paid after the invoice was ${invoice.status}`);
        return { outcome: 'late', invoiceNumber: invoice.number } as const;
      }
      const { restored } = await recordPaymentInTransaction(tx, {
        invoiceNumber: invoice.number,
        method: 'provider',
        provider,
        externalRef: paid.externalRef,
        amountMinor: paid.amountMinor,
        currency: invoice.currency,
        actorEmail: SYSTEM_ACTOR,
      });
      let appliedPlan: string | null = null;
      if (invoice.planChangeId) {
        const change = await tx.planChange.findUnique({
          where: { id: invoice.planChangeId },
          select: { status: true },
        });
        if (change?.status === 'awaiting_payment') {
          const applied = await applyPlanChange(tx, invoice.planChangeId, {
            actorEmail: SYSTEM_ACTOR,
            note: `Paid at checkout (${invoice.number})`,
            paidInvoiceId: invoice.id,
          });
          appliedPlan = applied.change.plan.slug;
        }
      }
      await finish('paid');
      const loaded = await tx.invoice.findUniqueOrThrow({
        where: { id: invoice.id },
      });
      const lines = await tx.invoiceLine.findMany({
        where: { invoiceId: invoice.id },
        orderBy: { position: 'asc' },
      });
      const payments = await tx.payment.findMany({
        where: { invoiceId: invoice.id },
        orderBy: { receivedAt: 'asc' },
      });
      const organization = await tx.organization.findUniqueOrThrow({
        where: { id: invoice.organizationId },
        select: { slug: true, name: true },
      });
      return {
        outcome: 'paid',
        invoice: { ...loaded, lines, payments, organization },
        restored,
        appliedPlan,
      } as const;
    });
  }

  /**
   * A verified "failed" callback (declined or abandoned). A checkout plan
   * change ends with it: its invoice is voided and the change cancelled.
   */
  fail(
    provider: string,
    failed: { readonly externalRef: string; readonly reason: string },
  ): Promise<CallbackOutcome> {
    return this.client.$transaction(async (tx) => {
      const attempt = await lockAttempt(tx, provider, failed.externalRef);
      if (!attempt) return { outcome: 'unknown' } as const;
      if (attempt.status !== 'pending')
        return { outcome: 'duplicate' } as const;
      const now = await databaseTime(tx);
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: 'failed',
          completedAt: now,
          failureReason: failed.reason.slice(0, 200),
        },
      });
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: attempt.invoiceId },
      });
      const cancelledChange = await endCheckout(
        tx,
        invoice,
        'cancelled',
        'Checkout payment declined',
      );
      return {
        outcome: 'failed',
        invoiceNumber: invoice.number,
        cancelledChange,
      } as const;
    });
  }

  /**
   * Expires pending attempts past their time, and checkout plan changes left
   * unpaid for CHECKOUT_TTL_MS (voiding their invoices). Idempotent.
   */
  async expire() {
    const now = await this.client.$transaction((tx) => databaseTime(tx));
    const attempts = await this.client.paymentAttempt.updateMany({
      where: { status: 'pending', expiresAt: { lt: now } },
      data: { status: 'expired', completedAt: now, failureReason: 'Expired' },
    });
    const stale = await this.client.planChange.findMany({
      where: {
        channel: 'checkout',
        status: 'awaiting_payment',
        createdAt: { lt: new Date(now.getTime() - CHECKOUT_TTL_MS) },
      },
      select: { id: true },
    });
    let checkouts = 0;
    for (const { id } of stale)
      checkouts += await this.client.$transaction(async (tx) => {
        const invoice = await tx.invoice.findFirst({
          where: { planChangeId: id },
          orderBy: { issuedAt: 'desc' },
        });
        if (!invoice) return 0;
        return (await endCheckout(tx, invoice, 'expired', 'Checkout expired'))
          ? 1
          : 0;
      });
    return { attempts: attempts.count, checkouts };
  }
}

async function lockAttempt(
  tx: Prisma.TransactionClient,
  provider: string,
  externalRef: string,
) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM payment_attempts
    WHERE provider = ${provider} AND external_ref = ${externalRef}
    FOR UPDATE`;
  return row
    ? tx.paymentAttempt.findUniqueOrThrow({ where: { id: row.id } })
    : null;
}

/**
 * Ends an unpaid checkout plan change: voids its open invoice and marks the
 * change `status`. Returns false when the invoice isn't a waiting checkout's.
 */
async function endCheckout(
  tx: Prisma.TransactionClient,
  invoice: { id: string; status: string; planChangeId: string | null },
  status: 'cancelled' | 'expired',
  reason: string,
) {
  if (!invoice.planChangeId || invoice.status !== 'open') return false;
  const [change] = await tx.$queryRaw<
    { id: string; status: string; organization_id: string }[]
  >`
    SELECT id, status, organization_id FROM plan_changes
    WHERE id = ${invoice.planChangeId}::uuid FOR UPDATE`;
  if (change?.status !== 'awaiting_payment') return false;
  await voidInTransaction(tx, invoice.id, reason, SYSTEM_ACTOR);
  const now = await databaseTime(tx);
  const updated = await tx.planChange.update({
    where: { id: change.id },
    data: {
      status,
      decidedAt: now,
      decidedBy: SYSTEM_ACTOR,
      decisionNote: reason,
    },
    include: { plan: { select: { slug: true } } },
  });
  await tx.auditEvent.create({
    data: {
      organizationId: change.organization_id,
      actorUserId: null,
      actorEmail: SYSTEM_ACTOR,
      action:
        status === 'expired'
          ? 'billing.plan_change_expired'
          : 'billing.plan_change_cancelled',
      targetType: 'organization',
      targetId: change.organization_id,
      metadata: {
        changeId: change.id,
        channel: 'checkout',
        from: updated.fromPlanSlug,
        to: updated.plan.slug,
        reason,
      },
    },
  });
  return true;
}
