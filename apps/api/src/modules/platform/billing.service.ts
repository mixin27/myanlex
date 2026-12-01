import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  BILLING_ISSUER,
  BILLING_NOTIFY_EMAIL,
  BILLING_PAYMENT_INSTRUCTIONS,
} from '../../common/tokens.js';
import { renderInvoicePdf } from '../../common/billing/invoice-pdf.js';
import { CheckoutService } from './checkout.service.js';
import {
  AccountAuthService,
  type MailDelivery,
} from '../account-auth/account-auth.service.js';
import { WORKSPACE_REPOSITORY } from './workspace.repository.js';
import type { WorkspaceRepository } from './workspace.repository.js';
import { requireOrganizationPermission } from './organization-access.js';
import type { AuditActor } from './audit.js';
import {
  PlanChangeError,
  USAGE_LEDGER_REPOSITORY,
  type InvoiceRecord,
  type PlanChangeRecord,
  type UsageLedgerRepository,
} from './usage-ledger.js';
import type {
  BillingDetailsBody,
  PaymentReportBody,
  PlanChangeBody,
} from './billing.schemas.js';
import {
  PAYMENT_REPORT_REPOSITORY,
  PaymentReportError,
  walletNames,
  type CreatedPaymentReport,
  type PaymentReportRecord,
  type PaymentReportRepository,
} from './payment-report.js';
import {
  MAX_RECEIPT_BYTES,
  receiptExtension,
  sniffReceipt,
} from '../../common/billing/receipt-file.js';
import { money } from '../../infrastructure/database/billing-mail.js';
import {
  BILLING_PROFILE_REPOSITORY,
  BillingProfileError,
  type BillingProfileRecord,
  type BillingProfileRepository,
  type PendingBillingEmail,
} from './billing-profile.js';
import { billingEmailConfirmation } from '../../infrastructure/database/billing-mail.js';
import { monthLabel } from './usage-statement.schemas.js';

function unavailable(cause: unknown): never {
  if (cause instanceof HttpException) throw cause;
  if (cause instanceof BillingProfileError)
    switch (cause.code) {
      case 'not_found':
        throw new NotFoundException(cause.message);
      case 'invalid_or_expired':
        throw new BadRequestException(cause.message);
      default:
        throw new ConflictException(cause.message);
    }
  if (cause instanceof PaymentReportError)
    switch (cause.code) {
      case 'not_found':
        throw new NotFoundException(cause.message);
      case 'invalid_date':
        throw new BadRequestException(cause.message);
      default:
        throw new ConflictException(cause.message);
    }
  if (cause instanceof PlanChangeError)
    switch (cause.code) {
      case 'open_change':
        throw new ConflictException(cause.message);
      case 'not_found':
        throw new NotFoundException(cause.message);
      case 'not_open':
        throw new ConflictException(cause.message);
      default:
        throw new BadRequestException(cause.message);
    }
  throw new ServiceUnavailableException('Billing is temporarily unavailable.');
}

const presentInvoice = (invoice: InvoiceRecord) => ({
  number: invoice.number,
  billTo: invoice.billTo,
  kind: invoice.kind,
  status: invoice.status,
  periodStart: invoice.periodStart.toISOString(),
  periodEnd: invoice.periodEnd.toISOString(),
  currency: invoice.currency,
  subtotalMinor: invoice.subtotalMinor.toString(),
  totalMinor: invoice.totalMinor.toString(),
  issuedAt: invoice.issuedAt.toISOString(),
  dueAt: invoice.dueAt.toISOString(),
  paidAt: invoice.paidAt?.toISOString() ?? null,
  voidedAt: invoice.voidedAt?.toISOString() ?? null,
  voidReason: invoice.voidReason,
  overdue: invoice.status === 'open' && invoice.dueAt.getTime() <= Date.now(),
  suspended: invoice.suspended,
  paymentReported: invoice.paymentReported,
  lines: invoice.lines.map((line) => ({
    kind: line.kind,
    description: line.description,
    quantity: line.quantity.toString(),
    unitMinor: line.unitMinor.toString(),
    amountMinor: line.amountMinor.toString(),
  })),
  payments: invoice.payments.map((payment) => ({
    method: payment.method,
    provider: payment.provider,
    amountMinor: payment.amountMinor.toString(),
    receivedAt: payment.receivedAt.toISOString(),
  })),
});

const presentReport = (report: PaymentReportRecord) => ({
  id: report.id,
  invoiceNumber: report.invoiceNumber,
  method: report.method,
  wallet: report.wallet,
  reference: report.reference,
  paidOn: report.paidOn,
  note: report.note,
  receipt: report.receipt,
  status: report.status,
  reporterEmail: report.reporterEmail,
  reportedAt: report.reportedAt.toISOString(),
  decidedAt: report.decidedAt?.toISOString() ?? null,
  rejectReason: report.rejectReason,
});

const presentProfile = (profile: BillingProfileRecord) => ({
  ...profile.details,
  emails: profile.emails.map((email) => ({
    id: email.id,
    email: email.email,
    status: email.status,
    sentAt: email.sentAt.toISOString(),
    confirmedAt: email.verifiedAt?.toISOString() ?? null,
  })),
});

const presentChange = (change: PlanChangeRecord) => ({
  id: change.id,
  channel: change.channel,
  status: change.status,
  fromPlanSlug: change.fromPlanSlug,
  plan: change.plan,
  timing: change.timing,
  requestedStartsAt: change.requestedStartsAt?.toISOString() ?? null,
  note: change.note,
  requesterEmail: change.requesterEmail,
  createdAt: change.createdAt.toISOString(),
  decidedAt: change.decidedAt?.toISOString() ?? null,
  decisionNote: change.decisionNote,
});

/**
 * Billing overview and plan-change requests. Requests take the approval
 * channel: an operator applies them with `pnpm billing:changes`. See
 * docs/decisions/0024-plans-and-pricing.md and 0025-plan-changes.md.
 */
@Injectable()
export class BillingService {
  constructor(
    @Inject(WORKSPACE_REPOSITORY)
    private readonly workspace: WorkspaceRepository,
    @Inject(USAGE_LEDGER_REPOSITORY)
    private readonly ledger: UsageLedgerRepository,
    @Inject(AccountAuthService) private readonly accounts: AccountAuthService,
    @Inject(BILLING_NOTIFY_EMAIL)
    private readonly notifyEmail: string | null,
    @Inject(BILLING_PAYMENT_INSTRUCTIONS)
    private readonly paymentInstructions: string | null,
    @Inject(BILLING_PROFILE_REPOSITORY)
    private readonly profiles: BillingProfileRepository,
    @Inject(PAYMENT_REPORT_REPOSITORY)
    private readonly reports: PaymentReportRepository,
    @Inject(BILLING_ISSUER)
    private readonly issuer: { name: string | null; address: string | null },
    @Inject(CheckoutService) private readonly checkout: CheckoutService,
  ) {}

  async overview(userId: string, organizationId: string) {
    const access = await requireOrganizationPermission(
      this.workspace,
      userId,
      organizationId,
      'billing.read',
    );
    const billing = await this.ledger
      .billing(organizationId)
      .catch(unavailable);
    const profile = await this.profiles
      .profile(organizationId)
      .catch(unavailable);
    const now = billing.now.getTime();
    const changes = billing.changes.map(presentChange);
    return {
      organizationId,
      generatedAt: billing.now.toISOString(),
      plan: billing.plan,
      currentMonth: {
        month: monthLabel(billing.month.monthStart),
        timezone: 'UTC' as const,
        totals: {
          requests: billing.month.requests.toString(),
          characters: billing.month.characters.toString(),
        },
        charges: { ...billing.month.charges, estimated: true },
      },
      subscriptions: billing.subscriptions.map((period) => ({
        id: period.id,
        plan: period.plan,
        startsAt: period.startsAt.toISOString(),
        endsAt: period.endsAt?.toISOString() ?? null,
        status:
          period.startsAt.getTime() > now
            ? ('scheduled' as const)
            : period.endsAt && period.endsAt.getTime() <= now
              ? ('ended' as const)
              : ('current' as const),
        note: period.note,
      })),
      publicPlans: billing.publicPlans,
      freeChange: billing.freeChange,
      outstanding: billing.outstanding.map((balance) => ({
        currency: balance.currency,
        totalMinor: balance.totalMinor.toString(),
        invoices: balance.invoices,
        oldestDueAt: balance.oldestDueAt.toISOString(),
        overdue: balance.overdue,
        reported: balance.reported,
      })),
      suspended: billing.suspended,
      usageAlerts: billing.usageAlerts.map((alert) => ({
        kind: alert.kind,
        dimension: alert.dimension,
        used: alert.used.toString(),
        limit: alert.limit.toString(),
        createdAt: alert.createdAt.toISOString(),
      })),
      paymentInstructions: this.paymentInstructions,
      /** Online payment, when a provider is configured. */
      checkout: this.checkout.available(),
      changes,
      openChange:
        changes.find(
          (change) =>
            change.status === 'pending' || change.status === 'awaiting_payment',
        ) ?? null,
      canRequestChange: access.permissions.includes('billing.manage'),
      profile: presentProfile(profile),
    };
  }

  async updateDetails(
    actor: AuditActor,
    organizationId: string,
    body: BillingDetailsBody,
  ) {
    await this.manage(actor, organizationId);
    return presentProfile(
      await this.profiles
        .updateDetails(organizationId, actor, body)
        .catch(unavailable),
    );
  }

  async addEmail(actor: AuditActor, organizationId: string, email: string) {
    await this.manage(actor, organizationId);
    return this.sendConfirmation(
      await this.profiles
        .addEmail(organizationId, actor, email)
        .catch(unavailable),
    );
  }

  async resendEmail(actor: AuditActor, organizationId: string, id: string) {
    await this.manage(actor, organizationId);
    return this.sendConfirmation(
      await this.profiles.resendEmail(organizationId, id).catch(unavailable),
    );
  }

  async removeEmail(actor: AuditActor, organizationId: string, id: string) {
    await this.manage(actor, organizationId);
    await this.profiles
      .removeEmail(organizationId, actor, id)
      .catch(unavailable);
  }

  /** Public: whoever holds the mailbox confirms with the emailed token. */
  async confirmEmail(token: string) {
    const confirmed = await this.profiles
      .confirmEmail(token)
      .catch(unavailable);
    return { workspace: confirmed.organizationName, email: confirmed.email };
  }

  private manage(actor: AuditActor, organizationId: string) {
    return requireOrganizationPermission(
      this.workspace,
      actor.userId,
      organizationId,
      'billing.manage',
    );
  }

  /** Best-effort: the address stays pending if mail fails; resend later. */
  private async sendConfirmation(pending: PendingBillingEmail) {
    const base = this.accounts.publicURL;
    const delivery: MailDelivery = base
      ? await this.accounts.sendMail({
          to: pending.email.email,
          ...billingEmailConfirmation(
            pending.organizationName,
            pending.token,
            base,
          ),
        })
      : 'disabled';
    return {
      id: pending.email.id,
      email: pending.email.email,
      status: pending.email.status,
      sentAt: pending.email.sentAt.toISOString(),
      confirmedAt: null,
      delivery,
    };
  }

  async invoices(
    userId: string,
    organizationId: string,
    query: { before?: string | undefined; limit: number },
  ) {
    await requireOrganizationPermission(
      this.workspace,
      userId,
      organizationId,
      'billing.read',
    );
    const rows = await this.ledger
      .invoices(organizationId, query.before ?? null, query.limit + 1)
      .catch(unavailable);
    const items = rows.slice(0, query.limit).map(presentInvoice);
    return {
      items,
      nextCursor: rows.length > query.limit ? items.at(-1)!.number : null,
    };
  }

  async invoice(userId: string, organizationId: string, number: string) {
    await requireOrganizationPermission(
      this.workspace,
      userId,
      organizationId,
      'billing.read',
    );
    const invoice = await this.ledger
      .invoice(organizationId, number)
      .catch(unavailable);
    if (!invoice) throw new NotFoundException('Invoice not found.');
    const reports = await this.reports
      .forInvoice(organizationId, number)
      .catch(unavailable);
    return {
      ...presentInvoice(invoice),
      paymentInstructions: this.paymentInstructions,
      paymentReports: (reports ?? []).map(presentReport),
      /** The provider Pay now uses, while the invoice is open. */
      payOnline: invoice.status === 'open' ? this.checkout.available() : null,
    };
  }

  /** The invoice as a PDF, as attached to invoice and receipt email. */
  async invoicePdf(userId: string, organizationId: string, number: string) {
    const organization = await requireOrganizationPermission(
      this.workspace,
      userId,
      organizationId,
      'billing.read',
    );
    const invoice = await this.ledger
      .invoice(organizationId, number)
      .catch(unavailable);
    if (!invoice) throw new NotFoundException('Invoice not found.');
    return renderInvoicePdf(
      {
        ...invoice,
        billTo: invoice.billTo ?? {
          name: organization.name,
          address: null,
          taxId: null,
          note: null,
        },
      },
      {
        paymentInstructions: this.paymentInstructions,
        issuerName: this.issuer.name,
        issuerAddress: this.issuer.address,
      },
    );
  }

  /** A workspace reports that it paid an open invoice; an operator reviews it. */
  async reportPayment(
    actor: AuditActor,
    organizationId: string,
    number: string,
    body: PaymentReportBody,
  ) {
    await this.manage(actor, organizationId);
    let receipt = null;
    if (body.receipt) {
      const data = Buffer.from(body.receipt.data, 'base64');
      if (data.length > MAX_RECEIPT_BYTES)
        throw new BadRequestException('The receipt must be 2 MB or smaller.');
      if (sniffReceipt(data) !== body.receipt.contentType)
        throw new BadRequestException(
          'The receipt must be a JPEG, PNG or PDF file of the type it claims.',
        );
      receipt = { type: body.receipt.contentType, data };
    }
    const created = await this.reports
      .create(organizationId, number, actor, {
        method: body.method,
        wallet: body.wallet ?? null,
        reference: body.reference,
        paidOn: body.paidOn,
        note: body.note ?? null,
        receipt,
      })
      .catch(unavailable);
    const notification = await this.notifyReport(created);
    return { ...presentReport(created.report), notification };
  }

  async cancelReport(actor: AuditActor, organizationId: string, id: string) {
    await this.manage(actor, organizationId);
    return presentReport(
      await this.reports.cancel(organizationId, id, actor).catch(unavailable),
    );
  }

  async receipt(userId: string, organizationId: string, id: string) {
    await requireOrganizationPermission(
      this.workspace,
      userId,
      organizationId,
      'billing.read',
    );
    const file = await this.reports
      .receipt(organizationId, id)
      .catch(unavailable);
    if (!file) throw new NotFoundException('Receipt not found.');
    return {
      ...file,
      filename: `${file.invoiceNumber}-receipt.${receiptExtension[file.type]}`,
    };
  }

  /** Best-effort email to the operator; never fails the report. */
  private async notifyReport({
    report,
    organizationName,
    invoice,
  }: CreatedPaymentReport): Promise<MailDelivery> {
    if (!this.notifyEmail) return 'disabled';
    const how =
      report.method === 'wallet' && report.wallet
        ? walletNames[report.wallet]
        : 'Bank transfer';
    return this.accounts.sendMail({
      to: this.notifyEmail,
      subject: `Payment reported: ${organizationName}, ${invoice.number}`,
      text: [
        `${report.reporterEmail ?? 'A member'} reported paying ${invoice.number} (${money(invoice.totalMinor, invoice.currency)}) for "${organizationName}".`,
        `Method: ${how}`,
        `Reference: ${report.reference}`,
        `Paid on: ${report.paidOn}`,
        `Receipt: ${report.receipt ? 'attached to the report' : 'none'}`,
        ...(report.note ? ['', `Note: ${report.note}`] : []),
        '',
        'Review it with: pnpm billing:payments list',
        `Report id: ${report.id}`,
      ].join('\n'),
    });
  }

  async requestChange(
    actor: AuditActor,
    organizationId: string,
    body: PlanChangeBody,
  ) {
    const organization = await requireOrganizationPermission(
      this.workspace,
      actor.userId,
      organizationId,
      'billing.manage',
    );
    const change = await this.ledger
      .requestPlanChange(organizationId, actor, body, {
        checkout: this.checkout.available() !== null,
      })
      .catch(unavailable);
    // Self-service upgrade: pay now. If the provider can't start, the
    // invoice can still be paid from its page until the checkout expires.
    if (change.checkoutInvoice) {
      const checkout = await this.checkout
        .start(actor, organizationId, change.checkoutInvoice)
        .then(
          (attempt) => ({
            invoiceNumber: attempt.invoiceNumber,
            redirectUrl: attempt.redirectUrl,
            qrPayload: attempt.qrPayload,
            expiresAt: attempt.expiresAt.toISOString(),
          }),
          () => ({
            invoiceNumber: change.checkoutInvoice!,
            redirectUrl: null,
            qrPayload: null,
            expiresAt: null,
          }),
        );
      return { ...presentChange(change), notification: 'disabled', checkout };
    }
    const notification = await this.notify(organization.name, change);
    return { ...presentChange(change), notification, checkout: null };
  }

  async cancelChange(
    actor: AuditActor,
    organizationId: string,
    changeId: string,
  ) {
    await requireOrganizationPermission(
      this.workspace,
      actor.userId,
      organizationId,
      'billing.manage',
    );
    return presentChange(
      await this.ledger
        .cancelPlanChange(organizationId, changeId, actor)
        .catch(unavailable),
    );
  }

  /** Best-effort email to the operator's billing address; never fails the request. */
  private async notify(
    organizationName: string,
    change: PlanChangeRecord,
  ): Promise<MailDelivery> {
    if (!this.notifyEmail) return 'disabled';
    return this.accounts.sendMail({
      to: this.notifyEmail,
      subject: `Plan change request: ${organizationName} → ${change.plan.name}`,
      text: [
        `${change.requesterEmail} asked to move "${organizationName}" from ${change.fromPlanSlug} to ${change.plan.slug}.`,
        `Start: ${
          change.requestedStartsAt
            ? change.requestedStartsAt.toISOString().slice(0, 10) + ' (UTC)'
            : 'when approved'
        }`,
        ...(change.note ? ['', `Note: ${change.note}`] : []),
        '',
        `Review it with: pnpm billing:changes list`,
        `Change id: ${change.id}`,
      ].join('\n'),
    });
  }
}
