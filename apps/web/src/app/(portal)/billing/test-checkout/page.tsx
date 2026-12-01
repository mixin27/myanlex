import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { readPlatform } from '@/lib/platform-server';
import type { PaymentAttempt } from '@/lib/platform-types';
import { formatMoney } from '@/lib/money';
import { TestCheckoutButtons } from '@/components/billing/test-checkout-buttons';

/**
 * The test payment provider's "hosted page" (development only; refused in
 * production). Approve and Decline send a signed callback that is handled
 * like a real provider's.
 */
export default async function TestCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ organization?: string; ref?: string }>;
}) {
  const { organization, ref } = await searchParams;
  if (
    !organization ||
    !z.uuid().safeParse(organization).success ||
    !ref ||
    !/^test_[0-9a-f-]{36}$/.test(ref)
  )
    notFound();
  const attempt = await readPlatform<PaymentAttempt>(
    `organizations/${organization}/billing/test-checkout/${ref}`,
  );
  const back = `/billing/invoices/${attempt.invoiceNumber}?organization=${organization}`;
  return (
    <div className="mx-auto max-w-md space-y-6">
      <section className="space-y-4 rounded-xl border bg-white p-6">
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-950">
          Test payment provider: no money moves. Production refuses this
          provider.
        </p>
        <div>
          <p className="text-sm text-muted-foreground">
            Pay invoice {attempt.invoiceNumber}
          </p>
          <p className="text-3xl font-semibold tabular-nums">
            {formatMoney(attempt.amountMinor, attempt.currency)}
          </p>
        </div>
        {attempt.status === 'pending' ? (
          <TestCheckoutButtons
            organizationId={organization}
            reference={ref}
            returnTo={back}
          />
        ) : (
          <p className="text-sm">
            This payment is already {attempt.status}.{' '}
            <Link className="underline" href={back}>
              Back to the invoice
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
