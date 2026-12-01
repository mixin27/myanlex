import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApiApplication } from '../src/create-api-application.js';
import { AccountAuthService } from '../src/modules/account-auth/account-auth.service.js';
import { CheckoutService } from '../src/modules/platform/checkout.service.js';
import { BillingService } from '../src/modules/platform/billing.service.js';
import { TestPaymentProvider } from '../src/common/billing/test-payment-provider.js';
import type { WorkspaceRepository } from '../src/modules/platform/workspace.repository.js';

const userId = randomUUID();
const organizationId = randomUUID();
// The portal origin (AUTH_PUBLIC_URL below): session writes must come from it.
const origin = 'http://localhost:3010';
const secret = 'c'.repeat(40);
const ref = `test_${randomUUID()}`;

const workspace = { getOrganization: vi.fn() };
const checkouts = {
  start: vi.fn(),
  attempt: vi.fn(),
  complete: vi.fn(),
  fail: vi.fn(),
  contacts: vi.fn(),
};
const sendMail = vi.fn();
const getSession = vi.fn();
const actsWith = (permissions: string[]) =>
  workspace.getOrganization.mockImplementation(
    async (_u: string, id: string) =>
      id === organizationId
        ? { id, name: 'Acme', slug: 'acme', permissions }
        : null,
  );
const attempt = {
  provider: 'test',
  externalRef: ref,
  status: 'pending',
  invoiceNumber: 'MLX-2026-000007',
  amountMinor: 55_000n,
  currency: 'MMK',
  redirectUrl: `http://localhost:3010/billing/test-checkout?ref=${ref}`,
  qrPayload: null,
  expiresAt: new Date('2026-12-01T10:30:00Z'),
};
const paidInvoice = {
  id: randomUUID(),
  number: 'MLX-2026-000007',
  organizationId,
  kind: 'proration',
  status: 'paid',
  currency: 'MMK',
  periodStart: new Date('2026-12-01T00:00:00Z'),
  periodEnd: new Date('2027-01-01T00:00:00Z'),
  issuedAt: new Date('2026-12-01T09:00:00Z'),
  dueAt: new Date('2026-12-08T09:00:00Z'),
  paidAt: new Date('2026-12-01T10:00:00Z'),
  voidedAt: null,
  voidReason: null,
  subtotalMinor: 55_000n,
  totalMinor: 55_000n,
  billTo: null,
  organization: { slug: 'acme', name: 'Acme' },
  lines: [{ description: 'Pro plan, rest of December', amountMinor: 55_000n }],
  payments: [
    {
      method: 'provider',
      amountMinor: 55_000n,
      receivedAt: new Date('2026-12-01T10:00:00Z'),
    },
  ],
};

describe('checkout HTTP contract (test provider)', () => {
  let app: NestFastifyApplication;
  const provider = new TestPaymentProvider({
    secret,
    portalUrl: 'http://localhost:3010',
  });
  const callback = (
    signed: { headers: Record<string, string>; rawBody: Buffer },
    name = 'test',
  ) =>
    app.inject({
      method: 'POST',
      url: `/v1/payments/callback/${name}`,
      headers: signed.headers,
      payload: signed.rawBody,
    });
  const body = {
    ref,
    invoice: 'MLX-2026-000007',
    amountMinor: '55000',
    currency: 'MMK',
    status: 'paid' as const,
  };
  const session = (method: 'GET' | 'POST', path: string) =>
    app.inject({
      method,
      url: `/v1/platform/organizations/${organizationId}/billing/${path}`,
      headers: { cookie: 'session=valid', origin },
    });

  beforeAll(async () => {
    vi.stubEnv('AUTH_ENABLED', 'false');
    vi.stubEnv('MYANLEX_PAYMENT_PROVIDER', 'test');
    vi.stubEnv('MYANLEX_PAYMENT_TEST_SECRET', secret);
    vi.stubEnv('AUTH_PUBLIC_URL', 'http://localhost:3010');
    app = await createApiApplication({
      apiKey: 'bootstrap-test',
      logger: false,
      rateLimitMaxRequests: 1000,
    });
    Object.defineProperties(app.get(CheckoutService), {
      workspace: { value: workspace as unknown as WorkspaceRepository },
      checkouts: { value: checkouts },
    });
    Object.defineProperties(app.get(BillingService), {
      workspace: { value: workspace as unknown as WorkspaceRepository },
    });
    Object.defineProperties(app.get(AccountAuthService), {
      auth: { value: { api: { getSession } } },
      publicURL: { value: 'http://localhost:3010' },
      sendMail: { value: sendMail },
    });
  });
  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.resetAllMocks();
    getSession.mockImplementation(async ({ headers }: { headers: Headers }) =>
      headers.get('cookie') === 'session=valid'
        ? { user: { id: userId, email: 'o@example.com', emailVerified: true } }
        : null,
    );
    actsWith(['billing.read']);
    sendMail.mockResolvedValue('sent');
    checkouts.contacts.mockResolvedValue(['finance@acme.test']);
    checkouts.start.mockResolvedValue(attempt);
    checkouts.attempt.mockResolvedValue(attempt);
  });

  it('records a signed paid callback once and emails the receipt with its PDF', async () => {
    checkouts.complete.mockResolvedValue({
      outcome: 'paid',
      invoice: paidInvoice,
      restored: null,
      appliedPlan: 'pro',
    });
    const response = await callback(provider.callback(body));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: true, outcome: 'paid' });
    expect(checkouts.complete).toHaveBeenCalledWith('test', {
      kind: 'paid',
      externalRef: ref,
      invoiceNumber: 'MLX-2026-000007',
      amountMinor: 55_000n,
      currency: 'MMK',
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0]![0];
    expect(mail).toMatchObject({
      to: 'finance@acme.test',
      subject: 'Payment received for invoice MLX-2026-000007',
      attachments: [
        { filename: 'MLX-2026-000007.pdf', contentType: 'application/pdf' },
      ],
    });
    checkouts.complete.mockResolvedValue({ outcome: 'duplicate' });
    expect((await callback(provider.callback(body))).json()).toEqual({
      received: true,
      outcome: 'duplicate',
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('acknowledges unusable callbacks without acting on them', async () => {
    const signed = provider.callback(body);
    const tampered = await callback({
      ...signed,
      rawBody: Buffer.from(signed.rawBody.toString().replace('55000', '1')),
    });
    expect(tampered.statusCode).toBe(200);
    expect(tampered.json()).toEqual({ received: true, outcome: 'ignored' });
    expect(checkouts.complete).not.toHaveBeenCalled();
    expect((await callback(signed, 'stripe')).statusCode).toBe(404);
    const huge = await callback({
      headers: signed.headers,
      rawBody: Buffer.from(JSON.stringify({ pad: 'x'.repeat(70_000) })),
    });
    expect(huge.statusCode).toBe(413);
    checkouts.fail.mockResolvedValue({
      outcome: 'failed',
      invoiceNumber: 'MLX-2026-000007',
      cancelledChange: true,
    });
    expect(
      (await callback(provider.callback({ ...body, status: 'failed' }))).json(),
    ).toEqual({ received: true, outcome: 'failed' });
    // A database failure asks the provider to retry.
    checkouts.complete.mockRejectedValue(new Error('connection lost'));
    expect((await callback(provider.callback(body))).statusCode).toBe(503);
  });

  it('starts paying an invoice with billing.manage', async () => {
    expect(
      (await session('POST', 'invoices/MLX-2026-000007/pay')).statusCode,
    ).toBe(403);
    actsWith(['billing.read', 'billing.manage']);
    const response = await session('POST', 'invoices/MLX-2026-000007/pay');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      provider: 'test',
      invoiceNumber: 'MLX-2026-000007',
      status: 'pending',
      amountMinor: '55000',
      currency: 'MMK',
      redirectUrl: attempt.redirectUrl,
      qrPayload: null,
      expiresAt: '2026-12-01T10:30:00.000Z',
    });
    expect(checkouts.start).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId,
        invoiceNumber: 'MLX-2026-000007',
        customerEmail: 'o@example.com',
        returnUrl: `http://localhost:3010/billing/invoices/MLX-2026-000007?organization=${organizationId}`,
      }),
    );
  });

  it('runs the test checkout page through the real callback handling', async () => {
    const page = await session('GET', `test-checkout/${ref}`);
    expect(page.statusCode).toBe(200);
    expect(page.json()).toMatchObject({ invoiceNumber: 'MLX-2026-000007' });
    expect(
      (await session('POST', `test-checkout/${ref}/approve`)).statusCode,
    ).toBe(403);
    actsWith(['billing.read', 'billing.manage']);
    checkouts.complete.mockResolvedValue({
      outcome: 'paid',
      invoice: paidInvoice,
      restored: null,
      appliedPlan: null,
    });
    const approved = await session('POST', `test-checkout/${ref}/approve`);
    expect(approved.json()).toEqual({
      received: true,
      outcome: 'paid',
      invoiceNumber: 'MLX-2026-000007',
    });
    checkouts.attempt.mockResolvedValue({ ...attempt, status: 'paid' });
    expect(
      (await session('POST', `test-checkout/${ref}/decline`)).statusCode,
    ).toBe(409);
    expect(
      (await session('POST', 'test-checkout/nope/approve')).statusCode,
    ).toBe(400);
    expect(
      (await session('POST', `test-checkout/${ref}/maybe`)).statusCode,
    ).toBe(400);
  });

  it('tells the portal online payment is available', async () => {
    const overview = app.get(BillingService)[
      'checkout' as never
    ] as CheckoutService;
    expect(overview.available()).toEqual({
      provider: 'test',
      label: 'Test provider',
    });
  });
});
