import { MYANMAR_GREAT_SA } from '../burmese/code-points.js';
import {
  MEDIAL_HA,
  MEDIAL_RA,
  MEDIAL_WA,
  MEDIAL_YA,
  vowelSignature,
  type ConsonantUnit,
  type SyllableUnit,
} from './syllable-structure.js';

/**
 * BGN/PCGN 1970 romanization (docs/linguistic/transliteration-bgn-pcgn.md),
 * from the shared syllable analysis. Table and note numbers refer to the
 * UNGEGN report that reproduces the system.
 */

const NYA = 0x100a;
const NYA_VARIANT = 0x1009;
const KHA = 0x1001;
const RA = 0x101b;
const WA = 0x101d;
const SA = 0x101e;
const A = 0x1021;

/** Table I: each consonant's letters, without the inherent vowel. */
const CONSONANTS = new Map<number, string>([
  [0x1000, 'k'],
  [0x1001, 'k'],
  [0x1002, 'g'],
  [0x1003, 'g'],
  [0x1004, 'ng'],
  [0x1005, 's'],
  [0x1006, 's'],
  [0x1007, 'z'],
  [0x1008, 'z'],
  [NYA_VARIANT, 'ny'],
  [NYA, 'ny'],
  [0x100b, 't'],
  [0x100c, 't'],
  [0x100d, 'd'],
  [0x100e, 'd'],
  [0x100f, 'n'],
  [0x1010, 't'],
  [0x1011, 't'],
  [0x1012, 'd'],
  [0x1013, 'd'],
  [0x1014, 'n'],
  [0x1015, 'p'],
  [0x1016, 'p'],
  [0x1017, 'b'],
  [0x1018, 'b'],
  [0x1019, 'm'],
  [0x101a, 'y'],
  [RA, 'y'],
  [0x101c, 'l'],
  [WA, 'w'],
  [0x101e, 'th'],
  [0x101f, 'h'],
  [0x1020, 'l'],
  [A, ''],
]);

/** Table II, with ၏ (II.5). */
const INDEPENDENT_VOWELS = new Map<number, string>([
  [0x1023, 'i'],
  [0x1024, 'i'],
  [0x1025, 'u'],
  [0x1026, 'u'],
  [0x1027, 'e'],
  [0x1029, 'aw'],
  [0x102a, 'aw'],
  [0x104f, 'e'],
]);

/** Digits and ၊ ။: a MyanLex extension, as in ala-lc-2011. */
const STANDALONE = new Map<number, string>([
  ...Array.from(
    { length: 10 },
    (_, digit) => [0x1040 + digit, String(digit)] as [number, string],
  ),
  [0x104a, ','],
  [0x104b, '.'],
]);

/** Table III: open syllables, by vowel-sign signature. */
const OPEN = new Map<string, string>([
  ['', 'a'],
  ['aa', 'a'],
  ['i', 'i'],
  ['ii', 'i'],
  ['u', 'u'],
  ['uu', 'u'],
  ['ai', 'è'],
  ['e', 'e'],
  ['aa+e', 'aw'],
  ['i+u', 'o'],
]);

type Final = 'k' | 'ng' | 's' | 't' | 'n' | 'p' | 'm' | 'y' | 'ny' | 'anusvara';

/** Final consonants table V lists; ည is ambiguous (V.9) and left out. */
const FINALS = new Map<number, Final>([
  [0x1000, 'k'],
  [0x1004, 'ng'],
  [0x1005, 's'],
  [0x1010, 't'],
  [0x1014, 'n'],
  [0x1015, 'p'],
  [0x1019, 'm'],
  [0x101a, 'y'],
  [NYA_VARIANT, 'ny'],
]);

/** Table V: closed syllables, by vowel-sign signature then final. */
const CLOSED = new Map<string, Partial<Record<Final, string>>>([
  [
    '',
    {
      k: 'et',
      ng: 'in',
      s: 'it',
      t: 'at',
      n: 'an',
      p: 'at',
      m: 'an',
      anusvara: 'an',
      y: 'è',
      ny: 'in',
    },
  ],
  ['i', { t: 'eik', n: 'ein', p: 'eik', m: 'ein', anusvara: 'ein' }],
  ['u', { t: 'ôk', n: 'ôn', p: 'ôk', m: 'ôn', anusvara: 'ôn' }],
  ['e', { t: 'it' }],
  ['aa+e', { k: 'auk', ng: 'aung' }],
  ['i+u', { k: 'aik', ng: 'aing' }],
]);

/** Table V with ွ or initial ဝ: the w belongs to these finals. */
const W_FINALS: Partial<Record<Final, string>> = {
  t: 'ut',
  p: 'ut',
  n: 'un',
  m: 'un',
  anusvara: 'un',
};

const NASAL_FINALS = new Set<Final>(['ng', 'n', 'm', 'ny', 'anusvara']);
const NASAL_LETTERS = new Set(['n', 'ng', 'ny', 'm']);

/** Note 1. */
const VOICED: Readonly<Record<string, string>> = {
  k: 'g',
  p: 'b',
  s: 'z',
  t: 'd',
};

/** What the previous spoken syllable in the word leaves for the next. */
export interface BgnContext {
  /** Note 1: it ends in a vowel or a nasal. */
  readonly voices: boolean;
  /** Its last letter, for note 6 hyphens. */
  readonly last: string;
}

/** One spoken syllable: its start, and what closes it. */
interface Spoken {
  readonly initial?: ConsonantUnit;
  /** ဿ at a word's start: the upper သ of its stack, before the lower one. */
  readonly upperSa?: boolean;
  readonly vowel?: string;
  closing?:
    | { readonly kind: 'final'; readonly codePoint: number }
    | { readonly kind: 'upper'; readonly codePoint: number }
    | { readonly kind: 'kinzi' };
}

/**
 * Whether a unit only closes the syllable before it: a consonant with asat
 * and no vowel sign (a final), or the upper consonant of a stack.
 */
export const closesPrevious = (unit: SyllableUnit | undefined): boolean =>
  (unit?.kind === 'consonant' && unit.vowelSuppressed) ||
  unit?.kind === 'kinzi';

function spokenSyllables(units: readonly SyllableUnit[]): Spoken[] | undefined {
  const spoken: Spoken[] = [];
  for (const unit of units) {
    const previous = spoken.at(-1);
    if (closesPrevious(unit)) {
      if (previous === undefined || previous.closing !== undefined)
        return undefined;
      if (unit.kind === 'kinzi') {
        previous.closing = { kind: 'kinzi' };
        continue;
      }
      const consonant = unit as ConsonantUnit;
      if (consonant.medials.length > 0 || consonant.hasAnusvara)
        return undefined;
      previous.closing = consonant.hasAsat
        ? { kind: 'final', codePoint: consonant.codePoint }
        : { kind: 'upper', codePoint: consonant.codePoint };
      continue;
    }
    switch (unit.kind) {
      case 'consonant':
        if (unit.codePoint === MYANMAR_GREAT_SA) {
          // ဿ is the stack သ္သ (note 9, read with ALA-LC): the upper သ
          // closes the syllable before it (note 5), the lower one starts this.
          const initial = { ...unit, codePoint: SA };
          if (previous === undefined) {
            spoken.push({ initial, upperSa: true });
            break;
          }
          if (previous.closing !== undefined) return undefined;
          previous.closing = { kind: 'upper', codePoint: SA };
          spoken.push({ initial });
          break;
        }
        spoken.push({ initial: unit });
        break;
      case 'independent_vowel':
        spoken.push({ vowel: INDEPENDENT_VOWELS.get(unit.codePoint)! });
        break;
      case 'standalone': {
        const vowel = INDEPENDENT_VOWELS.get(unit.codePoint);
        if (vowel === undefined) return undefined;
        spoken.push({ vowel });
        break;
      }
    }
  }
  return spoken;
}

/** The rime: vowel and final, with the w of ွ or initial ဝ where it goes. */
function rime(
  initial: ConsonantUnit,
  closing: Spoken['closing'],
  hasW: boolean,
  initialW: boolean,
): { text: string; voices: boolean } | undefined {
  const signature = vowelSignature(initial.vowelSigns);
  // ော် is the open aw; asat on any other vowel is not in the tables.
  if (initial.hasAsat && signature !== 'aa+e') return undefined;
  const w = hasW && !initialW ? 'w' : '';

  if (closing?.kind === 'upper') {
    if (initial.hasAnusvara) return undefined;
    const open = OPEN.get(signature);
    const letters = CONSONANTS.get(closing.codePoint);
    if (open === undefined || !letters) return undefined;
    return { text: w + open + letters, voices: NASAL_LETTERS.has(letters) };
  }

  let final: Final | undefined;
  if (closing?.kind === 'final') {
    if (initial.hasAnusvara || initial.hasAsat) return undefined;
    final = FINALS.get(closing.codePoint);
    if (final === undefined) return undefined;
  } else if (closing?.kind === 'kinzi') {
    if (initial.hasAnusvara || initial.hasAsat) return undefined;
    final = 'ng';
  } else if (initial.hasAnusvara) {
    final = 'anusvara';
  }

  if (final === undefined) {
    const open = OPEN.get(signature);
    return open === undefined ? undefined : { text: w + open, voices: true };
  }
  if (hasW && signature === '' && W_FINALS[final] !== undefined)
    return { text: W_FINALS[final]!, voices: NASAL_FINALS.has(final) };
  const closed = CLOSED.get(signature)?.[final];
  return closed === undefined
    ? undefined
    : { text: w + closed, voices: NASAL_FINALS.has(final) || final === 'y' };
}

function render(
  syllable: Spoken,
  context: BgnContext | null,
): { text: string; context: BgnContext } | undefined {
  let text: string;
  let voices: boolean;

  if (syllable.vowel !== undefined) {
    // Note 4; an independent vowel takes only a stack's upper consonant.
    if (syllable.closing !== undefined && syllable.closing.kind !== 'upper')
      return undefined;
    const upper =
      syllable.closing === undefined
        ? ''
        : CONSONANTS.get(syllable.closing.codePoint);
    if (upper === undefined || (syllable.closing && upper === ''))
      return undefined;
    text = (context === null ? '' : '-') + syllable.vowel + upper;
    voices = syllable.closing === undefined || NASAL_LETTERS.has(upper);
    return { text, context: { voices, last: text.at(-1)! } };
  }

  const initial = syllable.initial!;
  if (syllable.upperSa && context !== null) return undefined;
  const medials = initial.medials;
  const hasYR = medials.includes(MEDIAL_YA) || medials.includes(MEDIAL_RA);
  const hasW = medials.includes(MEDIAL_WA);
  const hasH = medials.includes(MEDIAL_HA);
  const isA = initial.codePoint === A;
  if (isA && medials.length > 0) return undefined;

  // Table IV, with the exceptions ချ ခြ (ch) and ရှ (sh).
  const ch = initial.codePoint === KHA && hasYR;
  const sh = initial.codePoint === RA && hasH;
  const base = CONSONANTS.get(initial.codePoint)!;
  let onset = ch
    ? 'ch'
    : sh
      ? 'sh'
      : (hasH ? 'h' : '') + base + (hasYR ? 'y' : '');
  const initialW = initial.codePoint === WA && medials.length === 0;
  const tail = rime(initial, syllable.closing, hasW || initialW, initialW);
  if (tail === undefined) return undefined;

  // Note 1: voicing after a vowel or nasal in the same word.
  if (context?.voices && !hasH && !sh) {
    if (ch) onset = 'gy';
    else if (VOICED[base] !== undefined)
      onset = VOICED[base] + onset.slice(base.length);
  }

  text = (syllable.upperSa ? CONSONANTS.get(SA)! : '') + onset + tail.text;
  // Note 3: အ later in a word is a hyphen; note 6: n·g, n·y and t·h.
  if (context !== null) {
    if (isA) text = '-' + text;
    else if (
      (context.last === 'n' && /^[gy]/u.test(text)) ||
      (context.last === 't' && text.startsWith('h'))
    )
      text = '-' + text;
  }
  return { text, context: { voices: tail.voices, last: text.at(-1)! } };
}

/**
 * Romanizes one syllable group (the units of one or more orthographic
 * syllables) after `context`, the end of the word so far (`null` at a word's
 * start). `undefined` when the tables do not cover it.
 */
export function romanizeBgnPcgn(
  units: readonly SyllableUnit[],
  context: BgnContext | null,
): { text: string; context: BgnContext | null } | undefined {
  // Digits and ၊ ။ on their own end the word.
  if (units.length > 0 && units.every((unit) => unit.kind === 'standalone')) {
    const mapped = units.map((unit) =>
      STANDALONE.get((unit as { codePoint: number }).codePoint),
    );
    if (mapped.every((text): text is string => text !== undefined))
      return { text: mapped.join(''), context: null };
  }
  const spoken = spokenSyllables(units);
  if (spoken === undefined || spoken.length === 0) return undefined;
  let text = '';
  let current = context;
  for (const syllable of spoken) {
    const rendered = render(syllable, current);
    if (rendered === undefined) return undefined;
    text += rendered.text;
    current = rendered.context;
  }
  return { text, context: current };
}
