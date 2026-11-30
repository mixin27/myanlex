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
import { PrismaPaymentReportRepository } from '../src/infrastructure/database/prisma-payment-report.repository.js';
import { PrismaUsageLedgerRepository } from '../src/infrastructure/database/prisma-usage-ledger.repository.js';
import { readPlan } from '../src/infrastructure/database/prisma-quota.repository.js';
import type { NewPaymentReport } from '../src/modules/platform/payment-report.js';

const databaseUrl = process.env.MYANLEX_TEST_DATABASE_URL;
const operator = 'ops@example.test';
const today = () => new Date().toISOString().slice(0, 10);
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32, 7),
]);

describe.skipIf(!databaseUrl)('Payment reports on PostgreSQL', () => {
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl! }),
  });
  const plans = new PlanAdmin(databaseUrl!);
  const invoices = new InvoiceAdmin(databaseUrl!);
  const reports = new PrismaPaymentReportRepository(databaseUrl!);
  const ledger = new PrismaUsageLedgerRepository(databaseUrl!);
  afterAll(async () => {
    await Promise.all([
      client.$disconnect(),
      plans.close(),
      invoices.close(),
      reports.onApplicationShutdown(),
      ledger.onApplicationShutdown(),
    ]);
  });

  const report = (overrides: Partial<NewPaymentReport> = {}) => ({
    method: 'wallet' as const,
    wallet: 'kbzpay' as const,
    reference: 'TXN-0091',
    paidOn: today(),
    note: null,
    receipt: { type: 'image/png' as const, data: png },
    ...overrides,
  });

  /** A paid-plan workspace with an Owner and one open monthly invoice. */
  async function invoiced() {
    const slug = `pr-${randomUUID().slice(0, 8)}`;
    await plans.upsert({
      slug,
      name: 'Pro',
      public: true,
      currency: 'MMK',
      baseFeeMinor: 50_000,
      monthlyRequestLimit: 200,
      monthlyCharacterLimit: null,
      overageMode: 'block',
    });
    const organization = await client.organization.create({
      data: { name: 'Lotus Media', slug: `pr-${randomUUID()}` },
    });
    const user = await client.user.create({
      data: {
        name: 'Owner',
        email: `owner-${randomUUID()}@example.test`,
        emailVerified: true,
      },
    });
    const manage = await client.permission.upsert({
      where: { key: 'billing.manage' },
      update: {},
      create: { key: 'billing.manage', description: 'Change plans' },
    });
    const role = await client.role.create({
      data: {
        organizationId: organization.id,
        name: 'Owner',
        slug: 'owner',
        system: true,
        permissions: { create: [{ permissionId: manage.id }] },
      },
    });
    await client.organizationMember.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        roleId: role.id,
      },
    });
    await client.subscription.create({
      data: {
        organizationId: organization.id,
        planId: (await client.plan.findUniqueOrThrow({ where: { slug } })).id,
        status: 'active',
        startsAt: new Date('2020-01-01T00:00:00Z'),
      },
    });
    // Issued directly: issueMonthly would also invoice other test files' workspaces.
    const invoice = await client.$transaction((tx) =>
      createInvoice(tx, {
        organizationId: organization.id,
        kind: 'proration',
        periodStart: new Date('2026-01-15T00:00:00Z'),
        periodEnd: new Date('2026-02-01T00:00:00Z'),
        currency: 'MMK',
        lines: [
          {
            kind: 'proration',
            description: 'Pro plan, rest of the month',
            quantity: 1n,
            unitMinor: 50_000n,
            amountMinor: 50_000n,
            planSlug: slug,
          },
        ],
        actorEmail: operator,
      }),
    );
    return {
      organizationId: organization.id,
      invoice,
      plan: slug,
      actor: { userId: user.id, email: user.email },
    };
  }

  /** Moves an invoice's issue and due dates back by `days`. */
  async function age(invoiceId: string, days: number) {
    await client.$executeRaw`ALTER TABLE invoices DISABLE TRIGGER invoices_guard`;
    await client.$executeRawUnsafe(
      `UPDATE invoices SET issued_at = issued_at - interval '${days} days', due_at = due_at - interval '${days} days' WHERE id = $1::uuid`,
      invoiceId,
    );
    await client.$executeRaw`ALTER TABLE invoices ENABLE TRIGGER invoices_guard`;
  }

  it('stores a report with its receipt, one pending per invoice, and audits it', async () => {
    const { organizationId, invoice, actor } = await invoiced();
    const created = await reports.create(
      organizationId,
      invoice.number,
      actor,
      report(),
    );
    expect(created).toMatchObject({
      organizationName: 'Lotus Media',
      invoice: { number: invoice.number, currency: 'MMK', totalMinor: 50_000n },
      report: {
        status: 'pending',
        method: 'wallet',
        wallet: 'kbzpay',
        paidOn: today(),
        receipt: { type: 'image/png', size: png.length },
        reporterEmail: actor.email,
      },
    });
    await expect(
      reports.create(organizationId, invoice.number, actor, report()),
    ).rejects.toMatchObject({ code: 'pending_exists' });
    // Concurrent reports: exactly one wins.
    await reports.cancel(organizationId, created.report.id, actor);
    const raced = await Promise.allSettled(
      [1, 2, 3].map(() =>
        reports.create(organizationId, invoice.number, actor, report()),
      ),
    );
    expect(
      raced.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const file = await reports.receipt(organizationId, created.report.id);
    expect(file?.type).toBe('image/png');
    expect(Buffer.compare(file!.data, png)).toBe(0);
    // Another workspace sees nothing.
    expect(await reports.receipt(randomUUID(), created.report.id)).toBeNull();
    expect(await reports.forInvoice(randomUUID(), invoice.number)).toBeNull();
    const listed = await reports.forInvoice(organizationId, invoice.number);
    expect(listed!.map((row) => row.status)).toEqual(['pending', 'cancelled']);
    const overview = await ledger.billing(organizationId);
    expect(overview.outstanding[0]).toMatchObject({ reported: 1 });
    expect(
      (await ledger.invoice(organizationId, invoice.number))!.paymentReported,
    ).toBe(true);
    const audit = await client.auditEvent.findMany({
      where: { organizationId, action: { startsWith: 'billing.payment_' } },
      select: { action: true, metadata: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.map((event) => event.action)).toEqual([
      'billing.payment_reported',
      'billing.payment_report_cancelled',
      'billing.payment_reported',
    ]);
    expect(audit[0]!.metadata).toMatchObject({
      number: invoice.number,
      method: 'wallet',
      wallet: 'kbzpay',
      receipt: true,
    });
  });

  it('refuses closed invoices, future and too-early dates, and bad data at the database', async () => {
    const { organizationId, invoice, actor } = await invoiced();
    const tomorrow = new Date(Date.now() + 86_400_000)
      .toISOString()
      .slice(0, 10);
    await expect(
      reports.create(
        organizationId,
        invoice.number,
        actor,
        report({ paidOn: tomorrow }),
      ),
    ).rejects.toMatchObject({ code: 'invalid_date' });
    await expect(
      reports.create(
        organizationId,
        invoice.number,
        actor,
        report({ paidOn: '2020-01-01' }),
      ),
    ).rejects.toMatchObject({ code: 'invalid_date' });
    await expect(
      reports.create(organizationId, 'MLX-1999-000001', actor, report()),
    ).rejects.toMatchObject({ code: 'not_found' });
    await invoices.void({
      invoiceNumber: invoice.number,
      reason: 'Issued in error',
      actorEmail: operator,
    });
    await expect(
      reports.create(organizationId, invoice.number, actor, report()),
    ).rejects.toMatchObject({ code: 'not_open' });
    await expect(
      client.$executeRaw`
        INSERT INTO payment_reports (id, invoice_id, organization_id, method, wallet, reference, paid_on)
        VALUES (${randomUUID()}::uuid, ${invoice.id}::uuid, ${organizationId}::uuid, 'bank_transfer', 'kbzpay', 'x', CURRENT_DATE)`,
    ).rejects.toThrow();
    await expect(
      client.$executeRaw`
        INSERT INTO payment_reports (id, invoice_id, organization_id, method, reference, paid_on, receipt_type, receipt_size)
        VALUES (${randomUUID()}::uuid, ${invoice.id}::uuid, ${organizationId}::uuid, 'bank_transfer', 'x', CURRENT_DATE, 'text/html', 10)`,
    ).rejects.toThrow();
  });

  it('confirms a report: pays the invoice on the reported day and links the payment', async () => {
    const { organizationId, invoice, actor } = await invoiced();
    const { report: pending } = await reports.create(
      organizationId,
      invoice.number,
      actor,
      report(),
    );
    const listed = (await invoices.reports()).filter(
      (row) => row.report.id === pending.id,
    );
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      invoice: { number: invoice.number, totalMinor: 50_000n },
      organization: { name: 'Lotus Media' },
    });
    const paid = await invoices.confirmReport({
      reportId: pending.id,
      actorEmail: operator,
    });
    expect(paid.invoice.status).toBe('paid');
    expect(paid.invoice.payments).toEqual([
      expect.objectContaining({
        method: 'wallet',
        provider: null,
        amountMinor: 50_000n,
        note: 'KBZPay TXN-0091',
        recordedBy: operator,
        receivedAt: new Date(`${today()}T00:00:00Z`),
      }),
    ]);
    const row = await client.paymentReport.findUniqueOrThrow({
      where: { id: pending.id },
    });
    expect(row).toMatchObject({
      status: 'confirmed',
      decidedBy: operator,
      paymentId: paid.invoice.payments[0]!.id,
    });
    await expect(
      invoices.confirmReport({ reportId: pending.id, actorEmail: operator }),
    ).rejects.toThrow(/already confirmed/);
    const audit = await client.auditEvent.findFirstOrThrow({
      where: { organizationId, action: 'billing.invoice_paid' },
    });
    expect(audit.metadata).toMatchObject({
      method: 'wallet',
      reportId: pending.id,
    });
  });

  it('rejects with a reason, and a payment recorded by hand closes a waiting report', async () => {
    const { organizationId, invoice, actor } = await invoiced();
    const first = await reports.create(
      organizationId,
      invoice.number,
      actor,
      report({ method: 'bank_transfer', wallet: null, receipt: null }),
    );
    await expect(
      invoices.rejectReport({
        reportId: first.report.id,
        reason: '  ',
        actorEmail: operator,
      }),
    ).rejects.toThrow(/reason/);
    const rejected = await invoices.rejectReport({
      reportId: first.report.id,
      reason: 'No transfer with this reference arrived.',
      actorEmail: operator,
    });
    expect(rejected.report).toMatchObject({
      status: 'rejected',
      rejectReason: 'No transfer with this reference arrived.',
      wallet: null,
      receipt: null,
    });
    expect(rejected.invoice.status).toBe('open');
    const second = await reports.create(
      organizationId,
      invoice.number,
      actor,
      report(),
    );
    await invoices.recordPayment({
      invoiceNumber: invoice.number,
      method: 'bank_transfer',
      note: 'KBZ transfer 0091',
      actorEmail: operator,
    });
    expect(
      await client.paymentReport.findUniqueOrThrow({
        where: { id: second.report.id },
        select: { status: true, paymentId: true },
      }),
    ).toMatchObject({ status: 'confirmed', paymentId: expect.any(String) });
    expect(
      (
        await client.auditEvent.findFirstOrThrow({
          where: { organizationId, action: 'billing.payment_report_rejected' },
        })
      ).metadata,
    ).toMatchObject({ number: invoice.number, reportId: first.report.id });
  });

  it('holds reminders and suspension for 3 days after a report', async () => {
    const { organizationId, invoice, actor, plan } = await invoiced();
    expect(
      (await invoices.runDunning([invoice.id])).map((action) => action.kind),
    ).toEqual(['reminder']);
    // Day 4, reported: the day-3 reminder waits.
    await age(invoice.id, 4);
    const { report: pending } = await reports.create(
      organizationId,
      invoice.number,
      actor,
      report(),
    );
    expect(await invoices.runDunning([invoice.id])).toEqual([]);
    // Overdue, but the report is fresh: no suspension.
    await age(invoice.id, 4);
    expect(await invoices.runDunning([invoice.id])).toEqual([]);
    const planNow = () =>
      client.$transaction((tx) => readPlan(tx, organizationId, new Date()));
    expect((await planNow()).slug).toBe(plan);
    // Three days after the report: suspended.
    await client.$executeRaw`
      UPDATE payment_reports SET reported_at = reported_at - interval '3 days 1 minute'
      WHERE id = ${pending.id}::uuid`;
    expect(
      (await invoices.runDunning([invoice.id])).map((action) => action.kind),
    ).toEqual(['suspended']);
    expect((await planNow()).slug).toBe('free');
  });

  it('resumes dunning at once when a report is rejected after the due date', async () => {
    const { organizationId, invoice, actor } = await invoiced();
    await invoices.runDunning([invoice.id]);
    await age(invoice.id, 8);
    const { report: pending } = await reports.create(
      organizationId,
      invoice.number,
      actor,
      report(),
    );
    expect(await invoices.runDunning([invoice.id])).toEqual([]);
    await invoices.rejectReport({
      reportId: pending.id,
      reason: 'Wrong amount',
      actorEmail: operator,
    });
    expect(
      (await invoices.runDunning([invoice.id])).map((action) => action.kind),
    ).toEqual(['suspended']);
  });

  it('voids cancel waiting reports, and cleanup clears old receipt files', async () => {
    const { organizationId, invoice, actor } = await invoiced();
    const { report: pending } = await reports.create(
      organizationId,
      invoice.number,
      actor,
      report(),
    );
    await invoices.void({
      invoiceNumber: invoice.number,
      reason: 'Issued in error',
      actorEmail: operator,
    });
    const row = await client.paymentReport.findUniqueOrThrow({
      where: { id: pending.id },
    });
    expect(row.status).toBe('cancelled');
    expect(await invoices.clearReceipts(new Date(Date.now() - 60_000))).toBe(0);
    expect(
      await invoices.clearReceipts(new Date(Date.now() + 60_000)),
    ).toBeGreaterThanOrEqual(1);
    const cleared = await client.paymentReport.findUniqueOrThrow({
      where: { id: pending.id },
    });
    expect([
      cleared.receiptData,
      cleared.receiptType,
      cleared.receiptSize,
    ]).toEqual([null, null, null]);
    expect(await invoices.reportReceipt(pending.id)).toBeNull();
    expect(await reports.receipt(organizationId, pending.id)).toBeNull();
  });
});
