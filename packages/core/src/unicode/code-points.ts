import type { TextSpan } from '@myanlex/types';

export interface ScannedCodePoint extends TextSpan {
  readonly value: string;
  readonly codePoint: number;
}

/** Converts text into Unicode code points without splitting surrogate pairs. */
export function toCodePoints(text: string): readonly string[] {
  return Array.from(text);
}

/** Returns the number of Unicode code points in text. */
export function codePointLength(text: string): number {
  return toCodePoints(text).length;
}

/** Returns a slice using zero-based, half-open Unicode code-point offsets. */
export function sliceByCodePoints(
  text: string,
  start: number,
  end?: number,
): string {
  return toCodePoints(text).slice(start, end).join('');
}

/** Scans text into individual Unicode code points and their public offsets. */
export function scanCodePoints(text: string): readonly ScannedCodePoint[] {
  // One pass: string iteration yields whole code points (never an empty one).
  const scanned: ScannedCodePoint[] = [];
  let start = 0;
  for (const value of text) {
    scanned.push({
      value,
      codePoint: value.codePointAt(0)!,
      start,
      end: start + 1,
    });
    start += 1;
  }
  return scanned;
}

/**
 * Layout and line-break controls without letters of their own: soft hyphen,
 * zero width space, non-joiner and joiner, word joiner, and zero width no-break
 * space.
 */
const LAYOUT_CONTROLS: ReadonlySet<number> = new Set([
  0x00ad, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff,
]);

export function isLayoutControl(codePoint: number): boolean {
  return LAYOUT_CONTROLS.has(codePoint);
}

/** A combining diacritical mark (U+0300..U+036F). */
export function isCombiningDiacritic(codePoint: number): boolean {
  return codePoint >= 0x0300 && codePoint <= 0x036f;
}

const isAsciiLetter = (codePoint: number): boolean =>
  (codePoint >= 0x41 && codePoint <= 0x5a) ||
  (codePoint >= 0x61 && codePoint <= 0x7a);

export function isAsciiSmallLetter(codePoint: number): boolean {
  return codePoint >= 0x61 && codePoint <= 0x7a;
}

/**
 * The small ASCII letter a Latin letter simplifies to: an ASCII letter
 * itself, or a character whose canonical decomposition is an ASCII letter
 * followed only by combining diacritics (`É` → `e`). `undefined` for every
 * other character.
 */
export function simplifiedLatinLetter(codePoint: number): number | undefined {
  const [base, ...marks] = Array.from(
    String.fromCodePoint(codePoint).normalize('NFD'),
    (value) => value.codePointAt(0)!,
  );
  if (base === undefined || !isAsciiLetter(base)) return undefined;
  if (!marks.every(isCombiningDiacritic)) return undefined;
  return base | 0x20;
}
