import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { ZodError } from 'zod';
import {
  smtpSenderFromEnv,
  type MailMessage,
} from '../apps/api/src/common/mail/smtp-transport.js';
import { PlanAdminError } from '../apps/api/src/infrastructure/database/plan-admin.js';
import {
  InvoiceAdmin,
  type InvoiceWithLines,
  type ReportForReview,
} from '../apps/api/src/infrastructure/database/billing-invoices.js';
import {
  money,
  paymentReceived,
  paymentReportRejected,
  sendToAll,
} from '../apps/api/src/infrastructure/database/billing-mail.js';
import { walletNames } from '../apps/api/src/modules/platform/payment-report.js';
import {
  invoiceAttachment,
  pdfContextFromEnv,
} from '../apps/api/src/infrastructure/database/invoice-attachment.js';

const usage = `Usage:
  pnpm billing:payments list [--all]
  pnpm billing:payments receipt <report-id> --out <file>
  pnpm billing:payments confirm <report-id> --actor <email>
  pnpm billing:payments reject <report-id> --reason <text> --actor <email>

Workspaces report payments from the invoice page; see docs/operations.md
("Payment reports"). Emails need the SMTP_* variables.`;

const context = {
  portalUrl: process.env.AUTH_PUBLIC_URL,
  paymentInstructions: process.env.MYANLEX_BILLING_PAYMENT_INSTRUCTIONS,
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hours(since: Date) {
  const value = Math.floor((Date.now() - since.getTime()) / 3_600_000);
  return value < 48 ? `${value}h` : `${Math.floor(value / 24)}d`;
}

function row({ report, invoice, organization }: ReportForReview) {
  return {
    id: report.id,
    invoice: invoice.number,
    workspace: organization.slug,
    amount: money(invoice.totalMinor, invoice.currency),
    method:
      report.method === 'wallet' && report.wallet
        ? walletNames[report.wallet]
        : 'Bank transfer',
    reference: report.reference,
    paidOn: report.paidOn,
    receipt: report.receipt ? report.receipt.type : '—',
    status: report.status,
    age: hours(report.reportedAt),
  };
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      all: { type: 'boolean' },
      out: { type: 'string' },
      actor: { type: 'string' },
      reason: { type: 'string' },
    },
  });
  const [command, id] = positionals;
  if (id !== undefined && !UUID.test(id))
    throw new PlanAdminError('The report id is a UUID; see list.');
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new PlanAdminError('Set DATABASE_URL for the intended database.');
  const admin = new InvoiceAdmin(url);
  const send = smtpSenderFromEnv();
  try {
    if (command === 'list' && !id) {
      const reports = await admin.reports({ all: values.all ?? false });
      if (reports.length) console.table(reports.map(row));
      else
        console.log(
          values.all ? 'No payment reports.' : 'No reports waiting for review.',
        );
      for (const { report } of reports)
        if (report.note) console.log(`${report.id}: note: ${report.note}`);
    } else if (command === 'receipt' && id && values.out) {
      const file = await admin.reportReceipt(id);
      if (!file) throw new PlanAdminError('This report has no receipt file.');
      // wx: never overwrite an existing file.
      await writeFile(values.out, file.data, { flag: 'wx', mode: 0o600 });
      console.log(
        `Saved the ${file.type} receipt for ${file.invoiceNumber} to ${values.out} (${file.data.length} bytes).`,
      );
    } else if (command === 'confirm' && id && values.actor) {
      const { invoice, restored } = await admin.confirmReport({
        reportId: id,
        actorEmail: values.actor,
      });
      console.log(
        `${invoice.number} paid: ${money(invoice.totalMinor, invoice.currency.trim())}.${restored ? ` Restored the ${restored} plan for ${invoice.organization.slug}.` : ''}`,
      );
      const mail = await sendToAll(
        send,
        await admin.contacts(invoice.organizationId),
        await withPdf(paymentReceived(invoice, restored, context), invoice),
      );
      console.log(`Receipt email: ${mail}.`);
    } else if (command === 'reject' && id && values.actor && values.reason) {
      const { report, invoice } = await admin.rejectReport({
        reportId: id,
        reason: values.reason,
        actorEmail: values.actor,
      });
      console.log(`Rejected the report for ${invoice.number}.`);
      const mail = await sendToAll(
        send,
        await admin.contacts(invoice.organizationId),
        paymentReportRejected(invoice, report, report.rejectReason!, context),
      );
      console.log(`Workspace email: ${mail}.`);
    } else {
      console.error(usage);
      process.exitCode = 64;
    }
  } finally {
    await admin.close();
  }
}

/** Adds the invoice PDF to a receipt; sent without it if rendering fails. */
async function withPdf(
  message: Omit<MailMessage, 'to'>,
  invoice: InvoiceWithLines,
): Promise<Omit<MailMessage, 'to'>> {
  const attachment = await invoiceAttachment(invoice, pdfContextFromEnv());
  return attachment ? { ...message, attachments: [attachment] } : message;
}

void main().catch((error: unknown) => {
  if (error instanceof PlanAdminError) console.error(error.message);
  else if (error instanceof ZodError)
    console.error('--actor must be an email address.');
  else if ((error as NodeJS.ErrnoException)?.code === 'EEXIST')
    console.error('That file already exists; choose another --out path.');
  else console.error('The payments command failed.');
  process.exitCode = 1;
});
