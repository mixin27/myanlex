import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  isKnownWord,
  knownWords,
  MYWORD_V1_STATS,
  segmentBurmeseWords,
} from '../src/words.js';

interface WordLookupCase {
  readonly id: string;
  readonly input: string;
  readonly basis: string;
  readonly expected: { readonly known: boolean };
}

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as {
    profile: string;
    cases: readonly { input: string }[];
  };

const corpus = read(
  '../../../corpus/word-lookup/burmese-known-words-myword-v1.json',
) as { profile: string; cases: readonly WordLookupCase[] };

describe('isKnownWord', () => {
  it.each(corpus.cases)('$id', ({ input, expected }) => {
    expect(isKnownWord(input)).toBe(expected.known);
  });
});

describe('knownWords', () => {
  const words = knownWords();

  it('lists every kept word once, in NFC form', () => {
    expect(words).toHaveLength(MYWORD_V1_STATS.unigramsKept);
    expect(new Set(words).size).toBe(words.length);
    expect(
      words.filter((word) => word === '' || word.normalize('NFC') !== word),
    ).toEqual([]);
  });

  it('agrees with isKnownWord', () => {
    expect(words.filter((word) => !isKnownWord(word))).toEqual([]);
    for (const { input, expected } of corpus.cases)
      expect(words.includes(input.normalize('NFC'))).toBe(expected.known);
  });

  it('returns the same frozen array each call', () => {
    expect(knownWords()).toBe(words);
    expect(Object.isFrozen(words)).toBe(true);
  });

  it('agrees with the kinds word segmentation gives', () => {
    const segmentation = read(
      '../../../corpus/word-segmentation/burmese-words-myword-v1.json',
    );
    for (const { input } of segmentation.cases)
      for (const { kind, text } of segmentBurmeseWords(input).words)
        if (kind === 'word' || kind === 'unknown_word')
          expect(isKnownWord(text)).toBe(kind === 'word');
  });
});
