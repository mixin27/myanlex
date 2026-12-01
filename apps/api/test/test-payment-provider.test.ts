import { describe, expect, it } from 'vitest';
import { TestPaymentProvider } from '../src/common/billing/test-payment-provider.js';
import { createPaymentProvider } from '../src/common/billing/payment-providers.js';

const secret = 's'.repeat(40);
const at = (iso: string) => () => new Date(iso);
const provider = (now = at('2026-12-01T10:00:00Z')) =>
  new TestPaymentProvider({ secret, portalUrl: 'http://localhost:3010', now });
const body = {
  ref: 'test_00000000-0000-4000-8000-000000000001',
  invoice: 'MLX-2026-000007',
  amountMinor: '55000',
  currency: 'MMK',
  status: 'paid' as const,
};

describe('test payment provider', () => {
  it('sends the customer to the portal test checkout page for 30 minutes', async () => {
    const created = await provider().createPayment({
      number: 'MLX-2026-000007',
      organizationId: 'org-1',
      currency: 'MMK',
      totalMinor: 55_000n,
      description: 'MyanLex invoice',
      customerEmail: 'o@example.com',
      returnUrl: 'http://localhost:3010/billing',
    });
    expect(created.externalRef).toMatch(/^test_[0-9a-f-]{36}$/);
    const url = new URL(created.redirectUrl!);
    expect(url.origin + url.pathname).toBe(
      'http://localhost:3010/billing/test-checkout',
    );
    expect(url.searchParams.get('ref')).toBe(created.externalRef);
    expect(url.searchParams.get('organization')).toBe('org-1');
    expect(created.expiresAt).toEqual(new Date('2026-12-01T10:30:00Z'));
  });

  it('accepts its own signed callbacks: paid and failed', async () => {
    const test = provider();
    expect(await test.parseCallback(test.callback(body))).toEqual({
      kind: 'paid',
      externalRef: body.ref,
      invoiceNumber: body.invoice,
      amountMinor: 55_000n,
      currency: 'MMK',
    });
    expect(
      await test.parseCallback(test.callback({ ...body, status: 'failed' })),
    ).toEqual({
      kind: 'failed',
      externalRef: body.ref,
      reason: 'Declined on the test checkout page',
    });
  });

  it('ignores tampered, unsigned, stale and malformed callbacks', async () => {
    const test = provider();
    const signed = test.callback(body);
    const tampered = {
      ...signed,
      rawBody: Buffer.from(signed.rawBody.toString().replace('55000', '1')),
    };
    const other = new TestPaymentProvider({
      secret: 'x'.repeat(40),
      portalUrl: 'http://localhost:3010',
      now: at('2026-12-01T10:00:00Z'),
    }).callback(body);
    for (const request of [
      tampered,
      other,
      { headers: {}, rawBody: signed.rawBody },
      {
        headers: { ...signed.headers, 'x-test-signature': 'zz' },
        rawBody: signed.rawBody,
      },
    ])
      expect(await test.parseCallback(request)).toEqual({ kind: 'ignored' });
    // Replayed six minutes later: outside the window.
    expect(
      await provider(at('2026-12-01T10:06:00Z')).parseCallback(signed),
    ).toEqual({ kind: 'ignored' });
    // Validly signed, but not a usable body: still ignored.
    const sign = (
      test as unknown as {
        sign: (timestamp: string, raw: Buffer) => string;
      }
    ).sign.bind(test);
    const timestamp = String(new Date('2026-12-01T10:00:00Z').getTime());
    for (const raw of [
      'not json',
      '{"status":"paid"}',
      '{"ref":"x","status":"paid","amountMinor":"-1"}',
    ]) {
      const rawBody = Buffer.from(raw);
      expect(
        await test.parseCallback({
          headers: {
            'x-test-timestamp': timestamp,
            'x-test-signature': sign(timestamp, rawBody),
          },
          rawBody,
        }),
      ).toEqual({ kind: 'ignored' });
    }
  });

  it('is configured only with a long secret and the portal URL', () => {
    expect(createPaymentProvider({ name: 'none' })).toBeNull();
    expect(() =>
      createPaymentProvider({
        name: 'test',
        testSecret: 'short',
        portalUrl: 'http://x',
      }),
    ).toThrow(/at least 32/);
    expect(() =>
      createPaymentProvider({ name: 'test', testSecret: secret }),
    ).toThrow(/AUTH_PUBLIC_URL/);
    expect(
      createPaymentProvider({
        name: 'test',
        testSecret: secret,
        portalUrl: 'http://localhost:3010',
      })?.name,
    ).toBe('test');
  });
});
