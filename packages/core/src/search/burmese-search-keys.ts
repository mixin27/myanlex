import type {
  SearchKeyOptions,
  SearchKeyResult,
  SearchKeyTerm,
  SearchKeyTermKind,
  WordSegmentationResult,
} from '@myanlex/types';

import {
  isBurmeseConsonant,
  isBurmeseDependentSign,
  MYANMAR_ASAT,
  MYANMAR_DIGIT_ZERO,
  MYANMAR_WA,
  toAsciiDigits,
} from '../burmese/code-points.js';
import { convertMyanmarEncoding } from '../conversion/convert-myanmar-encoding.js';
import { segmentScannedSyllables } from '../syllabification/segment-burmese-syllables.js';
import { tokenizeText } from '../tokenization/tokenize-text.js';
import { transliterateMyanmar } from '../transliteration/transliterate-myanmar.js';
import {
  isAsciiSmallLetter,
  isCombiningDiacritic,
  isLayoutControl,
  scanCodePoints,
  simplifiedLatinLetter,
} from '../unicode/code-points.js';
import {
  storageOrderRank,
  validateSyllable,
} from '../validation/validate-burmese-orthography.js';

/**
 * Search keys for Burmese text: terms with folded keys for indexing and
 * matching (docs/linguistic/search-keys.md). A key is never a correction.
 */
export const BURMESE_SEARCH_KEYS_PROFILE = 'burmese-search-keys-v1' as const;

export interface CreateSearchKeyOptions extends SearchKeyOptions {
  /**
   * The word segmenter for `unit: "word"` (`segmentBurmeseWords` from
   * `@myanlex/core/words`), injected so the main entry never loads word data.
   */
  readonly segmentWords?: (text: string) => WordSegmentationResult;
}

/**
 * A code point of the folded working text and the code points of `text` it
 * stands for. `end` reaches past diacritics folded into it.
 */
interface Folded {
  codePoint: number;
  readonly start: number;
  end: number;
}

const BURMESE_KINDS: ReadonlySet<SearchKeyTermKind> = new Set([
  'burmese_syllable',
  'word',
  'unknown_word',
]);

/** Step 1: skip layout controls and simplify Latin letters. */
function simplify(text: string): Folded[] {
  const folded: Folded[] = [];
  let index = 0;
  for (const value of text) {
    const codePoint = value.codePointAt(0)!;
    const previous = folded.at(-1);
    if (isLayoutControl(codePoint)) {
      // Skipped: the text around it joins.
    } else if (
      isCombiningDiacritic(codePoint) &&
      previous !== undefined &&
      previous.end === index &&
      isAsciiSmallLetter(previous.codePoint)
    ) {
      previous.end = index + 1;
    } else {
      folded.push({
        codePoint: simplifiedLatinLetter(codePoint) ?? codePoint,
        start: index,
        end: index + 1,
      });
    }
    index += 1;
  }
  return folded;
}

/**
 * Step 2: digit zero is wa before a dependent sign, or before a final
 * consonant (consonant and asat), which needs a base.
 */
function readZeroAsWa(folded: Folded[]): void {
  for (const [index, item] of folded.entries()) {
    if (item.codePoint !== MYANMAR_DIGIT_ZERO) continue;
    const next = folded[index + 1]?.codePoint;
    if (
      isBurmeseDependentSign(next) ||
      (isBurmeseConsonant(next) &&
        folded[index + 2]?.codePoint === MYANMAR_ASAT)
    )
      item.codePoint = MYANMAR_WA;
  }
}

const toText = (codePoints: readonly number[]): string =>
  String.fromCodePoint(...codePoints);

/** Sorts each run of adjacent ranked marks into storage order (stable). */
function sortMarkRuns(codePoints: readonly number[]): number[] {
  const sorted: number[] = [];
  let run: number[] = [];
  const flush = (): void => {
    run.sort(
      (left, right) => storageOrderRank(left)! - storageOrderRank(right)!,
    );
    sorted.push(...run);
    run = [];
  };
  for (const codePoint of codePoints) {
    if (storageOrderRank(codePoint) === undefined) {
      flush();
      sorted.push(codePoint);
    } else run.push(codePoint);
  }
  flush();
  return sorted;
}

/**
 * Step 4: a syllable whose only problem is mark order is sorted into storage
 * order, when the validator accepts the sorted syllable.
 */
function sortMarks(folded: Folded[]): void {
  const scanned = scanCodePoints(toText(folded.map((item) => item.codePoint)));
  for (const segment of segmentScannedSyllables(scanned)) {
    if (segment.kind !== 'burmese_syllable') continue;
    const diagnostics = validateSyllable(segment, scanned);
    if (
      diagnostics.length === 0 ||
      diagnostics.some(({ code }) => code !== 'component_order')
    )
      continue;
    const sorted = sortMarkRuns(
      scanned
        .slice(segment.start, segment.end)
        .map(({ codePoint }) => codePoint),
    );
    const sortedText = toText(sorted);
    const check = scanCodePoints(sortedText);
    const accepted =
      validateSyllable(
        { ...segment, start: 0, end: check.length, text: sortedText },
        check,
      ).length === 0;
    if (!accepted) continue;
    // Spans stay with their positions: a syllable's term covers all of them.
    for (const [offset, codePoint] of sorted.entries())
      folded[segment.start + offset]!.codePoint = codePoint;
  }
}

interface Piece {
  readonly kind: SearchKeyTermKind | 'whitespace' | 'punctuation';
  readonly start: number;
  readonly end: number;
}

function termKey(kind: SearchKeyTermKind, folded: string): string {
  if (kind === 'number') return toAsciiDigits(folded.normalize('NFC'));
  return folded.normalize('NFC');
}

/** BGN/PCGN 1970, folded to ASCII letters and digits; `null` if incomplete. */
function romanizedKey(kind: SearchKeyTermKind, key: string): string | null {
  if (kind === 'number' || kind === 'latin_word') return key;
  if (!BURMESE_KINDS.has(kind)) return null;
  const romanized = transliterateMyanmar(key, { scheme: 'bgn-pcgn-1970' });
  if (!romanized.complete) return null;
  const folded = romanized.output
    .normalize('NFD')
    .replaceAll(/[^A-Za-z0-9]/gu, '')
    .toLowerCase();
  return folded === '' ? null : folded;
}

/** Derives the search key and terms of `input`. */
export function createSearchKey(
  input: string,
  {
    from = 'unicode',
    unit = 'syllable',
    romanize = false,
    segmentWords,
  }: CreateSearchKeyOptions = {},
): SearchKeyResult {
  if (from !== 'unicode' && from !== 'zawgyi')
    throw new RangeError(`Unknown encoding: ${String(from)}.`);
  if (unit !== 'syllable' && unit !== 'word')
    throw new RangeError(`Unknown search key unit: ${String(unit)}.`);
  if (unit === 'word' && segmentWords === undefined)
    throw new Error(
      'Word segmentation is not configured: pass segmentWords from @myanlex/core/words.',
    );
  const text =
    from === 'zawgyi'
      ? convertMyanmarEncoding(input, { from: 'zawgyi', to: 'unicode' }).output
      : input;

  const folded = simplify(text);
  readZeroAsWa(folded);
  sortMarks(folded);
  const working = toText(folded.map(({ codePoint }) => codePoint));

  const pieces: readonly Piece[] =
    unit === 'word'
      ? segmentWords!(working).words
      : tokenizeText(working).tokens;
  const original = Array.from(text);
  const terms: SearchKeyTerm[] = [];
  for (const piece of pieces) {
    if (piece.kind === 'whitespace' || piece.kind === 'punctuation') continue;
    const kind = piece.kind;
    const start = folded[piece.start]!.start;
    const end = folded[piece.end - 1]!.end;
    const key = termKey(
      kind,
      toText(
        folded.slice(piece.start, piece.end).map(({ codePoint }) => codePoint),
      ),
    );
    terms.push({
      text: original.slice(start, end).join(''),
      start,
      end,
      kind,
      key,
      romanized: romanize ? romanizedKey(kind, key) : null,
    });
  }
  return {
    input,
    profile: BURMESE_SEARCH_KEYS_PROFILE,
    text,
    from,
    unit,
    key: terms.map((term) => term.key).join(' '),
    romanized: romanize
      ? terms.map((term) => term.romanized ?? term.key).join(' ')
      : null,
    terms,
  };
}
