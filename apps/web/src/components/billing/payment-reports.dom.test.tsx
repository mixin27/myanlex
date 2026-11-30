// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
import { PaymentReportList, ReportPaymentButton } from './payment-reports';
import type { PaymentReport } from '@/lib/platform-types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
afterEach(() => {
  container?.remove();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return container;
}

const report = (overrides: Partial<PaymentReport> = {}): PaymentReport => ({
  id: 'r1',
  invoiceNumber: 'MLX-2026-000007',
  method: 'wallet',
  wallet: 'kbzpay',
  reference: 'TXN-0091',
  paidOn: '2026-11-18',
  note: null,
  receipt: { type: 'image/png', size: 40 },
  status: 'pending',
  reporterEmail: 'olivia@example.com',
  reportedAt: '2026-11-18T09:00:00.000Z',
  decidedAt: null,
  rejectReason: null,
  ...overrides,
});

async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('lists reports with their status, reason, receipt link and withdraw action', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const root = await render(
    <PaymentReportList
      organizationId="org"
      canManage
      reports={[
        report(),
        report({
          id: 'r0',
          method: 'bank_transfer',
          wallet: null,
          receipt: null,
          status: 'rejected',
          rejectReason: 'No transfer with this reference arrived.',
        }),
      ]}
    />,
  );
  const text = root.textContent!;
  for (const part of [
    'KBZPay · TXN-0091',
    'Waiting for confirmation',
    'Bank transfer · TXN-0091',
    'Not confirmed',
    'Why: No transfer with this reference arrived.',
    'Paid 2026-11-18 · reported 2026-11-18 by olivia@example.com',
  ])
    expect(text).toContain(part);
  const links = [...root.querySelectorAll('a')];
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/v1/platform/organizations/org/billing/payment-reports/r1/receipt',
  ]);
  const withdraw = [...root.querySelectorAll('button')];
  expect(withdraw.map((button) => button.textContent)).toEqual(['Withdraw']);
  await act(async () => withdraw[0]!.click());
  expect(fetch).toHaveBeenCalledWith(
    '/v1/platform/organizations/org/billing/payment-reports/r1/cancel',
    expect.objectContaining({ method: 'POST' }),
  );
});

it('hides actions without billing.manage and renders nothing without reports', async () => {
  let root = await render(
    <PaymentReportList
      organizationId="org"
      canManage={false}
      reports={[report()]}
    />,
  );
  expect(root.querySelectorAll('button')).toHaveLength(0);
  root.remove();
  root = await render(
    <PaymentReportList organizationId="org" canManage reports={[]} />,
  );
  expect(root.textContent).toBe('');
});

it('reports a wallet payment with a receipt as JSON', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ id: 'r1' }), { status: 201 }),
    );
  vi.stubGlobal('fetch', fetch);
  const root = await render(
    <ReportPaymentButton
      organizationId="org"
      invoiceNumber="MLX-2026-000007"
    />,
  );
  await act(async () => root.querySelector('button')!.click());
  const dialog = document.body;
  await act(async () =>
    dialog.querySelector<HTMLInputElement>('input[value=wallet]')!.click(),
  );
  await type(
    dialog.querySelector<HTMLInputElement>('input[maxlength="200"]')!,
    'TXN-0091',
  );
  await type(
    dialog.querySelector<HTMLInputElement>('input[type=date]')!,
    '2026-11-18',
  );
  const file = new File(
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2])],
    'r.png',
    {
      type: 'image/png',
    },
  );
  const picker = dialog.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(picker, 'files', { value: [file] });
  await act(async () =>
    picker.dispatchEvent(new Event('change', { bubbles: true })),
  );
  await act(async () => dialog.querySelector('form')!.requestSubmit());
  expect(fetch).toHaveBeenCalledWith(
    '/v1/platform/organizations/org/billing/invoices/MLX-2026-000007/payment-reports',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
    method: 'wallet',
    wallet: 'kbzpay',
    reference: 'TXN-0091',
    paidOn: '2026-11-18',
    receipt: { contentType: 'image/png', data: 'iVBORwEC' },
  });
});

it('refuses receipts of the wrong type or over 2 MB before sending', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const root = await render(
    <ReportPaymentButton
      organizationId="org"
      invoiceNumber="MLX-2026-000007"
    />,
  );
  await act(async () => root.querySelector('button')!.click());
  const picker =
    document.body.querySelector<HTMLInputElement>('input[type=file]')!;
  for (const [file, message] of [
    [
      new File(['<svg/>'], 'r.svg', { type: 'image/svg+xml' }),
      'Attach a JPEG, PNG or PDF file.',
    ],
    [
      new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'r.pdf', {
        type: 'application/pdf',
      }),
      'The receipt must be 2 MB or smaller.',
    ],
  ] as const) {
    Object.defineProperty(picker, 'files', {
      value: [file],
      configurable: true,
    });
    await act(async () =>
      picker.dispatchEvent(new Event('change', { bubbles: true })),
    );
    expect(document.body.querySelector('[role=alert]')?.textContent).toBe(
      message,
    );
  }
  expect(fetch).not.toHaveBeenCalled();
});
