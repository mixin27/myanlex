import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { BurmeseNumberStyle } from '@myanlex/types';

import {
  BURMESE_NUMBERS_PROFILE,
  formatBurmeseNumber,
  isBurmeseNumberValue,
  parseBurmeseNumber,
} from '../src/index.js';

type NumberCase =
  | {
      readonly id: string;
      readonly operation: 'format';
      readonly value: string;
      readonly style: BurmeseNumberStyle;
      readonly expected: string;
    }
  | {
      readonly id: string;
      readonly operation: 'parse';
      readonly input: string;
      readonly expected: string | null;
      readonly form: BurmeseNumberStyle | null;
    };

const corpus = JSON.parse(
  readFileSync(
    new URL('../../../corpus/numbers/burmese-numbers-v1.json', import.meta.url),
    'utf8',
  ),
) as { readonly profile: string; readonly cases: readonly NumberCase[] };

describe('burmese numbers', () => {
  it('uses the documented profile', () => {
    expect(corpus.profile).toBe(BURMESE_NUMBERS_PROFILE);
  });

  it.each(corpus.cases)('$id', (sample) => {
    if (sample.operation === 'format') {
      expect(
        formatBurmeseNumber(sample.value, { style: sample.style }),
      ).toEqual({
        value: sample.value,
        style: sample.style,
        profile: BURMESE_NUMBERS_PROFILE,
        output: sample.expected,
      });
      // Every written form reads back as the same value.
      expect(parseBurmeseNumber(sample.expected)).toMatchObject({
        value: sample.value,
        form: sample.style,
      });
    } else {
      expect(parseBurmeseNumber(sample.input)).toEqual({
        input: sample.input,
        profile: BURMESE_NUMBERS_PROFILE,
        value: sample.expected,
        form: sample.form,
      });
    }
  });
});

describe('burmese number values', () => {
  it.each([
    '',
    '-',
    '-0',
    '+1',
    '01',
    '1.',
    '.5',
    '1.50',
    '1,000',
    '1e3',
    ' 1',
    '١',
    '1'.repeat(19),
    `1.${'1'.repeat(19)}`,
  ])('refuses %j', (value) => {
    expect(isBurmeseNumberValue(value)).toBe(false);
    expect(() => formatBurmeseNumber(value, { style: 'words' })).toThrow(
      RangeError,
    );
  });

  it('stays within the length bound for every written form', () => {
    for (const value of [
      '-999999999999999999.999999999999999999',
      '-777777777777777777.777777777777777777',
    ])
      expect(
        formatBurmeseNumber(value, { style: 'words' }).output.length,
      ).toBeLessThan(1_000);
  });

  it('reads long hostile text as no number without deep recursion', () => {
    for (const text of ['တစ်ရာ', 'ဆယ်', 'ကုဋေ', '၁'].map((unit) =>
      unit.repeat(50_000),
    ))
      expect(parseBurmeseNumber(text).value).toBeNull();
  });

  it('refuses an unknown style', () => {
    expect(() =>
      formatBurmeseNumber('1', { style: 'roman' as 'words' }),
    ).toThrow(RangeError);
  });

  it('round-trips seeded random values in both forms', () => {
    let seed = 0x5eed;
    const next = (limit: number) => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      return seed % limit;
    };
    const digits = (length: number) =>
      Array.from({ length }, () => String(next(10))).join('');
    for (let index = 0; index < 5_000; index += 1) {
      const integer = BigInt(digits(1 + next(18))).toString();
      const fraction = next(3) === 0 ? digits(1 + next(18)) : '';
      const trimmed = fraction.replace(/0+$/u, '');
      const sign = next(4) === 0 && (integer !== '0' || trimmed) ? '-' : '';
      const value = `${sign}${integer}${trimmed ? `.${trimmed}` : ''}`;
      expect(isBurmeseNumberValue(value)).toBe(true);
      for (const style of ['digits', 'words'] as const) {
        const { output } = formatBurmeseNumber(value, { style });
        expect(parseBurmeseNumber(output)).toMatchObject({
          value,
          form: style,
        });
      }
    }
  });
});
