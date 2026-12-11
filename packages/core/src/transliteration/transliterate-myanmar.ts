import type {
  MyanmarTransliterationOptions,
  MyanmarTransliterationProfile,
  MyanmarTransliterationResult,
  MyanmarTransliterationScheme,
  MyanmarTransliterationSegment,
} from '@myanlex/types';

import type { BurmeseSyllableSegment } from '@myanlex/types';

import { classifyCodePoint } from '../classification/classify-code-point.js';
import { segmentScannedSyllables } from '../syllabification/segment-burmese-syllables.js';
import {
  scanCodePoints,
  type ScannedCodePoint,
} from '../unicode/code-points.js';
import { validateSyllable } from '../validation/validate-burmese-orthography.js';
import { transliterateAlaLcCodePoints } from './ala-lc-2011.js';
import {
  closesPrevious,
  romanizeBgnPcgn,
  type BgnContext,
} from './bgn-pcgn-1970.js';
import { analyzeSyllable, type SyllableUnit } from './syllable-structure.js';

/** The ala-lc-2011 profile (kept for compatibility). */
export const MYANMAR_TRANSLITERATION_PROFILE =
  'ala-lc-2011-mapping-v1' as const;

/** Each scheme's versioned profile. */
export const MYANMAR_TRANSLITERATION_PROFILES: Readonly<
  Record<MyanmarTransliterationScheme, MyanmarTransliterationProfile>
> = {
  'ala-lc-2011': MYANMAR_TRANSLITERATION_PROFILE,
  'bgn-pcgn-1970': 'bgn-pcgn-1970-mapping-v2',
};

/**
 * Whether the segment, validated on its own, has no orthography diagnostics.
 * A syllable segments the same way alone as in its text, so its diagnostics
 * come from the text's single scan; unsupported Myanmar is never valid and
 * other segments (punctuation) have none.
 */
function structurallyValid(
  segment: BurmeseSyllableSegment,
  codePoints: readonly ScannedCodePoint[],
): boolean {
  if (segment.text === 'ဿ') return true;
  if (segment.kind === 'burmese_syllable')
    return validateSyllable(segment, codePoints).length === 0;
  return segment.kind !== 'unsupported_myanmar';
}

function transliterateSegment(
  segment: BurmeseSyllableSegment,
  codePoints: readonly ScannedCodePoint[],
): Pick<MyanmarTransliterationSegment, 'kind' | 'output'> {
  const output = structurallyValid(segment, codePoints)
    ? transliterateAlaLcCodePoints(
        codePoints
          .slice(segment.start, segment.end)
          .map(({ codePoint }) => codePoint),
      )
    : undefined;

  return output === undefined
    ? { kind: 'unsupported', output: segment.text }
    : { kind: 'transliterated', output };
}

/** Whether a segment is romanized at all (otherwise it is preserved). */
function isRomanized(segment: BurmeseSyllableSegment): boolean {
  const firstCodePoint = segment.text.codePointAt(0);
  return (
    segment.kind === 'burmese_syllable' ||
    segment.text === 'ဿ' ||
    (firstCodePoint !== undefined &&
      classifyCodePoint(firstCodePoint) === 'myanmar_punctuation')
  );
}

function alaLcSegments(
  syllables: readonly BurmeseSyllableSegment[],
  codePoints: readonly ScannedCodePoint[],
): MyanmarTransliterationSegment[] {
  return syllables.map((segment) => {
    const converted = isRomanized(segment)
      ? transliterateSegment(segment, codePoints)
      : segment.kind === 'unsupported_myanmar'
        ? { kind: 'unsupported' as const, output: segment.text }
        : { kind: 'preserved' as const, output: segment.text };
    return {
      ...converted,
      input: segment.text,
      start: segment.start,
      end: segment.end,
    };
  });
}

/**
 * BGN/PCGN (docs/linguistic/transliteration-bgn-pcgn.md). A run of Burmese
 * syllables is one word; a segment that starts with a final (`င်း` after
 * `သင်္ချို`) joins the one before it, as BGN/PCGN finals change the vowel.
 */
function bgnPcgnSegments(
  syllables: readonly BurmeseSyllableSegment[],
  codePoints: readonly ScannedCodePoint[],
): MyanmarTransliterationSegment[] {
  interface Group {
    start: number;
    end: number;
    units: SyllableUnit[] | undefined;
  }
  const groups: (Group | BurmeseSyllableSegment)[] = [];
  for (const segment of syllables) {
    if (!isRomanized(segment)) {
      groups.push(segment);
      continue;
    }
    const units = structurallyValid(segment, codePoints)
      ? analyzeSyllable(
          codePoints
            .slice(segment.start, segment.end)
            .map(({ codePoint }) => codePoint),
          { toneOnIndependentVowels: true },
        )
      : undefined;
    const previous = groups.at(-1);
    if (
      units !== undefined &&
      closesPrevious(units[0]) &&
      previous !== undefined &&
      'units' in previous &&
      previous.units !== undefined &&
      previous.end === segment.start
    ) {
      previous.units.push(...units);
      previous.end = segment.end;
      continue;
    }
    groups.push({ start: segment.start, end: segment.end, units });
  }

  const slice = (start: number, end: number) =>
    codePoints
      .slice(start, end)
      .map(({ codePoint }) => String.fromCodePoint(codePoint))
      .join('');
  let context: BgnContext | null = null;
  return groups.map((group) => {
    if (!('units' in group)) {
      context = null;
      return {
        kind:
          group.kind === 'unsupported_myanmar' ? 'unsupported' : 'preserved',
        input: group.text,
        output: group.text,
        start: group.start,
        end: group.end,
      };
    }
    const input = slice(group.start, group.end);
    const romanized =
      group.units === undefined
        ? undefined
        : romanizeBgnPcgn(group.units, context);
    context = romanized?.context ?? null;
    return {
      kind: romanized === undefined ? 'unsupported' : 'transliterated',
      input,
      output: romanized?.text ?? input,
      start: group.start,
      end: group.end,
    };
  });
}

/**
 * Applies an explicit transliteration scheme: `ala-lc-2011` or
 * `bgn-pcgn-1970`. Non-Myanmar and unsupported input is preserved, and
 * `complete` reports whether every Myanmar segment was transliterated.
 */
export function transliterateMyanmar(
  input: string,
  options: MyanmarTransliterationOptions,
): MyanmarTransliterationResult {
  if (!Object.hasOwn(MYANMAR_TRANSLITERATION_PROFILES, options.scheme))
    throw new RangeError(
      `Unknown transliteration scheme: ${String(options.scheme)}.`,
    );
  const profile = MYANMAR_TRANSLITERATION_PROFILES[options.scheme];
  const codePoints = scanCodePoints(input);
  const syllables = segmentScannedSyllables(codePoints);
  const segments =
    options.scheme === 'bgn-pcgn-1970'
      ? bgnPcgnSegments(syllables, codePoints)
      : alaLcSegments(syllables, codePoints);

  return {
    input,
    output: segments.map(({ output }) => output).join(''),
    scheme: options.scheme,
    profile,
    complete: segments.every(({ kind }) => kind !== 'unsupported'),
    segments,
  };
}
