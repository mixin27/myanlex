/** Exact currency formatting from minor units (MMK 0 digits, USD 2). */
export function money(minor: bigint, currency: string) {
  const digits =
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const negative = minor < 0n;
  const text = (negative ? -minor : minor).toString().padStart(digits + 1, '0');
  const decimal = digits
    ? `${text.slice(0, -digits)}.${text.slice(-digits)}`
    : text;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
    .format(`${negative ? '-' : ''}${decimal}` as unknown as number)
    .replace(/\u00a0/g, ' ');
}
