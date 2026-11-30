/**
 * Receipt files attached to payment reports (ADR 0026, "Payment reports").
 * The declared type must match the file's own signature, so a renamed file
 * can't be stored (or later served) as something else.
 */
export const RECEIPT_TYPES = [
  'image/jpeg',
  'image/png',
  'application/pdf',
] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];

/** 2 MiB, decoded. */
export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;

const signatures: readonly [ReceiptType, readonly number[]][] = [
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['application/pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
];

/** The receipt type a file's leading bytes identify, or null. */
export function sniffReceipt(data: Uint8Array): ReceiptType | null {
  for (const [type, bytes] of signatures)
    if (
      data.length >= bytes.length &&
      bytes.every((byte, index) => data[index] === byte)
    )
      return type;
  return null;
}

export const receiptExtension: Record<ReceiptType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};
