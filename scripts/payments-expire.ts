import { Checkouts } from '../apps/api/src/infrastructure/database/checkouts.js';

// Every 15 minutes (infra/crontab) and in ops:daily: expires payment attempts
// past their time, and checkout plan changes left unpaid for a day (voiding
// their invoices). Idempotent. See docs/operations.md ("Checkout").
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL for the intended database.');
  const checkouts = new Checkouts(url);
  try {
    const result = await checkouts.expire();
    console.log(
      JSON.stringify({
        time: new Date().toISOString(),
        event: 'payments_expire',
        attempts: result.attempts,
        checkouts: result.checkouts,
      }),
    );
  } finally {
    await checkouts.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error && error.message.startsWith('Set DATABASE_URL')
      ? error.message
      : 'Payment expiry failed.',
  );
  process.exitCode = 1;
});
