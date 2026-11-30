import type { ReceiptType } from '../../common/billing/receipt-file.js';
import type { AuditActor } from './audit.js';

/**
 * Payment reports (ADR 0026, "Payment reports"): a workspace says it paid an
 * open invoice by bank or wallet transfer, optionally attaching a receipt. An
 * operator confirms it (recording the payment) or rejects it with
 * `pnpm billing:payments`. One report per invoice waits at a time.
 */

export const PAYMENT_REPORT_REPOSITORY = Symbol('PAYMENT_REPORT_REPOSITORY');

export const PAYMENT_REPORT_METHODS = ['bank_transfer', 'wallet'] as const;
export type PaymentReportMethod = (typeof PAYMENT_REPORT_METHODS)[number];

export const WALLETS = [
  'kbzpay',
  'wavepay',
  'ayapay',
  'cbpay',
  'other',
] as const;
export type Wallet = (typeof WALLETS)[number];

export const walletNames: Record<Wallet, string> = {
  kbzpay: 'KBZPay',
  wavepay: 'WavePay',
  ayapay: 'AYA Pay',
  cbpay: 'CB Pay',
  other: 'Other wallet',
};

export type PaymentReportStatus =
  'pending' | 'confirmed' | 'rejected' | 'cancelled';

/** Dunning waits this long after a report before suspending (ADR 0026). */
export const REPORT_GRACE_DAYS = 3;

export interface PaymentReportRecord {
  readonly id: string;
  readonly invoiceNumber: string;
  readonly method: PaymentReportMethod;
  readonly wallet: Wallet | null;
  readonly reference: string;
  /** YYYY-MM-DD, as the customer gave it. */
  readonly paidOn: string;
  readonly note: string | null;
  readonly receipt: {
    readonly type: ReceiptType;
    readonly size: number;
  } | null;
  readonly status: PaymentReportStatus;
  readonly reporterEmail: string | null;
  readonly reportedAt: Date;
  readonly decidedAt: Date | null;
  readonly rejectReason: string | null;
}

export interface NewPaymentReport {
  readonly method: PaymentReportMethod;
  readonly wallet: Wallet | null;
  readonly reference: string;
  readonly paidOn: string;
  readonly note: string | null;
  readonly receipt: {
    readonly type: ReceiptType;
    readonly data: Buffer;
  } | null;
}

export interface CreatedPaymentReport {
  readonly report: PaymentReportRecord;
  readonly organizationName: string;
  readonly invoice: {
    readonly number: string;
    readonly currency: string;
    readonly totalMinor: bigint;
  };
}

export type PaymentReportErrorCode =
  'not_found' | 'not_open' | 'pending_exists' | 'invalid_date';

export class PaymentReportError extends Error {
  constructor(
    readonly code: PaymentReportErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface PaymentReportRepository {
  /** The invoice's reports, newest first; null when the invoice isn't the organization's. */
  forInvoice(
    organizationId: string,
    invoiceNumber: string,
  ): Promise<PaymentReportRecord[] | null>;
  create(
    organizationId: string,
    invoiceNumber: string,
    actor: AuditActor,
    input: NewPaymentReport,
  ): Promise<CreatedPaymentReport>;
  /** Withdraws a pending report. */
  cancel(
    organizationId: string,
    reportId: string,
    actor: AuditActor,
  ): Promise<PaymentReportRecord>;
  receipt(
    organizationId: string,
    reportId: string,
  ): Promise<{
    readonly type: ReceiptType;
    readonly data: Buffer;
    readonly invoiceNumber: string;
  } | null>;
}
