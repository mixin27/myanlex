import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import PDFDocument from 'pdfkit';

import { money } from './money.js';

/**
 * Invoice PDFs (ADR 0026, "Invoice PDFs"): the same content as the portal's
 * printable invoice, attached to invoice and receipt email and downloadable
 * from the portal. Text is set in Noto Sans Myanmar (OFL), whose Myanmar,
 * Latin and Latin Extended files are chosen per character; fontkit shapes
 * Myanmar (medials, kinzi, stacks) correctly.
 */

export interface InvoicePdfData {
  readonly number: string;
  readonly kind: 'monthly' | 'proration';
  readonly status: 'open' | 'paid' | 'void';
  readonly currency: string;
  readonly periodStart: Date;
  /** Exclusive. */
  readonly periodEnd: Date;
  readonly issuedAt: Date;
  readonly dueAt: Date;
  readonly paidAt: Date | null;
  readonly voidedAt: Date | null;
  readonly voidReason: string | null;
  readonly totalMinor: bigint;
  readonly billTo: {
    readonly name: string;
    readonly address: string | null;
    readonly taxId: string | null;
    readonly note: string | null;
  };
  readonly lines: readonly {
    readonly description: string;
    readonly amountMinor: bigint;
  }[];
  readonly payments: readonly {
    readonly method: string;
    readonly amountMinor: bigint;
    readonly receivedAt: Date;
  }[];
}

export interface InvoicePdfContext {
  /** MYANLEX_BILLING_PAYMENT_INSTRUCTIONS. */
  readonly paymentInstructions?: string | null | undefined;
  /** MYANLEX_BILLING_ISSUER_NAME, default "MyanLex". */
  readonly issuerName?: string | null | undefined;
  /** MYANLEX_BILLING_ISSUER_ADDRESS (may contain line breaks). */
  readonly issuerAddress?: string | null | undefined;
}

type Face = 'myanmar' | 'latin' | 'latin-ext';
type Weight = 400 | 700;

const PACKAGE = '@fontsource/noto-sans-myanmar';
// createRequire works both as ESM (the API) and under tsx's CommonJS mode
// (the operator scripts), where import.meta.resolve is unavailable.
const resolve = (path: string) =>
  createRequire(import.meta.url).resolve(`${PACKAGE}/${path}`);
const fontPath = (face: Face, weight: Weight) =>
  resolve(`files/noto-sans-myanmar-${face}-${weight}-normal.woff`);

/** Code-point ranges of each font file, from the package's unicode.json. */
let ranges: Record<Face, [number, number][]> | null = null;
function faceRanges() {
  if (ranges) return ranges;
  const raw = JSON.parse(
    readFileSync(resolve('unicode.json'), 'utf8'),
  ) as Record<string, string>;
  const parse = (list = '') =>
    list.split(',').map((range): [number, number] => {
      const [start = '', end = start] = range.replace(/U\+/g, '').split('-');
      return [parseInt(start, 16), parseInt(end, 16)];
    });
  ranges = {
    myanmar: parse(raw.myanmar),
    latin: parse(raw.latin),
    'latin-ext': parse(raw['latin-ext']),
  };
  return ranges;
}

const inRanges = (code: number, list: [number, number][]) =>
  list.some(([start, end]) => code >= start && code <= end);

/** Splits text into runs that one font file can set. */
export function fontRuns(text: string): { face: Face; text: string }[] {
  const table = faceRanges();
  const runs: { face: Face; text: string }[] = [];
  for (const character of text) {
    const code = character.codePointAt(0)!;
    // Joiners and combining marks stay with the character they follow.
    const attached =
      code === 0x200c || code === 0x200d || (code >= 0x0300 && code <= 0x036f);
    const face: Face | null = attached
      ? null
      : inRanges(code, table.myanmar)
        ? 'myanmar'
        : inRanges(code, table.latin)
          ? 'latin'
          : inRanges(code, table['latin-ext'])
            ? 'latin-ext'
            : 'latin';
    const last = runs.at(-1);
    if (last && (face === null || face === last.face)) last.text += character;
    else runs.push({ face: face ?? 'latin', text: character });
  }
  return runs;
}

const day = (date: Date) => date.toISOString().slice(0, 10);
const methodLabel: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  cash: 'Cash',
  wallet: 'Mobile wallet',
  provider: 'Online payment',
};

const MARGIN = 50;
const MUTED = '#5f6368';
const INK = '#111827';
const PAID = '#047857';

/** Renders the invoice as an A4 PDF. */
export function renderInvoicePdf(
  invoice: InvoicePdfData,
  context: InvoicePdfContext = {},
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    info: {
      Title: `Invoice ${invoice.number}`,
      Author: context.issuerName || 'MyanLex',
      Subject: `Invoice ${invoice.number}`,
      CreationDate: invoice.issuedAt,
    },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  for (const face of ['myanmar', 'latin', 'latin-ext'] as const)
    for (const weight of [400, 700] as const)
      doc.registerFont(`${face}-${weight}`, fontPath(face, weight));

  const width = doc.page.width - MARGIN * 2;
  const amount = (minor: bigint) => money(minor, invoice.currency);

  /** Writes text in as many font runs as it needs. */
  const write = (
    text: string,
    options: {
      size?: number;
      weight?: Weight;
      color?: string;
      x?: number;
      y?: number;
      width?: number;
      align?: 'left' | 'right';
    } = {},
  ) => {
    doc.fontSize(options.size ?? 10).fillColor(options.color ?? INK);
    // Each line is its own paragraph: a line break inside a run of continued
    // text would be lost when it falls between two font runs.
    const lines = (text || ' ').split(/\r?\n/);
    lines.forEach((line, lineIndex) => {
      const runs = fontRuns(line || ' ');
      runs.forEach((run, index) => {
        doc.font(`${run.face}-${options.weight ?? 400}`);
        const layout = {
          continued: index < runs.length - 1,
          ...(options.width !== undefined ? { width: options.width } : {}),
          ...(options.align ? { align: options.align } : {}),
          lineGap: 2,
        };
        if (index === 0 && options.x !== undefined)
          doc.text(
            run.text,
            options.x,
            lineIndex === 0 ? (options.y ?? doc.y) : doc.y,
            layout,
          );
        else doc.text(run.text, layout);
      });
    });
  };

  // Header: issuer on the left, invoice number and status on the right.
  const top = doc.y;
  write(context.issuerName || 'MyanLex', { size: 16, weight: 700 });
  write('Myanmar language infrastructure', { size: 9, color: MUTED });
  if (context.issuerAddress)
    write(context.issuerAddress, { size: 9, color: MUTED, width: width / 2 });
  const leftBottom = doc.y;

  const rightX = MARGIN + width / 2;
  write('INVOICE', {
    size: 9,
    color: MUTED,
    x: rightX,
    y: top,
    width: width / 2,
    align: 'right',
  });
  write(invoice.number, {
    size: 16,
    weight: 700,
    x: rightX,
    width: width / 2,
    align: 'right',
  });
  if (invoice.status !== 'open')
    write(invoice.status === 'paid' ? 'PAID' : 'VOID', {
      size: 12,
      weight: 700,
      color: invoice.status === 'paid' ? PAID : MUTED,
      x: rightX,
      width: width / 2,
      align: 'right',
    });
  const facts: [string, string][] = [
    ['Issued', day(invoice.issuedAt)],
    ['Due', day(invoice.dueAt)],
    [
      'Period',
      `${day(invoice.periodStart)} – ${day(new Date(invoice.periodEnd.getTime() - 1))}`,
    ],
    ...(invoice.paidAt
      ? ([['Paid', day(invoice.paidAt)]] as [string, string][])
      : []),
  ];
  for (const [label, value] of facts)
    write(`${label}: ${value}`, {
      size: 9,
      x: rightX,
      width: width / 2,
      align: 'right',
    });
  doc.y = Math.max(leftBottom, doc.y) + 24;

  // Bill to (as issued).
  write('BILL TO', { size: 8, color: MUTED, x: MARGIN, width });
  write(invoice.billTo.name, { weight: 700, x: MARGIN, width: width / 2 });
  if (invoice.billTo.address)
    write(invoice.billTo.address, {
      color: MUTED,
      x: MARGIN,
      width: width / 2,
    });
  if (invoice.billTo.taxId)
    write(`Tax ID: ${invoice.billTo.taxId}`, { color: MUTED, x: MARGIN });
  if (invoice.billTo.note)
    write(`Reference: ${invoice.billTo.note}`, {
      color: MUTED,
      x: MARGIN,
      width: width / 2,
    });
  doc.moveDown(1.5);

  // Lines.
  const amountWidth = 120;
  const descriptionWidth = width - amountWidth - 16;
  const rule = () => {
    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(MARGIN + width, doc.y)
      .lineWidth(0.5)
      .strokeColor('#d1d5db')
      .stroke();
    doc.y += 6;
  };
  const row = (
    left: string,
    right: string,
    options: { weight?: Weight; color?: string; size?: number } = {},
  ) => {
    const y = doc.y;
    write(left, { ...options, x: MARGIN, y, width: descriptionWidth });
    const leftBottom = doc.y;
    write(right, {
      ...options,
      x: MARGIN + width - amountWidth,
      y,
      width: amountWidth,
      align: 'right',
    });
    doc.y = Math.max(leftBottom, doc.y) + 4;
  };
  row('Description', 'Amount', { size: 9, color: MUTED });
  rule();
  for (const line of invoice.lines) {
    row(line.description, amount(line.amountMinor));
    rule();
  }
  row(`Total (${invoice.currency})`, amount(invoice.totalMinor), {
    weight: 700,
    size: 12,
  });
  doc.moveDown(1);

  if (invoice.payments.length > 0) {
    write('Payments', { weight: 700, x: MARGIN, width });
    for (const payment of invoice.payments)
      write(
        `${amount(payment.amountMinor)} · ${methodLabel[payment.method] ?? payment.method} · ${day(payment.receivedAt)}`,
        { x: MARGIN, width },
      );
    doc.moveDown(1);
  }

  if (invoice.status === 'void')
    write(
      `Voided ${invoice.voidedAt ? day(invoice.voidedAt) : ''}: ${invoice.voidReason ?? ''}`,
      { color: MUTED, x: MARGIN, width },
    );

  if (invoice.status === 'open') {
    write('How to pay', { weight: 700, x: MARGIN, width });
    write(
      context.paymentInstructions ||
        'Contact the MyanLex team for payment details.',
      { x: MARGIN, width },
    );
    write(`Include ${invoice.number} with your payment.`, {
      color: MUTED,
      x: MARGIN,
      width,
    });
  }

  doc.end();
  return done;
}
