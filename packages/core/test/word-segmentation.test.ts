import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  MYWORD_V1_STATS,
  segmentBurmeseWords,
  WORD_SEGMENTATION_PROFILE,
  type WordSegment,
} from '../src/words.js';

interface WordSegmentationCase {
  readonly id: string;
  readonly input: string;
  readonly basis: string;
  readonly expected: { readonly words: readonly WordSegment[] };
}

const corpus = JSON.parse(
  readFileSync(
    new URL(
      '../../../corpus/word-segmentation/burmese-words-myword-v1.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as { profile: string; cases: readonly WordSegmentationCase[] };

describe('segmentBurmeseWords', () => {
  it('uses the word segmentation profile documented by the corpus', () => {
    expect(WORD_SEGMENTATION_PROFILE).toBe(corpus.profile);
  });

  it.each(corpus.cases)('$id', ({ input, expected }) => {
    expect(segmentBurmeseWords(input)).toEqual({
      input,
      profile: WORD_SEGMENTATION_PROFILE,
      words: expected.words,
    });
  });
});

describe('word segmentation invariants', () => {
  const samples = corpus.cases.map(({ input }) => input);

  it('is lossless with contiguous code-point spans', () => {
    for (const input of samples) {
      const { words } = segmentBurmeseWords(input);
      expect(words.map(({ text }) => text).join('')).toBe(input);
      let offset = 0;
      for (const word of words) {
        expect(word.start).toBe(offset);
        expect(word.end - word.start).toBe([...word.text].length);
        offset = word.end;
      }
      expect(offset).toBe([...input].length);
    }
  });

  it('is deterministic and does not keep state between calls', () => {
    const text = 'မြန်မာနိုင်ငံသည်အရှေ့တောင်အာရှတွင်ရှိသည်';
    const first = segmentBurmeseWords(text);
    segmentBurmeseWords('ကျွန်တော်ကျောင်းသွားသည်');
    expect(segmentBurmeseWords(text)).toEqual(first);
  });

  it('records the data source, license and what was kept', () => {
    expect(MYWORD_V1_STATS).toMatchObject({
      license: 'MIT License, Copyright (c) 2021 Ye Kyaw Thu',
      totalWordCount: 12_185_579,
      maxSyllables: 10,
      minBigramCount: 5,
    });
    expect(MYWORD_V1_STATS.source).toContain(
      'cae7aa9d38c6283356dc2afc599c62416e8107d1',
    );
  });

  it('splits a long run without spaces in linear time', () => {
    const unit = 'မြန်မာနိုင်ငံသည်အရှေ့တောင်အာရှတွင်ရှိသည်';
    segmentBurmeseWords(unit); // load the lexicon
    const time = (copies: number) => {
      const text = unit.repeat(copies);
      let best = Infinity;
      for (let run = 0; run < 3; run += 1) {
        const started = performance.now();
        segmentBurmeseWords(text);
        best = Math.min(best, performance.now() - started);
      }
      return best;
    };
    const small = Math.max(time(40), 0.5);
    expect(time(400) / small).toBeLessThan(40);
  });
});
