'use client';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import type { PaymentReport, Wallet } from '@/lib/platform-types';
import { writePlatform } from '@/lib/platform-client';
import { reportMethod, walletNames } from '@/lib/payment-reports';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;
const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

const statusLabel: Record<PaymentReport['status'], string> = {
  pending: 'Waiting for confirmation',
  confirmed: 'Confirmed',
  rejected: 'Not confirmed',
  cancelled: 'Withdrawn',
};

const today = () => new Date().toISOString().slice(0, 10);

/** Base64 of a file's bytes (without the data: prefix). */
async function base64Of(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

/**
 * "Report a payment" for an open invoice (ADR 0026, "Payment reports"). An
 * operator confirms or rejects it; meanwhile dunning waits up to 3 days.
 */
export function ReportPaymentButton({
  organizationId,
  invoiceNumber,
}: {
  organizationId: string;
  invoiceNumber: string;
}) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<'bank_transfer' | 'wallet'>(
    'bank_transfer',
  );
  const [wallet, setWallet] = useState<Wallet>('kbzpay');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function chooseFile(chosen: File | null) {
    setError('');
    if (!chosen) return setFile(null);
    if (!(RECEIPT_TYPES as readonly string[]).includes(chosen.type))
      return setError('Attach a JPEG, PNG or PDF file.');
    if (chosen.size > MAX_RECEIPT_BYTES)
      return setError('The receipt must be 2 MB or smaller.');
    setFile(chosen);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await writePlatform(
        `organizations/${organizationId}/billing/invoices/${invoiceNumber}/payment-reports`,
        'POST',
        {
          method,
          ...(method === 'wallet' ? { wallet } : {}),
          reference,
          paidOn,
          ...(note.trim() ? { note } : {}),
          ...(file
            ? {
                receipt: {
                  contentType: file.type,
                  data: await base64Of(file),
                },
              }
            : {}),
        },
      );
      setOpen(false);
      toast.success('Thanks. We’ll confirm the payment and email a receipt.');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to report.');
    } finally {
      setBusy(false);
    }
  }

  const fieldClass =
    'w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Report a payment
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) setOpen(value);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report a payment for {invoiceNumber}</DialogTitle>
            <DialogDescription>
              Tell us how you paid. We check the transfer, then mark the invoice
              paid and email a receipt.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">Paid by</legend>
              <div className="flex gap-4 text-sm">
                {(
                  [
                    ['bank_transfer', 'Bank transfer'],
                    ['wallet', 'Mobile wallet'],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`${id}-method`}
                      value={value}
                      checked={method === value}
                      onChange={() => setMethod(value)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            {method === 'wallet' && (
              <div className="space-y-1">
                <label htmlFor={`${id}-wallet`} className="text-sm font-medium">
                  Wallet
                </label>
                <select
                  id={`${id}-wallet`}
                  value={wallet}
                  onChange={(event) => setWallet(event.target.value as Wallet)}
                  className={fieldClass}
                >
                  {Object.entries(walletNames).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <label
                htmlFor={`${id}-reference`}
                className="text-sm font-medium"
              >
                Transaction reference
              </label>
              <Input
                id={`${id}-reference`}
                required
                maxLength={200}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                The transaction ID from your bank or wallet.
              </p>
            </div>
            <div className="space-y-1">
              <label htmlFor={`${id}-paid-on`} className="text-sm font-medium">
                Date paid
              </label>
              <Input
                id={`${id}-paid-on`}
                type="date"
                required
                max={today()}
                value={paidOn}
                onChange={(event) => setPaidOn(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${id}-receipt`} className="text-sm font-medium">
                Receipt (optional)
              </label>
              <input
                id={`${id}-receipt`}
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={(event) =>
                  chooseFile(event.target.files?.[0] ?? null)
                }
                className="block w-full text-sm"
              />
              <p className="text-xs text-muted-foreground">
                A screenshot or PDF of the transfer. JPEG, PNG or PDF, up to 2
                MB.
              </p>
            </div>
            <div className="space-y-1">
              <label htmlFor={`${id}-note`} className="text-sm font-medium">
                Note (optional)
              </label>
              <textarea
                id={`${id}-note`}
                rows={2}
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className={fieldClass}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Report payment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The invoice's payment reports, newest first. */
export function PaymentReportList({
  organizationId,
  reports,
  canManage,
}: {
  organizationId: string;
  reports: PaymentReport[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  if (reports.length === 0) return null;
  const base = `/v1/platform/organizations/${organizationId}/billing/payment-reports`;

  async function cancel(reportId: string) {
    setBusy(reportId);
    try {
      await writePlatform(
        `organizations/${organizationId}/billing/payment-reports/${reportId}/cancel`,
        'POST',
      );
      toast.success('Payment report withdrawn.');
      router.refresh();
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : 'Unable to withdraw.',
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby="payment-reports-heading"
      className="space-y-2 text-sm print:hidden"
    >
      <h2 id="payment-reports-heading" className="font-semibold">
        Payment reports
      </h2>
      <ul className="space-y-3">
        {reports.map((report) => (
          <li key={report.id} className="space-y-1 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">
                {reportMethod(report)} · {report.reference}
              </span>
              <Badge
                variant={
                  report.status === 'confirmed'
                    ? 'secondary'
                    : report.status === 'rejected'
                      ? 'destructive'
                      : 'outline'
                }
              >
                {statusLabel[report.status]}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              Paid {report.paidOn} · reported {report.reportedAt.slice(0, 10)}
              {report.reporterEmail ? ` by ${report.reporterEmail}` : ''}
            </p>
            {report.note && (
              <p className="text-muted-foreground">{report.note}</p>
            )}
            {report.status === 'rejected' && report.rejectReason && (
              <p>
                <span className="font-medium">Why: </span>
                {report.rejectReason}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {report.receipt && (
                <a
                  className="underline"
                  href={`${base}/${report.id}/receipt`}
                  download
                >
                  Download receipt
                </a>
              )}
              {canManage && report.status === 'pending' && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => cancel(report.id)}
                >
                  {busy === report.id ? 'Withdrawing…' : 'Withdraw'}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
