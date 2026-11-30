import type { OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import {
  Prisma,
  PrismaClient,
  type PaymentReport,
} from '../../generated/prisma/client.js';
import type { ReceiptType } from '../../common/billing/receipt-file.js';
import type { AuditActor } from '../../modules/platform/audit.js';
import {
  PaymentReportError,
  type NewPaymentReport,
  type PaymentReportMethod,
  type PaymentReportRecord,
  type PaymentReportRepository,
  type PaymentReportStatus,
  type Wallet,
} from '../../modules/platform/payment-report.js';
import { recordAudit } from './audit-writer.js';
import { databaseTime } from './prisma-quota.repository.js';

const DAY_MS = 86_400_000;
/** A transfer may precede the invoice (e.g. paid while an upgrade was reviewed). */
export const REPORT_LOOKBACK_DAYS = 31;

/** Everything except the receipt bytes. */
export const reportColumns = {
  id: true,
  invoiceId: true,
  method: true,
  wallet: true,
  reference: true,
  paidOn: true,
  note: true,
  receiptType: true,
  receiptSize: true,
  status: true,
  reportedAt: true,
  decidedAt: true,
  rejectReason: true,
  invoice: { select: { number: true } },
  reportedBy: { select: { email: true } },
} as const satisfies Prisma.PaymentReportSelect;

export type ReportRow = Prisma.PaymentReportGetPayload<{
  select: typeof reportColumns;
}>;

export const utcDate = (date: Date) => date.toISOString().slice(0, 10);

export function toReportRecord(row: ReportRow): PaymentReportRecord {
  return {
    id: row.id,
    invoiceNumber: row.invoice.number,
    method: row.method as PaymentReportMethod,
    wallet: row.wallet as Wallet | null,
    reference: row.reference,
    paidOn: utcDate(row.paidOn),
    note: row.note,
    receipt:
      row.receiptType && row.receiptSize
        ? { type: row.receiptType as ReceiptType, size: row.receiptSize }
        : null,
    status: row.status as PaymentReportStatus,
    reporterEmail: row.reportedBy?.email ?? null,
    reportedAt: row.reportedAt,
    decidedAt: row.decidedAt,
    rejectReason: row.rejectReason,
  };
}

const isPendingConflict = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

export class PrismaPaymentReportRepository
  implements PaymentReportRepository, OnApplicationShutdown
{
  private readonly client: PrismaClient;

  constructor(databaseUrl: string) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: databaseUrl,
        connectionTimeoutMillis: 5_000,
      }),
    });
  }

  async onApplicationShutdown() {
    await this.client.$disconnect();
  }

  async forInvoice(organizationId: string, invoiceNumber: string) {
    const invoice = await this.client.invoice.findFirst({
      where: { organizationId, number: invoiceNumber },
      select: { id: true },
    });
    if (!invoice) return null;
    const rows = await this.client.paymentReport.findMany({
      where: { invoiceId: invoice.id },
      orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
      select: reportColumns,
    });
    return rows.map(toReportRecord);
  }

  async create(
    organizationId: string,
    invoiceNumber: string,
    actor: AuditActor,
    input: NewPaymentReport,
  ) {
    try {
      return await this.client.$transaction(async (tx) => {
        const [invoice] = await tx.$queryRaw<
          {
            id: string;
            status: string;
            currency: string;
            total_minor: bigint;
            issued_at: Date;
            name: string;
          }[]
        >`
          SELECT i.id, i.status, i.currency, i.total_minor, i.issued_at, o.name
          FROM invoices i JOIN organizations o ON o.id = i.organization_id
          WHERE i.organization_id = ${organizationId}::uuid AND i.number = ${invoiceNumber}
          FOR UPDATE OF i`;
        if (!invoice)
          throw new PaymentReportError('not_found', 'Invoice not found.');
        if (invoice.status !== 'open')
          throw new PaymentReportError(
            'not_open',
            `Invoice ${invoiceNumber} is ${invoice.status}; only open invoices take payment reports.`,
          );
        const now = await databaseTime(tx);
        const earliest = utcDate(
          new Date(invoice.issued_at.getTime() - REPORT_LOOKBACK_DAYS * DAY_MS),
        );
        if (input.paidOn > utcDate(now))
          throw new PaymentReportError(
            'invalid_date',
            'The payment date cannot be in the future.',
          );
        if (input.paidOn < earliest)
          throw new PaymentReportError(
            'invalid_date',
            `The payment date must be on or after ${earliest}.`,
          );
        const row = await tx.paymentReport.create({
          data: {
            invoiceId: invoice.id,
            organizationId,
            method: input.method,
            wallet: input.method === 'wallet' ? input.wallet : null,
            reference: input.reference,
            paidOn: new Date(`${input.paidOn}T00:00:00Z`),
            note: input.note,
            receiptData: input.receipt
              ? new Uint8Array(input.receipt.data)
              : null,
            receiptType: input.receipt?.type ?? null,
            receiptSize: input.receipt?.data.length ?? null,
            reportedByUserId: actor.userId,
            reportedAt: now,
          },
          select: reportColumns,
        });
        await recordAudit(tx, organizationId, actor, {
          action: 'billing.payment_reported',
          targetType: 'organization',
          targetId: organizationId,
          metadata: {
            number: invoiceNumber,
            reportId: row.id,
            method: input.method,
            ...(input.method === 'wallet' && input.wallet
              ? { wallet: input.wallet }
              : {}),
            receipt: input.receipt !== null,
          },
        });
        return {
          report: toReportRecord(row),
          organizationName: invoice.name,
          invoice: {
            number: invoiceNumber,
            currency: invoice.currency.trim(),
            totalMinor: invoice.total_minor,
          },
        };
      });
    } catch (error) {
      if (isPendingConflict(error))
        throw new PaymentReportError(
          'pending_exists',
          'A payment report for this invoice is already waiting for review.',
        );
      throw error;
    }
  }

  cancel(organizationId: string, reportId: string, actor: AuditActor) {
    return this.client.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM payment_reports
        WHERE id = ${reportId}::uuid AND organization_id = ${organizationId}::uuid
        FOR UPDATE`;
      if (!locked)
        throw new PaymentReportError('not_found', 'Payment report not found.');
      if (locked.status !== 'pending')
        throw new PaymentReportError(
          'not_open',
          `This report is already ${locked.status}.`,
        );
      const now = await databaseTime(tx);
      const row = await tx.paymentReport.update({
        where: { id: reportId },
        data: { status: 'cancelled', decidedAt: now, decidedBy: actor.email },
        select: reportColumns,
      });
      await recordAudit(tx, organizationId, actor, {
        action: 'billing.payment_report_cancelled',
        targetType: 'organization',
        targetId: organizationId,
        metadata: { number: row.invoice.number, reportId },
      });
      return toReportRecord(row);
    });
  }

  async receipt(organizationId: string, reportId: string) {
    const row:
      | (Pick<PaymentReport, 'receiptData' | 'receiptType'> & {
          invoice: { number: string };
        })
      | null = await this.client.paymentReport.findFirst({
      where: { id: reportId, organizationId },
      select: {
        receiptData: true,
        receiptType: true,
        invoice: { select: { number: true } },
      },
    });
    if (!row?.receiptData || !row.receiptType) return null;
    return {
      type: row.receiptType as ReceiptType,
      data: Buffer.from(row.receiptData),
      invoiceNumber: row.invoice.number,
    };
  }
}
