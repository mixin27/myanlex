'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { writePlatform } from '@/lib/platform-client';
import { Button } from '@/components/ui/button';

/** Approve or decline a test payment, then return to the invoice. */
export function TestCheckoutButtons({
  organizationId,
  reference,
  returnTo,
}: {
  organizationId: string;
  reference: string;
  returnTo: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  const [error, setError] = useState('');

  async function decide(decision: 'approve' | 'decline') {
    setBusy(decision);
    setError('');
    try {
      await writePlatform(
        `organizations/${organizationId}/billing/test-checkout/${reference}/${decision}`,
        'POST',
      );
      router.push(returnTo);
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Something went wrong.',
      );
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Button disabled={busy !== null} onClick={() => decide('approve')}>
          {busy === 'approve' ? 'Paying…' : 'Approve payment'}
        </Button>
        <Button
          variant="outline"
          disabled={busy !== null}
          onClick={() => decide('decline')}
        >
          {busy === 'decline' ? 'Declining…' : 'Decline'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
