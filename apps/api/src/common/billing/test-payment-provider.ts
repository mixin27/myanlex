import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import type { PaymentProvider } from './payment-provider.js';

/**
 * A stand-in payment provider for development and tests (ADR 0026,
 * "Checkout"). Its "hosted page" is the portal's test checkout page, whose
 * Approve and Decline buttons produce a callback signed the way real
 * Myanmar providers sign theirs: HMAC-SHA256 over the timestamp and the raw
 * body with a shared secret. Refused in production by config:check.
 */
export const TEST_PROVIDER = 'test';
/** Attempts expire after 30 minutes. */
export const TEST_ATTEMPT_MS = 30 * 60 * 1000;
/** Callbacks older or newer than 5 minutes are ignored (replay window). */
export const TEST_CALLBACK_WINDOW_MS = 5 * 60 * 1000;

const SIGNATURE = 'x-test-signature';
const TIMESTAMP = 'x-test-timestamp';

export interface TestCallbackBody {
  readonly ref: string;
  readonly invoice: string;
  readonly amountMinor: string;
  readonly currency: string;
  readonly status: 'paid' | 'failed';
}

export class TestPaymentProvider implements PaymentProvider {
  readonly name = TEST_PROVIDER;

  constructor(
    private readonly options: {
      readonly secret: string;
      /** The portal origin hosting /billing/test-checkout. */
      readonly portalUrl: string;
      readonly now?: () => Date;
    },
  ) {}

  private now() {
    return this.options.now?.() ?? new Date();
  }

  createPayment(invoice: Parameters<PaymentProvider['createPayment']>[0]) {
    const externalRef = `test_${randomUUID()}`;
    const url = new URL('/billing/test-checkout', this.options.portalUrl);
    url.searchParams.set('organization', invoice.organizationId);
    url.searchParams.set('ref', externalRef);
    return Promise.resolve({
      externalRef,
      redirectUrl: url.toString(),
      expiresAt: new Date(this.now().getTime() + TEST_ATTEMPT_MS),
    });
  }

  private sign(timestamp: string, rawBody: Buffer) {
    return createHmac('sha256', this.options.secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest('hex');
  }

  /** The signed callback the test checkout page's buttons send. */
  callback(body: TestCallbackBody) {
    const rawBody = Buffer.from(JSON.stringify(body));
    const timestamp = String(this.now().getTime());
    return {
      headers: {
        'content-type': 'application/json',
        [TIMESTAMP]: timestamp,
        [SIGNATURE]: this.sign(timestamp, rawBody),
      },
      rawBody,
    };
  }

  parseCallback(request: Parameters<PaymentProvider['parseCallback']>[0]) {
    const ignored = { kind: 'ignored' } as const;
    const timestamp = request.headers[TIMESTAMP] ?? '';
    const signature = request.headers[SIGNATURE] ?? '';
    if (!/^\d{1,16}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature))
      return Promise.resolve(ignored);
    if (
      Math.abs(this.now().getTime() - Number(timestamp)) >
      TEST_CALLBACK_WINDOW_MS
    )
      return Promise.resolve(ignored);
    const expected = Buffer.from(this.sign(timestamp, request.rawBody), 'hex');
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex')))
      return Promise.resolve(ignored);
    let body: Partial<TestCallbackBody>;
    try {
      body = JSON.parse(request.rawBody.toString('utf8')) as never;
    } catch {
      return Promise.resolve(ignored);
    }
    if (typeof body.ref !== 'string' || !body.ref)
      return Promise.resolve(ignored);
    if (body.status === 'failed')
      return Promise.resolve({
        kind: 'failed' as const,
        externalRef: body.ref,
        reason: 'Declined on the test checkout page',
      });
    if (
      body.status !== 'paid' ||
      typeof body.invoice !== 'string' ||
      typeof body.currency !== 'string' ||
      typeof body.amountMinor !== 'string' ||
      !/^\d{1,19}$/.test(body.amountMinor)
    )
      return Promise.resolve(ignored);
    return Promise.resolve({
      kind: 'paid' as const,
      externalRef: body.ref,
      invoiceNumber: body.invoice,
      amountMinor: BigInt(body.amountMinor),
      currency: body.currency,
    });
  }
}
