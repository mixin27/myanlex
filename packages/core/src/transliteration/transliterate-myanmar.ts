import type {
  MyanmarTransliterationOptions,
  MyanmarTransliterationResult,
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

export const MYANMAR_TRANSLITERATION_PROFILE =
  'ala-lc-2011-mapping-v1' as const;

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

/**
 * Applies the explicit ALA-LC 2011 character mapping profile. Non-Myanmar and
 * unsupported input is preserved, and `complete` reports whether every Myanmar
 * segment was transliterated.
 */
export function transliterateMyanmar(
  input: string,
  options: MyanmarTransliterationOptions,
): MyanmarTransliterationResult {
  const codePoints = scanCodePoints(input);
  const segments: MyanmarTransliterationSegment[] = segmentScannedSyllables(
    codePoints,
  ).map((segment) => {
    const firstCodePoint = segment.text.codePointAt(0);
    const isMyanmarPunctuation =
      firstCodePoint !== undefined &&
      classifyCodePoint(firstCodePoint) === 'myanmar_punctuation';
    const converted =
      segment.kind === 'burmese_syllable' ||
      segment.text === 'ဿ' ||
      isMyanmarPunctuation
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

  return {
    input,
    output: segments.map(({ output }) => output).join(''),
    scheme: options.scheme,
    profile: MYANMAR_TRANSLITERATION_PROFILE,
    complete: segments.every(({ kind }) => kind !== 'unsupported'),
    segments,
  };
}
