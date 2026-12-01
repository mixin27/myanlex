import type { MailAttachment } from '../../common/mail/smtp-transport.js';
import {
  renderInvoicePdf,
  type InvoicePdfContext,
  type InvoicePdfData,
} from '../../common/billing/invoice-pdf.js';
import { readBillTo } from '../../modules/platform/billing-profile.js';
import type { InvoiceWithLines } from './billing-invoices.js';

/** PDF data from an invoice as the operator scripts load it. */
export function pdfDataOf(invoice: InvoiceWithLines): InvoicePdfData {
  return {
    number: invoice.number,
    kind: invoice.kind as InvoicePdfData['kind'],
    status: invoice.status as InvoicePdfData['status'],
    currency: invoice.currency.trim(),
    periodStart: invoice.periodStart,
    periodEnd: invoice.periodEnd,
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt,
    paidAt: invoice.paidAt,
    voidedAt: invoice.voidedAt,
    voidReason: invoice.voidReason,
    totalMinor: invoice.totalMinor,
    billTo: readBillTo(invoice.billTo, invoice.organization.name),
    lines: invoice.lines.map((line) => ({
      description: line.description,
      amountMinor: line.amountMinor,
    })),
    payments: invoice.payments.map((payment) => ({
      method: payment.method,
      amountMinor: payment.amountMinor,
      receivedAt: payment.receivedAt,
    })),
  };
}

/** Issuer and payment details for PDFs, from the scripts' environment. */
export function pdfContextFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): InvoicePdfContext {
  return {
    paymentInstructions: env.MYANLEX_BILLING_PAYMENT_INSTRUCTIONS,
    issuerName: env.MYANLEX_BILLING_ISSUER_NAME,
    // Env files can't hold line breaks: "\n" stands for one.
    issuerAddress: env.MYANLEX_BILLING_ISSUER_ADDRESS?.replace(/\\n/g, '\n'),
  };
}

/**
 * The invoice as a PDF attachment, or null if it can't be rendered: invoice
 * mail is still sent without it.
 */
export async function invoiceAttachment(
  invoice: InvoiceWithLines,
  context: InvoicePdfContext,
  log: (message: string) => void = (message) => console.error(message),
): Promise<MailAttachment | null> {
  try {
    return {
      filename: `${invoice.number}.pdf`,
      content: await renderInvoicePdf(pdfDataOf(invoice), context),
      contentType: 'application/pdf',
    };
  } catch {
    log(
      `Invoice PDF for ${invoice.number} could not be rendered; sending the email without it.`,
    );
    return null;
  }
}
