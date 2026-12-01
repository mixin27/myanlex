'use client';
import { useState } from 'react';
import type { PaymentAttempt } from '@/lib/platform-types';
import { writePlatform } from '@/lib/platform-client';
import { Button } from '@/components/ui/button';

/** Sends the customer to the provider's payment page for this invoice. */
export function startPayment(attempt: PaymentAttempt) {
  if (attempt.redirectUrl) {
    window.location.assign(attempt.redirectUrl);
    return true;
  }
  return false;
}

/**
 * Pay now (ADR 0026, "Checkout"): starts or resumes a payment with the
 * configured provider and follows its payment page.
 */
export function PayNowButton({
  organizationId,
  invoiceNumber,
  providerLabel,
}: {
  organizationId: string;
  invoiceNumber: string;
  providerLabel: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [qr, setQr] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setError('');
    try {
      const attempt = await writePlatform<PaymentAttempt>(
        `organizations/${organizationId}/billing/invoices/${invoiceNumber}/pay`,
        'POST',
      );
      if (startPayment(attempt)) return; // leaving the page
      setQr(attempt.qrPayload);
      setBusy(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to start the payment.',
      );
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" disabled={busy} onClick={pay}>
        {busy ? 'Starting…' : 'Pay now'}
      </Button>
      <span className="text-xs text-muted-foreground">
        With {providerLabel}
      </span>
      {qr && (
        <p className="max-w-xs text-xs break-all">
          Scan to pay: <code>{qr}</code>
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
