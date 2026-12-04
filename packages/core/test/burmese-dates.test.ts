import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { BurmeseDateStyle } from '@myanlex/types';

import {
  BURMESE_DATES_PROFILE,
  formatBurmeseDate,
  isIsoCalendarDate,
  parseBurmeseDate,
} from '../src/index.js';

type DateCase =
  | {
      readonly id: string;
      readonly operation: 'format';
      readonly date: string;
      readonly style: BurmeseDateStyle;
      readonly expected: string;
    }
  | {
      readonly id: string;
      readonly operation: 'parse';
      readonly input: string;
      readonly expected: string | null;
    };

const corpus = JSON.parse(
  readFileSync(
    new URL(
      '../../../corpus/dates/burmese-gregorian-dates-v1.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as { readonly profile: string; readonly cases: readonly DateCase[] };

describe('burmese gregorian dates', () => {
  it('uses the documented profile', () => {
    expect(corpus.profile).toBe(BURMESE_DATES_PROFILE);
  });

  it.each(corpus.cases)('$id', (sample) => {
    if (sample.operation === 'format') {
      expect(formatBurmeseDate(sample.date, { style: sample.style })).toEqual({
        date: sample.date,
        style: sample.style,
        profile: BURMESE_DATES_PROFILE,
        output: sample.expected,
      });
      // Every style but short reads back as the same date.
      expect(parseBurmeseDate(sample.expected).value).toBe(
        sample.style === 'short' ? null : sample.date,
      );
    } else {
      expect(parseBurmeseDate(sample.input)).toEqual({
        input: sample.input,
        profile: BURMESE_DATES_PROFILE,
        value: sample.expected,
      });
    }
  });
});

describe('burmese gregorian date values', () => {
  it.each([
    '',
    '2026-12-4',
    '2026-13-01',
    '2026-00-10',
    '2026-02-29',
    '1900-02-29',
    '2026-04-31',
    '0000-01-01',
    '10000-01-01',
    '2026-12-04T00:00',
    ' 2026-12-04',
  ])('refuses %j', (date) => {
    expect(isIsoCalendarDate(date)).toBe(false);
    expect(() => formatBurmeseDate(date, { style: 'long' })).toThrow(
      RangeError,
    );
  });

  it('refuses an unknown style', () => {
    expect(() =>
      formatBurmeseDate('2026-12-04', { style: 'iso' as 'long' }),
    ).toThrow(RangeError);
  });

  it('names the weekday and round-trips every day of four centuries', () => {
    // JavaScript dates are proleptic Gregorian: an independent weekday check.
    const weekdays = [
      'တနင်္ဂနွေ',
      'တနင်္လာ',
      'အင်္ဂါ',
      'ဗုဒ္ဓဟူး',
      'ကြာသပတေး',
      'သောကြာ',
      'စနေ',
    ];
    const date = new Date(Date.UTC(2000, 0, 1));
    date.setUTCFullYear(1601, 0, 1);
    // 1601-01-01 to 2000-12-31: 146,097 days, one full Gregorian cycle.
    for (let index = 0; index < 146_097; index += 1) {
      const iso = date.toISOString().slice(0, 10);
      const { output } = formatBurmeseDate(iso, { style: 'full' });
      expect(output.endsWith(`၊ ${weekdays[date.getUTCDay()]!}`)).toBe(true);
      expect(parseBurmeseDate(output).value).toBe(iso);
      date.setUTCDate(date.getUTCDate() + 1);
    }
  });
});
