import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
const { readPlatform } = vi.hoisted(() => ({ readPlatform: vi.fn() }));
vi.mock('../src/lib/platform-server', () => ({ readPlatform }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not-found');
  },
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/billing',
}));
import BillingPage from '../src/app/(portal)/billing/page';
import InvoicePage from '../src/app/(portal)/billing/invoices/[number]/page';
import type {
  BillingOverview,
  Invoice,
  PaymentReport,
  PlanChange,
  PlanTerms,
} from '../src/lib/platform-types';

const organization = '3a450187-fa8b-464f-9564-cb5cae9fcd94';
const org = { id: organization, name: 'Team', slug: 'team' };
const pro: PlanTerms = {
  name: 'Pro',
  slug: 'pro',
  monthlyRequestLimit: '100000',
  monthlyCharacterLimit: '10000000',
  currency: 'MMK',
  baseFeeMinor: '50000',
  overageMode: 'allow',
  requestBlock: '1000',
  requestBlockPriceMinor: '500',
  characterBlock: '100000',
  characterBlockPriceMinor: '300',
  requestCeiling: '200000',
  characterCeiling: null,
};
const overview: BillingOverview = {
  organizationId: organization,
  generatedAt: '2026-11-19T10:00:00.000Z',
  plan: { ...pro, source: 'subscription', description: 'For production apps' },
  currentMonth: {
    month: '2026-11',
    timezone: 'UTC',
    totals: { requests: '101001', characters: '5' },
    charges: {
      currency: 'MMK',
      baseFeeMinor: '50000',
      requests: {
        units: '1001',
        blocks: '2',
        blockSize: '1000',
        blockPriceMinor: '500',
        amountMinor: '1000',
      },
      characters: {
        units: '0',
        blocks: '0',
        blockSize: '100000',
        blockPriceMinor: '300',
        amountMinor: '0',
      },
      totalMinor: '51000',
      estimated: true,
    },
  },
  subscriptions: [
    {
      id: 's1',
      plan: { name: 'Pro', slug: 'pro' },
      startsAt: '2026-11-03T00:00:00.000Z',
      endsAt: null,
      status: 'current',
      note: 'Signed order 42',
    },
  ],
  publicPlans: [
    {
      ...pro,
      description: null,
      changePolicy: 'approval',
      change: {
        kind: 'upgrade',
        nowAllowed: true,
        prorationMinor: null,
        currency: 'MMK',
      },
    },
    {
      ...pro,
      name: 'Team',
      slug: 'team',
      currency: 'USD',
      baseFeeMinor: '9900',
      overageMode: 'block',
      requestCeiling: null,
      description: null,
      changePolicy: 'approval',
      change: {
        kind: 'upgrade',
        nowAllowed: true,
        prorationMinor: '4000',
        currency: 'USD',
      },
    },
  ],
  freeChange: {
    kind: 'downgrade',
    nowAllowed: false,
    prorationMinor: null,
    currency: 'MMK',
  },
  outstanding: [],
  suspended: null,
  paymentInstructions: null,
  changes: [],
  openChange: null,
  checkout: null,
  canRequestChange: false,
  usageAlerts: [],
  profile: {
    legalName: 'Team Media Co., Ltd.',
    address: 'No. 1, Pyay Road\nYangon',
    taxId: null,
    invoiceNote: null,
    emails: [
      {
        id: 'e1',
        email: 'ap@team.test',
        status: 'pending',
        sentAt: '2026-11-19T09:00:00.000Z',
        confirmedAt: null,
      },
    ],
  },
};
const pending: PlanChange = {
  id: 'c1',
  channel: 'approval',
  status: 'pending',
  fromPlanSlug: 'pro',
  plan: { name: 'Team', slug: 'team' },
  timing: 'next_month',
  requestedStartsAt: '2026-12-01T00:00:00.000Z',
  note: null,
  requesterEmail: 'owner@example.test',
  createdAt: '2026-11-19T09:00:00.000Z',
  decidedAt: null,
  decisionNote: null,
};
const rejected: PlanChange = {
  ...pending,
  id: 'c0',
  status: 'rejected',
  timing: 'now',
  requestedStartsAt: null,
  createdAt: '2026-11-10T09:00:00.000Z',
  decidedAt: '2026-11-11T09:00:00.000Z',
  decisionNote: 'Annual agreement needed first',
};
let current: BillingOverview = overview;
const invoice: Invoice = {
  number: 'MLX-2026-000007',
  kind: 'monthly',
  status: 'open',
  periodStart: '2026-11-01T00:00:00.000Z',
  periodEnd: '2026-12-01T00:00:00.000Z',
  currency: 'MMK',
  subtotalMinor: '55000',
  totalMinor: '55000',
  issuedAt: '2026-11-01T02:00:00.000Z',
  dueAt: '2026-11-08T02:00:00.000Z',
  paidAt: null,
  voidedAt: null,
  voidReason: null,
  billTo: null,
  overdue: true,
  suspended: true,
  paymentReported: false,
  lines: [
    {
      kind: 'base_fee',
      description: 'Pro plan, November 2026',
      quantity: '1',
      unitMinor: '50000',
      amountMinor: '50000',
    },
    {
      kind: 'request_overage',
      description: '60 requests over the allowance in October 2026 (2 × 50)',
      quantity: '2',
      unitMinor: '2500',
      amountMinor: '5000',
    },
  ],
  payments: [],
};
let invoices: Invoice[] = [];
let invoiceOverride: Invoice | null = null;
let invoiceReports: PaymentReport[] = [];

function serve(permissions: string[]) {
  readPlatform.mockImplementation(async (path: string) => {
    if (path === 'organizations') return { items: [org], nextCursor: null };
    if (path === `organizations/${organization}`)
      return { ...org, permissions };
    if (path === `organizations/${organization}/billing`) return current;
    if (path.startsWith(`organizations/${organization}/billing/invoices?`))
      return { items: invoices, nextCursor: null };
    if (
      path ===
      `organizations/${organization}/billing/invoices/${invoice.number}`
    )
      return {
        ...(invoiceOverride ?? invoice),
        paymentInstructions: 'KBZ Bank 123-456',
        paymentReports: invoiceReports,
        payOnline: null,
      };
    throw new Error(`unexpected ${path}`);
  });
}
const render = async () =>
  renderToStaticMarkup(
    (await BillingPage({
      searchParams: Promise.resolve({ organization }),
    })) as ReactElement,
  ).replace(/\u00a0/g, ' ');

describe('billing page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    current = overview;
    invoices = [];
    vi.unstubAllEnvs();
  });

  it('shows the plan, the estimate, history and other public plans', async () => {
    serve(['billing.read']);
    vi.stubEnv('MYANLEX_BILLING_CONTACT', 'billing@example.test');
    const html = await render();
    for (const text of [
      'Billing details',
      'Team Media Co., Ltd.',
      'ap@team.test',
      'Waiting for confirmation',
      'Until an address is confirmed, invoices go to members who can manage billing.',
      'Current plan',
      'MMK 50,000',
      'For production apps',
      'MMK 500 per 1,000 requests over the allowance, up to 200,000 requests a month.',
      'Estimated total',
      'MMK 51,000',
      'Signed order 42',
      'Current',
      'Other plans',
      '$99.00',
      'Requests are refused once 100,000 requests are used in a month.',
      'href="mailto:billing@example.test"',
    ])
      expect(html).toContain(text);
    // The current plan is not repeated under "Other plans".
    expect(html.match(/For production apps/g)).toHaveLength(1);
  });

  it('does not fetch billing without billing.read', async () => {
    serve(['usage.read']);
    const html = await render();
    expect(html).toContain('Access restricted');
    expect(readPlatform.mock.calls.map(([path]) => path)).not.toContain(
      `organizations/${organization}/billing`,
    );
  });

  it('offers plan requests only to members who can manage billing', async () => {
    serve(['billing.read', 'billing.manage']);
    current = { ...overview, canRequestChange: true };
    const html = await render();
    // The current plan (Pro) is not offered; only Team is.
    expect(html.match(/Request this plan/g)).toHaveLength(1);
    expect(html).toContain('Switch to Free');
    expect(html).toContain('reviewed by the MyanLex team');

    current = overview;
    const readOnly = await render();
    expect(readOnly).not.toContain('Request this plan');
    expect(readOnly).not.toContain('Switch to Free');
    expect(readOnly).toContain('Ask a workspace Owner to change the plan.');
  });

  it('shows the open change instead of new requests, and the history', async () => {
    serve(['billing.read', 'billing.manage']);
    current = {
      ...overview,
      canRequestChange: true,
      openChange: pending,
      changes: [pending, rejected],
    };
    const html = await render();
    expect(html).toContain('Waiting for review: move to Team');
    expect(html).toContain('from 1 December 2026');
    expect(html).toContain('Cancel request');
    expect(html).not.toContain('Request this plan');
    expect(html).toContain('Plan change requests');
    expect(html).toContain('Not approved');
    expect(html).toContain('Annual agreement needed first');
  });

  it('lists invoices and warns about overdue and suspended workspaces', async () => {
    serve(['billing.read']);
    invoices = [
      invoice,
      {
        ...invoice,
        number: 'MLX-2026-000003',
        status: 'paid',
        overdue: false,
        suspended: false,
        paidAt: '2026-10-03T00:00:00.000Z',
      },
    ];
    current = {
      ...overview,
      outstanding: [
        {
          currency: 'MMK',
          totalMinor: '55000',
          invoices: 1,
          oldestDueAt: invoice.dueAt,
          overdue: true,
          reported: 0,
        },
      ],
      suspended: { invoiceNumber: invoice.number, plan: 'pro' },
      paymentInstructions: 'KBZ Bank 123-456',
    };
    const html = await render();
    for (const text of [
      'moved to the Free plan because invoice',
      'Paying it restores the pro plan',
      'How to pay: </span>KBZ Bank 123-456',
      'MLX-2026-000007',
      `/billing/invoices/MLX-2026-000007?organization=${organization}`,
      '2026-11-01 – 2026-11-30',
      'MMK 55,000',
      'Overdue',
      'Paid',
    ])
      expect(html).toContain(text);

    current = { ...current, suspended: null };
    expect(await render()).toContain('Overdue: MMK 55,000');
    current = { ...overview, outstanding: [] };
    invoices = [];
    const quiet = await render();
    expect(quiet).not.toContain('role="alert"');
    expect(quiet).toContain('No invoices yet');
  });

  it('renders a printable invoice', async () => {
    serve(['billing.read']);
    const html = renderToStaticMarkup(
      (await InvoicePage({
        params: Promise.resolve({ number: invoice.number }),
        searchParams: Promise.resolve({ organization }),
      })) as ReactElement,
    ).replace(/\u00a0/g, ' ');
    for (const text of [
      'invoice-print',
      'Download PDF',
      '/v1/platform/organizations/3a450187-fa8b-464f-9564-cb5cae9fcd94/billing/invoices/MLX-2026-000007/pdf',
      'Print',
      'Bill to',
      'Team',
      'Pro plan, November 2026',
      'Total (MMK)',
      'MMK 55,000',
      'How to pay',
      'KBZ Bank 123-456',
      'restores the workspace’s plan',
    ])
      expect(html).toContain(text);
    // Issued invoices show the bill-to as it was when issued.
    invoiceOverride = {
      ...invoice,
      billTo: {
        name: 'Team Media Co., Ltd.',
        address: 'No. 1, Pyay Road\nYangon',
        taxId: '123456789',
        note: 'PO 42',
      },
    };
    const detailed = renderToStaticMarkup(
      (await InvoicePage({
        params: Promise.resolve({ number: invoice.number }),
        searchParams: Promise.resolve({ organization }),
      })) as ReactElement,
    );
    for (const text of [
      'Team Media Co., Ltd.',
      'No. 1, Pyay Road\nYangon',
      'Tax ID: 123456789',
      'Reference: PO 42',
    ])
      expect(detailed).toContain(text);
    invoiceOverride = null;
    await expect(
      InvoicePage({
        params: Promise.resolve({ number: 'bad' }),
        searchParams: Promise.resolve({ organization }),
      }),
    ).rejects.toThrow('not-found');
  });

  it('offers Report a payment to billing managers, and shows a pending report', async () => {
    const page = async () =>
      renderToStaticMarkup(
        (await InvoicePage({
          params: Promise.resolve({ number: invoice.number }),
          searchParams: Promise.resolve({ organization }),
        })) as ReactElement,
      ).replace(/\u00a0/g, ' ');
    serve(['billing.read']);
    expect(await page()).not.toContain('Report a payment');
    serve(['billing.read', 'billing.manage']);
    expect(await page()).toContain('Report a payment');
    invoiceReports = [
      {
        id: 'r1',
        invoiceNumber: invoice.number,
        method: 'wallet',
        wallet: 'wavepay',
        reference: 'WP-77',
        paidOn: '2026-11-18',
        note: null,
        receipt: null,
        status: 'pending',
        reporterEmail: 'o@example.com',
        reportedAt: '2026-11-18T09:00:00.000Z',
        decidedAt: null,
        rejectReason: null,
      },
    ];
    invoiceOverride = { ...invoice, paymentReported: true };
    const pending = await page();
    invoiceReports = [];
    invoiceOverride = null;
    expect(pending).not.toContain('>Report a payment<');
    for (const text of [
      'You reported paying this invoice by WavePay on 2026-11-18 (reference WP-77)',
      'Payment reported',
      'Payment reports',
      'Withdraw',
    ])
      expect(pending).toContain(text);
  });

  it('tells overdue workspaces a reported payment is being checked', async () => {
    serve(['billing.read']);
    current = {
      ...overview,
      outstanding: [
        {
          currency: 'MMK',
          totalMinor: '55000',
          invoices: 1,
          oldestDueAt: invoice.dueAt,
          overdue: true,
          reported: 1,
        },
      ],
    };
    const html = await render();
    current = overview;
    expect(html).toContain(
      'A payment you reported is waiting for confirmation. The workspace keeps its plan for up to 3 days',
    );
  });

  it('shows the most severe usage alert of the month', async () => {
    serve(['billing.read']);
    expect(await render()).not.toContain('Usage alert');
    const alert = (kind: 'allowance_80' | 'allowance_100' | 'ceiling_90') => ({
      kind,
      dimension: 'requests' as const,
      used: kind === 'allowance_80' ? '8000' : '10000',
      limit: '10000',
      createdAt: '2026-11-19T09:00:00.000Z',
    });
    current = { ...overview, usageAlerts: [alert('allowance_80')] };
    const early = await render();
    expect(early).toContain('aria-label="Usage alert"');
    expect(early).toContain('role="status"');
    expect(early).toContain(
      'You’ve used 80% of this month’s requests (8,000 of 10,000).',
    );
    // The overview plan bills overage: reaching 100% is a notice, not an error.
    current = {
      ...overview,
      usageAlerts: [alert('allowance_80'), alert('allowance_100')],
    };
    const used = await render();
    expect(used).toContain('This month’s requests allowance is used up');
    expect(used).toContain('billed as overage');
    current = {
      ...overview,
      usageAlerts: [alert('allowance_100'), alert('ceiling_90')],
    };
    const ceiling = await render();
    expect(ceiling).toContain('role="alert"');
    expect(ceiling).toContain('close to this month’s overage ceiling');
    current = {
      ...overview,
      plan: { ...overview.plan, overageMode: 'block' },
      usageAlerts: [alert('allowance_80'), alert('allowance_100')],
    };
    const blocked = await render();
    expect(blocked).toContain('role="alert"');
    expect(blocked).toContain('API requests are refused until 1 December');
  });

  it('rejects malformed workspace ids', async () => {
    await expect(
      BillingPage({ searchParams: Promise.resolve({ organization: 'x' }) }),
    ).rejects.toThrow('not-found');
  });
});
