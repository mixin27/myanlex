import {
  MYANMAR_ASAT,
  MYANMAR_DOT_BELOW,
  MYANMAR_GREAT_SA,
  MYANMAR_NGA,
  MYANMAR_VIRAMA,
  MYANMAR_VISARGA,
} from '../burmese/code-points.js';

/**
 * The orthographic structure of one Burmese syllable, shared by every
 * romanization scheme (docs/linguistic/transliteration.md). Each scheme maps
 * this structure with its own tables; the structure itself makes no
 * romanization choice.
 */

/** A dependent vowel sign, by name. */
export type VowelSign = 'aa' | 'i' | 'ii' | 'u' | 'uu' | 'e' | 'ai';

export const MYANMAR_ANUSVARA = 0x1036;
export const MEDIAL_YA = 0x103b;
export const MEDIAL_RA = 0x103c;
export const MEDIAL_WA = 0x103d;
export const MEDIAL_HA = 0x103e;

/** A consonant with everything written on it. */
export interface ConsonantUnit {
  readonly kind: 'consonant';
  readonly codePoint: number;
  /** Medial code points, in logical order. */
  readonly medials: number[];
  readonly vowelSigns: VowelSign[];
  /** No vowel: set by virama, or by asat when there is no vowel sign. */
  vowelSuppressed: boolean;
  hasAnusvara: boolean;
  hasAsat: boolean;
  tone?: 'dot_below' | 'visarga';
}

export type SyllableUnit =
  | ConsonantUnit
  /** င်္: kinzi, a syllable-final nga written above the next consonant. */
  | { readonly kind: 'kinzi' }
  | {
      readonly kind: 'independent_vowel';
      readonly codePoint: number;
      /** Only with `toneOnIndependentVowels`: ဦး. */
      tone?: 'dot_below' | 'visarga';
    }
  /** Digits, ၊ ။ and the abbreviations ၌ ၍ ၎ ၏. */
  | { readonly kind: 'standalone'; readonly codePoint: number };

const isBaseConsonant = (codePoint: number) =>
  codePoint >= 0x1000 && codePoint <= 0x1021;

const INDEPENDENT_VOWELS = new Set([
  0x1023, 0x1024, 0x1025, 0x1026, 0x1027, 0x1029, 0x102a,
]);

const isStandalone = (codePoint: number) =>
  codePoint >= 0x1040 && codePoint <= 0x104f;

function vowelSign(codePoint: number): VowelSign | undefined {
  switch (codePoint) {
    case 0x102b:
    case 0x102c:
      return 'aa';
    case 0x102d:
      return 'i';
    case 0x102e:
      return 'ii';
    case 0x102f:
      return 'u';
    case 0x1030:
      return 'uu';
    case 0x1031:
      return 'e';
    case 0x1032:
      return 'ai';
    default:
      return undefined;
  }
}

const isMedial = (codePoint: number) =>
  codePoint >= MEDIAL_YA && codePoint <= MEDIAL_HA;

function isKinziAt(codePoints: readonly number[], index: number): boolean {
  return (
    codePoints[index] === MYANMAR_NGA &&
    codePoints[index + 1] === MYANMAR_ASAT &&
    codePoints[index + 2] === MYANMAR_VIRAMA &&
    isBaseConsonant(codePoints[index + 3] ?? -1)
  );
}

/**
 * The units of one syllable, in order, or `undefined` when the sequence is
 * not a structure this analysis accepts (a mark with no consonant to carry
 * it, a repeated mark, both medial ya and ra, a vowel sign after virama, and
 * so on).
 */
export function analyzeSyllable(
  codePoints: readonly number[],
  options: {
    /**
     * Accept a tone mark on an independent vowel (`ဦး`). Off by default:
     * ala-lc-2011 does not map it.
     */
    readonly toneOnIndependentVowels?: boolean;
  } = {},
): SyllableUnit[] | undefined {
  const units: SyllableUnit[] = [];

  for (let index = 0; index < codePoints.length; index += 1) {
    const codePoint = codePoints[index]!;

    if (isKinziAt(codePoints, index)) {
      units.push({ kind: 'kinzi' });
      index += 2;
      continue;
    }

    if (isBaseConsonant(codePoint) || codePoint === MYANMAR_GREAT_SA) {
      units.push({
        kind: 'consonant',
        codePoint,
        medials: [],
        vowelSigns: [],
        vowelSuppressed: false,
        hasAnusvara: false,
        hasAsat: false,
      });
      continue;
    }

    if (INDEPENDENT_VOWELS.has(codePoint)) {
      units.push({ kind: 'independent_vowel', codePoint });
      continue;
    }

    if (isStandalone(codePoint)) {
      units.push({ kind: 'standalone', codePoint });
      continue;
    }

    const current = units.at(-1);
    if (
      options.toneOnIndependentVowels &&
      current?.kind === 'independent_vowel' &&
      current.tone === undefined &&
      (codePoint === MYANMAR_DOT_BELOW || codePoint === MYANMAR_VISARGA)
    ) {
      current.tone = codePoint === MYANMAR_DOT_BELOW ? 'dot_below' : 'visarga';
      continue;
    }
    if (current?.kind !== 'consonant') return undefined;

    if (isMedial(codePoint)) {
      const yaOrRa = (medial: number) =>
        medial === MEDIAL_YA || medial === MEDIAL_RA;
      if (
        current.medials.includes(codePoint) ||
        (yaOrRa(codePoint) && current.medials.some(yaOrRa))
      )
        return undefined;
      current.medials.push(codePoint);
      continue;
    }

    const sign = vowelSign(codePoint);
    if (sign !== undefined) {
      if (current.vowelSuppressed || current.vowelSigns.includes(sign))
        return undefined;
      current.vowelSigns.push(sign);
      continue;
    }

    if (codePoint === MYANMAR_VIRAMA) {
      if (current.vowelSuppressed || current.vowelSigns.length > 0)
        return undefined;
      current.vowelSuppressed = true;
      continue;
    }

    if (codePoint === MYANMAR_ASAT) {
      if (current.vowelSuppressed || current.hasAsat) return undefined;
      if (current.vowelSigns.length === 0) current.vowelSuppressed = true;
      current.hasAsat = true;
      continue;
    }

    if (codePoint === MYANMAR_ANUSVARA) {
      if (current.hasAnusvara) return undefined;
      current.hasAnusvara = true;
      continue;
    }

    if (codePoint === MYANMAR_DOT_BELOW || codePoint === MYANMAR_VISARGA) {
      if (current.tone !== undefined) return undefined;
      current.tone = codePoint === MYANMAR_DOT_BELOW ? 'dot_below' : 'visarga';
      continue;
    }

    return undefined;
  }

  return units;
}

/** A vowel-sign combination, order-independent: "aa+e" for ော. */
export const vowelSignature = (signs: readonly VowelSign[]): string =>
  [...signs].sort().join('+');
