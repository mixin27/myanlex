import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { SearchKeyOptions, SearchKeyTerm } from '@myanlex/types';

import { BURMESE_SEARCH_KEYS_PROFILE, createSearchKey } from '../src/index.js';
import { segmentBurmeseWords } from '../src/words.js';

interface SearchKeyCase {
  readonly id: string;
  readonly input: string;
  readonly options?: SearchKeyOptions;
  readonly expected: {
    readonly key?: string;
    readonly romanized?: string | null;
    readonly text?: string;
    readonly terms?: readonly (Omit<SearchKeyTerm, 'romanized'> & {
      readonly romanized?: string | null;
    })[];
  };
}

const corpus = JSON.parse(
  readFileSync(
    new URL(
      '../../../corpus/search-keys/burmese-search-keys-v1.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as { readonly profile: string; readonly cases: readonly SearchKeyCase[] };

const keyOf = (text: string, options: SearchKeyOptions = {}) =>
  createSearchKey(text, { ...options, segmentWords: segmentBurmeseWords });

describe('burmese search keys', () => {
  it('uses the documented profile', () => {
    expect(corpus.profile).toBe(BURMESE_SEARCH_KEYS_PROFILE);
  });

  it.each(corpus.cases)('$id', (sample) => {
    const result = keyOf(sample.input, sample.options);
    const { terms, ...rest } = sample.expected;
    expect(result).toMatchObject(rest);
    if (terms)
      expect(result.terms).toEqual(
        terms.map((term) => ({ romanized: null, ...term })),
      );
  });
});

describe('search key invariants', () => {
  const inputs = [
    ...corpus.cases.map(({ input, options }) => ({ input, options })),
    { input: 'ရန်ကုန်မြို့ 2026 ABC😀', options: { unit: 'word' as const } },
  ];

  it.each(inputs)('holds for $input', ({ input, options }) => {
    const result = keyOf(input, options);
    expect(result.input).toBe(input);
    expect(result.profile).toBe(BURMESE_SEARCH_KEYS_PROFILE);
    expect(result.from).toBe(options?.from ?? 'unicode');
    expect(result.unit).toBe(options?.unit ?? 'syllable');
    if ((options?.from ?? 'unicode') === 'unicode')
      expect(result.text).toBe(input);
    const codePoints = Array.from(result.text);
    let previousEnd = 0;
    for (const term of result.terms) {
      expect(term.start).toBeGreaterThanOrEqual(previousEnd);
      expect(term.end).toBeGreaterThan(term.start);
      expect(codePoints.slice(term.start, term.end).join('')).toBe(term.text);
      expect(term.key).not.toBe('');
      if (!options?.romanize) expect(term.romanized).toBeNull();
      previousEnd = term.end;
    }
    expect(result.key).toBe(result.terms.map(({ key }) => key).join(' '));
    expect(result.romanized).toBe(
      options?.romanize
        ? result.terms.map((term) => term.romanized ?? term.key).join(' ')
        : null,
    );
    expect(keyOf(input, options)).toEqual(result);
    // A key is its own key, so stored keys can be keyed again safely.
    expect(keyOf(result.key, { unit: options?.unit ?? 'syllable' }).key).toBe(
      result.key,
    );
  });

  it('keys equivalent spellings alike', () => {
    const same = [
      ['ကုိ', 'ကို'],
      ['၀န်', 'ဝန်'],
      ['ဝန်​ကြီး', 'ဝန်ကြီး'],
      ['CAFÉ', 'café'],
      ['ပြင့်', 'ပြင့်'],
    ] as const;
    for (const [a, b] of same) expect(keyOf(a).key).toBe(keyOf(b).key);
  });

  it('needs a word segmenter for the word unit', () => {
    expect(() => createSearchKey('မြန်မာ', { unit: 'word' })).toThrow(
      /word segment/iu,
    );
  });

  it('refuses unknown options', () => {
    expect(() => keyOf('က', { unit: 'phrase' as 'word' })).toThrow(RangeError);
    expect(() => keyOf('က', { from: 'auto' as 'unicode' })).toThrow(RangeError);
  });
});
