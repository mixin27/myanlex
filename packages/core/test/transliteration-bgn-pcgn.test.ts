import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  MYANMAR_TRANSLITERATION_PROFILES,
  transliterateMyanmar,
} from '../src/index.js';

interface TransliterationCase {
  readonly id: string;
  readonly input: string;
  readonly expected: string;
  readonly complete: boolean;
}

const corpus = JSON.parse(
  readFileSync(
    new URL(
      '../../../corpus/transliteration/bgn-pcgn-1970.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as {
  readonly scheme: 'bgn-pcgn-1970';
  readonly profile: string;
  readonly cases: readonly TransliterationCase[];
};

describe('transliterateMyanmar (bgn-pcgn-1970)', () => {
  it('uses the documented scheme and profile', () => {
    expect(corpus.profile).toBe(
      MYANMAR_TRANSLITERATION_PROFILES[corpus.scheme],
    );
  });

  it.each(corpus.cases)('$id', ({ input, expected, complete }) => {
    const result = transliterateMyanmar(input, { scheme: corpus.scheme });

    expect(result).toMatchObject({
      input,
      output: expected,
      scheme: corpus.scheme,
      profile: corpus.profile,
      complete,
    });
    expect(result.segments.map(({ output }) => output).join('')).toBe(
      result.output,
    );
    expect(result.segments.map(({ input: text }) => text).join('')).toBe(input);
  });

  it('joins a segment that starts with a final to the one before it', () => {
    const { segments } = transliterateMyanmar('သင်္ချိုင်း', {
      scheme: 'bgn-pcgn-1970',
    });
    expect(segments).toEqual([
      {
        kind: 'transliterated',
        input: 'သင်္ချိုင်း',
        output: 'thin-gyaing',
        start: 0,
        end: 11,
      },
    ]);
  });

  it('refuses an unknown scheme instead of guessing', () => {
    expect(() =>
      transliterateMyanmar('က', { scheme: 'mlcts' as 'ala-lc-2011' }),
    ).toThrow(RangeError);
    expect(() =>
      transliterateMyanmar('က', { scheme: 'toString' as 'ala-lc-2011' }),
    ).toThrow(RangeError);
  });
});
