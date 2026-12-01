import { describe, expect, it } from 'vitest';
import {
  fontRuns,
  renderInvoicePdf,
  type InvoicePdfData,
} from '../src/common/billing/invoice-pdf.js';

const invoice: InvoicePdfData = {
  number: 'MLX-2026-000007',
  kind: 'monthly',
  status: 'open',
  currency: 'MMK',
  periodStart: new Date('2026-11-01T00:00:00Z'),
  periodEnd: new Date('2026-12-01T00:00:00Z'),
  issuedAt: new Date('2026-11-01T02:00:00Z'),
  dueAt: new Date('2026-11-08T02:00:00Z'),
  paidAt: null,
  voidedAt: null,
  voidReason: null,
  totalMinor: 55_000n,
  billTo: {
    name: 'ရွှေမြန်မာ ကုမ္ပဏီ (Shwe Myanmar Co., Ltd.)',
    address: 'No. 1, Pyay Road\nYangon',
    taxId: '123456789',
    note: 'PO 42',
  },
  lines: [
    { description: 'Pro plan, November 2026', amountMinor: 50_000n },
    { description: '60 requests over the allowance', amountMinor: 5_000n },
  ],
  payments: [],
};

/** The text of every page, via pdf.js (which reads the ToUnicode maps). */
async function textOf(pdf: Buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: false,
  }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= document.numPages; number++) {
    const content = await (await document.getPage(number)).getTextContent();
    pages.push(
      content.items.map((item) => ('str' in item ? item.str : '')).join(' '),
    );
  }
  return { pages: document.numPages, text: pages.join('\n') };
}

describe('invoice PDFs', () => {
  it('splits text into Myanmar and Latin font runs, keeping joiners attached', () => {
    expect(fontRuns('ရွှေ Co., Ltd.')).toEqual([
      { face: 'myanmar', text: 'ရွှေ' },
      { face: 'latin', text: ' Co., Ltd.' },
    ]);
    expect(fontRuns('Café Łódź')).toEqual([
      { face: 'latin', text: 'Café ' },
      { face: 'latin-ext', text: 'Ł' },
      { face: 'latin', text: 'ód' },
      { face: 'latin-ext', text: 'ź' },
    ]);
    expect(fontRuns('က‍ျ')).toEqual([{ face: 'myanmar', text: 'က‍ျ' }]);
  });

  it('renders an open invoice with the bill-to, lines, total and how to pay', async () => {
    const pdf = await renderInvoicePdf(invoice, {
      paymentInstructions: 'KBZ Bank 123-456-789',
      issuerName: 'MyanLex Co., Ltd.',
      issuerAddress: 'No. 9, Inya Road\nYangon',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const { pages, text } = await textOf(pdf);
    expect(pages).toBe(1);
    for (const part of [
      'MyanLex Co., Ltd.',
      'No. 9, Inya Road',
      'MLX-2026-000007',
      'Issued: 2026-11-01',
      'Due: 2026-11-08',
      'Period: 2026-11-01 – 2026-11-30',
      '(Shwe Myanmar Co., Ltd.)',
      'Tax ID: 123456789',
      'Reference: PO 42',
      'Pro plan, November 2026',
      'MMK 50,000',
      'Total (MMK)',
      'MMK 55,000',
      'How to pay',
      'KBZ Bank 123-456-789',
      'Include MLX-2026-000007 with your payment.',
    ])
      expect(text).toContain(part);
    expect(text).not.toContain('PAID');
    // Myanmar is embedded as text, not lost: every code point comes back.
    for (const character of 'ရွှေမြန်မာကုမ္ပဏီ')
      expect(text).toContain(character);
  });

  it('keeps line breaks in Myanmar-only addresses', async () => {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await renderInvoicePdf({
      ...invoice,
      billTo: {
        ...invoice.billTo,
        address: 'ဗိုလ်ချုပ်လမ်း\nရန်ကုန်မြို့',
      },
    });
    const page = await (
      await getDocument({ data: new Uint8Array(pdf) }).promise
    ).getPage(1);
    const items = (await page.getTextContent()).items.filter(
      (item) => 'str' in item && /[\u1000-\u109f]/.test(item.str),
    ) as { str: string; transform: number[] }[];
    const lineOf = (text: string) =>
      items.find((item) => item.str.includes(text))!.transform[5]!;
    // pdf.js y grows upwards: the second line sits lower on the page.
    expect(lineOf('ရန်ကုန်')).toBeLessThan(lineOf('လမ်း'));
  });

  it('stamps paid and void invoices and lists payments', async () => {
    const paid = await textOf(
      await renderInvoicePdf({
        ...invoice,
        status: 'paid',
        paidAt: new Date('2026-11-05T00:00:00Z'),
        payments: [
          {
            method: 'wallet',
            amountMinor: 55_000n,
            receivedAt: new Date('2026-11-04T00:00:00Z'),
          },
        ],
      }),
    );
    for (const part of [
      'PAID',
      'Paid: 2026-11-05',
      'MMK 55,000 · Mobile wallet · 2026-11-04',
    ])
      expect(paid.text).toContain(part);
    expect(paid.text).not.toContain('How to pay');
    expect(paid.text).toContain('MyanLex'); // default issuer
    const voided = await textOf(
      await renderInvoicePdf({
        ...invoice,
        status: 'void',
        voidedAt: new Date('2026-11-02T00:00:00Z'),
        voidReason: 'Issued in error',
      }),
    );
    expect(voided.text).toContain('VOID');
    expect(voided.text).toContain('Voided 2026-11-02: Issued in error');
  });

  it('flows long invoices onto more pages', async () => {
    const { pages } = await textOf(
      await renderInvoicePdf({
        ...invoice,
        lines: Array.from({ length: 60 }, (_, index) => ({
          description: `Line ${index + 1}`,
          amountMinor: 1_000n,
        })),
      }),
    );
    expect(pages).toBeGreaterThan(1);
  });
});

describe('invoice PDF attachments', () => {
  it('sends mail without the PDF when it cannot be rendered', async () => {
    const { invoiceAttachment } =
      await import('../src/infrastructure/database/invoice-attachment.js');
    const log: string[] = [];
    const broken = {
      ...invoice,
      currency: 'not-a-currency',
      billTo: null,
      organization: { name: 'Lotus Media', slug: 'lotus' },
      lines: [],
      payments: [],
    } as unknown as Parameters<typeof invoiceAttachment>[0];
    expect(await invoiceAttachment(broken, {}, (line) => log.push(line))).toBe(
      null,
    );
    expect(log).toEqual([
      'Invoice PDF for MLX-2026-000007 could not be rendered; sending the email without it.',
    ]);
    const attachment = await invoiceAttachment(
      { ...broken, currency: 'MMK' } as typeof broken,
      {},
    );
    expect(attachment).toMatchObject({
      filename: 'MLX-2026-000007.pdf',
      contentType: 'application/pdf',
    });
  });
});
