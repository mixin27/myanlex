import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { transliterateAlaLcSyllable } from '../src/transliteration/ala-lc-2011.js';
import { transliterateAlaLcSyllable as reference } from './reference/ala-lc-2011-before.js';

/**
 * ALA-LC now maps the shared syllable analysis (syllable-structure.ts); its
 * output must stay byte-identical to the mapper it replaced.
 */
describe('ALA-LC on the shared syllable analysis', () => {
  const corpus = JSON.parse(
    readFileSync(
      new URL(
        '../../../corpus/transliteration/ala-lc-2011.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as { cases: { input: string }[] };

  it('matches the previous mapper on every corpus input', () => {
    for (const { input } of corpus.cases)
      expect(transliterateAlaLcSyllable(input), input).toBe(reference(input));
  });

  it('matches it on 50,000 seeded random Myanmar sequences', () => {
    // Consonants, independent vowels, digits and punctuation, every mark,
    // and a few non-Myanmar code points, weighted toward valid shapes.
    const alphabet = [
      ...Array.from({ length: 0x50 }, (_, index) => 0x1000 + index),
      0x1039,
      0x103a,
      0x1036,
      0x1037,
      0x1038,
      0x103b,
      0x103c,
      0x103d,
      0x103e,
      0x1031,
      0x102c,
      0x102d,
      0x102f,
      0x1004,
      0x103a,
      0x1039,
      0x41,
    ];
    let seed = 0x5eed;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    let defined = 0;
    for (let count = 0; count < 50_000; count += 1) {
      const length = 1 + Math.floor(random() * 6);
      const input = String.fromCodePoint(
        ...Array.from(
          { length },
          () => alphabet[Math.floor(random() * alphabet.length)]!,
        ),
      );
      const expected = reference(input);
      if (expected !== undefined) defined += 1;
      expect(transliterateAlaLcSyllable(input), input).toBe(expected);
    }
    // Enough random inputs map, so both outcomes are exercised.
    expect(defined).toBeGreaterThan(5_000);
  });
});
