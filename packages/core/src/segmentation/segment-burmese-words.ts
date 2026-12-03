import type {
  TextToken,
  WordSegment,
  WordSegmentationResult,
} from '@myanlex/types';

import { tokenizeText } from '../tokenization/tokenize-text.js';
import {
  MYWORD_V1_BIGRAMS,
  MYWORD_V1_COUNTS,
  MYWORD_V1_MAX_SYLLABLES,
  MYWORD_V1_TOTAL,
  MYWORD_V1_WORDS,
} from './myword-v1-data.js';

export const WORD_SEGMENTATION_PROFILE = 'burmese-words-myword-v1' as const;

/**
 * The myWord lexicon, decoded on first use: word -> count, and
 * "previous\0word" -> count for the bigrams kept (see build-word-data.ts).
 */
interface Lexicon {
  readonly words: ReadonlyMap<string, number>;
  readonly bigrams: ReadonlyMap<string, number>;
}

let lexicon: Lexicon | undefined;

function loadLexicon(): Lexicon {
  if (lexicon) return lexicon;
  const list = MYWORD_V1_WORDS.split('\n');
  const counts = MYWORD_V1_COUNTS.split(',');
  const words = new Map<string, number>();
  for (const [index, word] of list.entries())
    words.set(word, parseInt(counts[index]!, 36));
  const bigrams = new Map<string, number>();
  let first = 0;
  for (const entry of MYWORD_V1_BIGRAMS.split(',')) {
    const [delta, second, count] = entry.split(' ');
    first += parseInt(delta!, 36);
    bigrams.set(
      `${list[first]!}\u0000${list[parseInt(second!, 36)]!}`,
      parseInt(count!, 36),
    );
  }
  lexicon = { words, bigrams };
  return lexicon;
}

const LOG_TOTAL = Math.log(MYWORD_V1_TOTAL);

/** myWord's score for a string it has never seen: log(10 / (N · 10^length)). */
const unknownScore = (word: string) =>
  Math.log(10) - LOG_TOTAL - [...word].length * Math.log(10);

/**
 * The score of `word` after `previous` (docs/linguistic/word-segmentation.md):
 * the bigram's conditional probability when the pair is known, otherwise the
 * word's unigram probability (myWord's back-off). Null for an unknown word of
 * more than one syllable, which is never a candidate.
 */
function score(
  { words, bigrams }: Lexicon,
  previous: string | null,
  word: string,
  syllables: number,
): number | null {
  const count = words.get(word);
  if (count === undefined) return syllables === 1 ? unknownScore(word) : null;
  if (previous !== null) {
    const pair = bigrams.get(`${previous}\u0000${word}`);
    if (pair !== undefined) return Math.log(pair / words.get(previous)!);
  }
  return Math.log(count) - LOG_TOTAL;
}

interface State {
  /** Total score of the best path ending with this word. */
  readonly score: number;
  readonly words: number;
  /** The word ending here: syllables [start, end). */
  readonly start: number;
  /** The state before it, keyed by its start; -1 at the run's start. */
  readonly previousStart: number;
}

/**
 * Splits one run of Burmese syllables (their NFC lookup keys) into words with
 * Viterbi over (end, start of the last word). Returns each word's
 * [start, end) in syllables.
 */
function splitRun(keys: readonly string[]): [number, number][] {
  const dictionary = loadLexicon();
  // Each candidate word's text, built once.
  const cache = new Map<number, string>();
  const joined = (start: number, end: number) => {
    const slot = start * (MYWORD_V1_MAX_SYLLABLES + 1) + (end - start);
    let word = cache.get(slot);
    if (word === undefined) {
      word = keys.slice(start, end).join('');
      cache.set(slot, word);
    }
    return word;
  };
  // best[end] maps the last word's start to the best state ending at `end`.
  const best: Map<number, State>[] = Array.from(
    { length: keys.length + 1 },
    () => new Map(),
  );
  // Higher score; then fewer words; then the last word starting earliest;
  // then the word before it starting earliest. Deterministic for equal floats.
  const better = (candidate: State, current: State | undefined) =>
    current === undefined ||
    candidate.score > current.score ||
    (candidate.score === current.score &&
      (candidate.words < current.words ||
        (candidate.words === current.words &&
          (candidate.start < current.start ||
            (candidate.start === current.start &&
              candidate.previousStart < current.previousStart)))));

  for (let end = 1; end <= keys.length; end += 1) {
    const earliest = Math.max(0, end - MYWORD_V1_MAX_SYLLABLES);
    for (let start = end - 1; start >= earliest; start -= 1) {
      const word = joined(start, end);
      const syllables = end - start;
      const predecessors: [number, State | null][] =
        start === 0 ? [[-1, null]] : [...best[start]!.entries()];
      for (const [previousStart, previousState] of predecessors) {
        if (start > 0 && previousState === null) continue;
        const previousWord =
          previousState === null ? null : joined(previousStart, start);
        const wordScore = score(dictionary, previousWord, word, syllables);
        if (wordScore === null) continue;
        const candidate: State = {
          score: (previousState?.score ?? 0) + wordScore,
          words: (previousState?.words ?? 0) + 1,
          start,
          previousStart,
        };
        if (better(candidate, best[end]!.get(start)))
          best[end]!.set(start, candidate);
      }
    }
  }

  // The best final state, then back through the chosen starts.
  let last: State | undefined;
  for (const state of best[keys.length]!.values())
    if (better(state, last)) last = state;
  const words: [number, number][] = [];
  let end = keys.length;
  while (last) {
    words.push([last.start, end]);
    end = last.start;
    last =
      last.previousStart < 0 ? undefined : best[end]!.get(last.previousStart);
  }
  return words.reverse();
}

const passThrough = (
  token: TextToken,
  kind: WordSegment['kind'],
): WordSegment => ({
  kind,
  text: token.text,
  start: token.start,
  end: token.end,
  syllables: 0,
});

/**
 * Splits Burmese text into words (profile `burmese-words-myword-v1`). Every
 * non-Burmese token passes through unchanged; spans are code points.
 */
export function segmentBurmeseWords(text: string): WordSegmentationResult {
  const tokens = tokenizeText(text).tokens;
  const words: WordSegment[] = [];

  for (let index = 0; index < tokens.length;) {
    const token = tokens[index]!;
    if (token.kind !== 'burmese_syllable') {
      words.push(passThrough(token, token.kind));
      index += 1;
      continue;
    }
    // A maximal run of adjacent Burmese syllables.
    const run: TextToken[] = [];
    while (tokens[index]?.kind === 'burmese_syllable') {
      run.push(tokens[index]!);
      index += 1;
    }
    // Myanmar NFC only reorders marks, so lengths and boundaries hold.
    const keys = run.map((token) => token.text.normalize('NFC'));
    const dictionary = loadLexicon();
    for (const [start, end] of splitRun(keys)) {
      const first = run[start]!;
      const last = run[end - 1]!;
      const key = keys.slice(start, end).join('');
      words.push({
        kind: dictionary.words.has(key) ? 'word' : 'unknown_word',
        text: run
          .slice(start, end)
          .map((token) => token.text)
          .join(''),
        start: first.start,
        end: last.end,
        syllables: end - start,
      });
    }
  }

  return { input: text, profile: WORD_SEGMENTATION_PROFILE, words };
}
