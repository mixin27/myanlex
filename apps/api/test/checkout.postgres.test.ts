import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PlanAdmin } from '../src/infrastructure/database/plan-admin.js';
import {
  InvoiceAdmin,
  createInvoice,
} from '../src/infrastructure/database/billing-invoices.js';
import { Checkouts } from '../src/infrastructure/database/checkouts.js';
import { PrismaUsageLedgerRepository } from '../src/infrastructure/database/prisma-usage-ledger.repository.js';
import { readPlan } from '../src/infrastructure/database/prisma-quota.repository.js';
import { TestPaymentProvider } from '../src/common/billing/test-payment-provider.js';

const databaseUrl = process.env.MYANLEX_TEST_DATABASE_URL;
const operator = 'ops@example.test';
const provider = new TestPaymentProvider({
  secret: 's'.repeat(40),
  portalUrl: 'http://localhost:3010',
});

describe.skipIf(!databaseUrl)('Checkout on PostgreSQL', () => {
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl! }),
  });
  const plans = new PlanAdmin(databaseUrl!);
  const invoices = new InvoiceAdmin(databaseUrl!);
  const checkouts = new Checkouts(databaseUrl!);
  const ledger = new PrismaUsageLedgerRepository(databaseUrl!);
  afterAll(async () => {
    await Promise.all([
      client.$disconnect(),
      plans.close(),
      invoices.close(),
      checkouts.close(),
      ledger.onApplicationShutdown(),
    ]);
  });

  async function plan(overrides: Record<string, unknown> = {}) {
    const definition = {
      slug: `co-${randomUUID().slice(0, 8)}`,
      name: 'Pro',
      public: true,
      currency: 'MMK',
      baseFeeMinor: 60_000,
      monthlyRequestLimit: 1000,
      monthlyCharacterLimit: null,
      overageMode: 'block',
      ...overrides,
    };
    await plans.upsert(definition);
    return definition.slug;
  }

  async function workspace() {
    const organization = await client.organization.create({
      data: { name: 'Lotus Media', slug: `co-${randomUUID()}` },
    });
    const user = await client.user.create({
      data: {
        name: 'Owner',
        email: `owner-${randomUUID()}@example.test`,
        emailVerified: true,
      },
    });
    return {
      organizationId: organization.id,
      actor: { userId: user.id, email: user.email },
    };
  }

  async function openInvoice(organizationId: string, slug: string) {
    return client.$transaction((tx) =>
      createInvoice(tx, {
        organizationId,
        kind: 'proration',
        periodStart: new Date('2026-01-15T00:00:00Z'),
        periodEnd: new Date('2026-02-01T00:00:00Z'),
        currency: 'MMK',
        lines: [
          {
            kind: 'proration',
            description: 'Pro plan, rest of the month',
            quantity: 1n,
            unitMinor: 30_000n,
            amountMinor: 30_000n,
            planSlug: slug,
          },
        ],
        actorEmail: operator,
      }),
    );
  }

  const start = (organizationId: string, invoiceNumber: string) =>
    checkouts.start({
      organizationId,
      invoiceNumber,
      provider,
      userId: null,
      customerEmail: 'o@example.test',
      returnUrl: 'http://localhost:3010/billing',
    });

  const paid = (attempt: {
    externalRef: string;
    invoiceNumber: string;
    amountMinor: bigint;
    currency: string;
  }) => ({
    externalRef: attempt.externalRef,
    invoiceNumber: attempt.invoiceNumber,
    amountMinor: attempt.amountMinor,
    currency: attempt.currency,
  });

  it('pays an invoice once, reusing the pending attempt and ignoring replays', async () => {
    const slug = await plan();
    const { organizationId } = await workspace();
    const invoice = await openInvoice(organizationId, slug);
    const attempt = await start(organizationId, invoice.number);
    expect(attempt).toMatchObject({
      provider: 'test',
      status: 'pending',
      amountMinor: 30_000n,
      currency: 'MMK',
    });
    expect((await start(organizationId, invoice.number)).externalRef).toBe(
      attempt.externalRef,
    );
    const result = await checkouts.complete('test', paid(attempt));
    expect(result).toMatchObject({ outcome: 'paid', appliedPlan: null });
    const stored = await client.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: { payments: true },
    });
    expect(stored.status).toBe('paid');
    expect(stored.payments).toEqual([
      expect.objectContaining({
        method: 'provider',
        provider: 'test',
        externalRef: attempt.externalRef,
        amountMinor: 30_000n,
      }),
    ]);
    expect(await checkouts.complete('test', paid(attempt))).toEqual({
      outcome: 'duplicate',
    });
    expect(
      await checkouts.complete('test', {
        ...paid(attempt),
        externalRef: 'test_unknown',
      }),
    ).toEqual({ outcome: 'unknown' });
    await expect(start(organizationId, invoice.number)).rejects.toMatchObject({
      code: 'not_open',
    });
  });

  it('refuses a mismatched amount, and flags money for an invoice no longer open', async () => {
    const slug = await plan();
    const { organizationId } = await workspace();
    const first = await openInvoice(organizationId, slug);
    const attempt = await start(organizationId, first.number);
    expect(
      await checkouts.complete('test', { ...paid(attempt), amountMinor: 1n }),
    ).toEqual({ outcome: 'mismatch' });
    expect(
      (await client.invoice.findUniqueOrThrow({ where: { id: first.id } }))
        .status,
    ).toBe('open');
    const second = await openInvoice(organizationId, slug);
    const late = await start(organizationId, second.number);
    await invoices.void({
      invoiceNumber: second.number,
      reason: 'Issued in error',
      actorEmail: operator,
    });
    // Voiding expired the attempt, but the money still arrived.
    expect(
      (
        await client.paymentAttempt.findFirstOrThrow({
          where: { externalRef: late.externalRef },
        })
      ).status,
    ).toBe('expired');
    expect(await checkouts.complete('test', paid(late))).toEqual({
      outcome: 'late',
      invoiceNumber: second.number,
    });
  });

  /**
   * A workspace on a free plan with a checkout upgrade waiting for payment,
   * built directly so the test doesn't depend on the day of the month.
   */
  async function waitingCheckout() {
    const free = await plan({ baseFeeMinor: 0 });
    const pro = await plan({ changePolicy: 'self_service' });
    const { organizationId, actor } = await workspace();
    const organization = await client.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    await plans.assign({
      organizationSlug: organization.slug,
      planSlug: free,
      actorEmail: operator,
    });
    const target = await client.plan.findUniqueOrThrow({
      where: { slug: pro },
    });
    const change = await client.planChange.create({
      data: {
        organizationId,
        fromPlanSlug: free,
        planId: target.id,
        channel: 'checkout',
        timing: 'now',
        requesterUserId: actor.userId,
        requesterEmail: actor.email,
        status: 'awaiting_payment',
      },
    });
    const invoice = await client.$transaction((tx) =>
      createInvoice(tx, {
        organizationId,
        kind: 'proration',
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 86_400_000),
        currency: 'MMK',
        lines: [
          {
            kind: 'proration',
            description: 'Pro plan, rest of the month',
            quantity: 1n,
            unitMinor: 2_000n,
            amountMinor: 2_000n,
            planSlug: pro,
          },
        ],
        planChangeId: change.id,
        actorEmail: actor.email,
      }),
    );
    return { organizationId, actor, change, invoice, free, pro };
  }

  const state = async (changeId: string) => ({
    change: (
      await client.planChange.findUniqueOrThrow({ where: { id: changeId } })
    ).status,
    invoice: (
      await client.invoice.findFirstOrThrow({
        where: { planChangeId: changeId },
      })
    ).status,
  });

  it('requests self-service upgrades by checkout only when a provider is set', async () => {
    const pro = await plan({ changePolicy: 'self_service' });
    const { organizationId, actor } = await workspace();
    const approval = await ledger.requestPlanChange(
      organizationId,
      actor,
      { planSlug: pro, timing: 'now' },
      { checkout: false },
    );
    expect(approval).toMatchObject({
      channel: 'approval',
      status: 'pending',
      checkoutInvoice: null,
    });
    await ledger.cancelPlanChange(organizationId, approval.id, actor);
    const change = await ledger.requestPlanChange(
      organizationId,
      actor,
      { planSlug: pro, timing: 'now' },
      { checkout: true },
    );
    expect(change).toMatchObject({
      channel: 'checkout',
      status: 'awaiting_payment',
    });
    expect(
      await client.invoice.findUniqueOrThrow({
        where: { number: change.checkoutInvoice! },
      }),
    ).toMatchObject({
      status: 'open',
      kind: 'proration',
      planChangeId: change.id,
    });
  });

  it('applies a checkout upgrade when its invoice is paid, never dunning it first', async () => {
    const { organizationId, change, invoice, pro } = await waitingCheckout();
    expect(await invoices.runDunning([invoice.id])).toEqual([]);
    await expect(
      plans.approveChange({ changeId: change.id, actorEmail: operator }),
    ).rejects.toThrow(/waiting for checkout payment/);
    await expect(
      plans.rejectChange({
        changeId: change.id,
        actorEmail: operator,
        reason: 'no',
      }),
    ).rejects.toThrow(/waiting for checkout payment/);

    const attempt = await start(organizationId, invoice.number);
    const result = await checkouts.complete('test', paid(attempt));
    expect(result).toMatchObject({ outcome: 'paid', appliedPlan: pro });
    const current = await client.$transaction((tx) =>
      readPlan(tx, organizationId, new Date()),
    );
    expect(current.slug).toBe(pro);
    expect(await state(change.id)).toEqual({
      change: 'applied',
      invoice: 'paid',
    });
    // One proration invoice: the one paid at checkout.
    expect(
      await client.invoice.count({ where: { planChangeId: change.id } }),
    ).toBe(1);
  });

  it('ends a checkout when it is declined, cancelled or left unpaid', async () => {
    const declined = await waitingCheckout();
    const attempt = await start(
      declined.organizationId,
      declined.invoice.number,
    );
    expect(
      await checkouts.fail('test', {
        externalRef: attempt.externalRef,
        reason: 'Declined',
      }),
    ).toMatchObject({ outcome: 'failed', cancelledChange: true });
    expect(await state(declined.change.id)).toEqual({
      change: 'cancelled',
      invoice: 'void',
    });

    const cancelled = await waitingCheckout();
    await ledger.cancelPlanChange(
      cancelled.organizationId,
      cancelled.change.id,
      cancelled.actor,
    );
    expect(await state(cancelled.change.id)).toEqual({
      change: 'cancelled',
      invoice: 'void',
    });

    const stale = await waitingCheckout();
    const staleAttempt = await start(
      stale.organizationId,
      stale.invoice.number,
    );
    await client.$executeRaw`
      UPDATE plan_changes SET created_at = created_at - interval '25 hours'
      WHERE id = ${stale.change.id}::uuid`;
    await client.$executeRaw`
      UPDATE payment_attempts SET expires_at = now() - interval '1 minute'
      WHERE external_ref = ${staleAttempt.externalRef}`;
    const expired = await checkouts.expire();
    expect(expired.attempts).toBeGreaterThanOrEqual(1);
    expect(expired.checkouts).toBeGreaterThanOrEqual(1);
    expect(await state(stale.change.id)).toEqual({
      change: 'expired',
      invoice: 'void',
    });
    expect(
      await client.auditEvent.findFirst({
        where: {
          organizationId: stale.organizationId,
          action: 'billing.plan_change_expired',
        },
      }),
    ).not.toBeNull();
    // Paying the expired checkout's invoice afterwards is flagged, not applied.
    expect(await checkouts.complete('test', paid(staleAttempt))).toEqual({
      outcome: 'late',
      invoiceNumber: stale.invoice.number,
    });
    expect(await state(stale.change.id)).toEqual({
      change: 'expired',
      invoice: 'void',
    });
  });
});
