// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { PayNowButton } from './pay-now';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
afterEach(() => {
  container?.remove();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <PayNowButton
        organizationId="org"
        invoiceNumber="MLX-2026-000007"
        providerLabel="Test provider"
      />,
    ),
  );
  return container;
}

const attempt = (overrides: Record<string, unknown>) =>
  new Response(
    JSON.stringify({
      provider: 'test',
      invoiceNumber: 'MLX-2026-000007',
      status: 'pending',
      amountMinor: '55000',
      currency: 'MMK',
      redirectUrl: null,
      qrPayload: null,
      expiresAt: '2026-12-01T10:30:00.000Z',
      ...overrides,
    }),
    { status: 200 },
  );

it('starts the payment and follows the provider page', async () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  const fetch = vi
    .fn()
    .mockResolvedValue(attempt({ redirectUrl: 'https://pay.example/x' }));
  vi.stubGlobal('fetch', fetch);
  const root = await render();
  expect(root.textContent).toContain('With Test provider');
  await act(async () => root.querySelector('button')!.click());
  expect(fetch).toHaveBeenCalledWith(
    '/v1/platform/organizations/org/billing/invoices/MLX-2026-000007/pay',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(assign).toHaveBeenCalledWith('https://pay.example/x');
});

it('shows a QR payload, or the error', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(attempt({ qrPayload: '000201010212…' }))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: 'Invoice MLX-2026-000007 is paid.' }),
        {
          status: 409,
        },
      ),
    );
  vi.stubGlobal('fetch', fetch);
  const root = await render();
  await act(async () => root.querySelector('button')!.click());
  expect(root.textContent).toContain('Scan to pay: 000201010212…');
  await act(async () => root.querySelector('button')!.click());
  expect(root.querySelector('[role=alert]')?.textContent).toBe(
    'Invoice MLX-2026-000007 is paid.',
  );
});
