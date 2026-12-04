import type {
  BurmeseDateFormatOptions,
  BurmeseDateFormatResult,
  BurmeseDateParseResult,
  BurmeseDateStyle,
  IsoCalendarDate,
} from '@myanlex/types';

import {
  MYANMAR_DIGIT_PATTERN,
  MYANMAR_NONZERO_DIGIT_PATTERN,
  toAsciiDigits,
  toMyanmarDigits,
} from '../burmese/code-points.js';

/**
 * Gregorian dates in Burmese, following CLDR release 49 for `my`
 * (docs/linguistic/burmese-gregorian-dates.md).
 */
export const BURMESE_DATES_PROFILE = 'burmese-gregorian-dates-v1' as const;

// CLDR main/my.xml, gregorian calendar, format context.
const WIDE_MONTHS = [
  'ဇန်နဝါရီ',
  'ဖေဖော်ဝါရီ',
  'မတ်',
  'ဧပြီ',
  'မေ',
  'ဇွန်',
  'ဇူလိုင်',
  'ဩဂုတ်',
  'စက်တင်ဘာ',
  'အောက်တိုဘာ',
  'နိုဝင်ဘာ',
  'ဒီဇင်ဘာ',
] as const;
/** March, May and June inherit the wide name (root aliases abbreviated to wide). */
const ABBREVIATED_MONTHS = [
  'ဇန်',
  'ဖေ',
  'မတ်',
  'ဧ',
  'မေ',
  'ဇွန်',
  'ဇူ',
  'ဩ',
  'စက်',
  'အောက်',
  'နို',
  'ဒီ',
] as const;
/** Sunday first. */
const WEEKDAYS = [
  'တနင်္ဂနွေ',
  'တနင်္လာ',
  'အင်္ဂါ',
  'ဗုဒ္ဓဟူး',
  'ကြာသပတေး',
  'သောကြာ',
  'စနေ',
] as const;
/** The `full` pattern's separator after the day (CLDR 49: `y MMMM d၊ EEEE`). */
const SECTION = '၊';

const STYLES: readonly BurmeseDateStyle[] = ['full', 'long', 'medium', 'short'];

const myanmarDigits = (value: number, width = 0) =>
  toMyanmarDigits(String(value).padStart(width, '0'));

const isLeapYear = (year: number) =>
  year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

const daysInMonth = (year: number, month: number) =>
  month === 2
    ? isLeapYear(year)
      ? 29
      : 28
    : [4, 6, 9, 11].includes(month)
      ? 30
      : 31;

const isDate = (year: number, month: number, day: number) =>
  year >= 1 &&
  year <= 9999 &&
  month >= 1 &&
  month <= 12 &&
  day >= 1 &&
  day <= daysInMonth(year, month);

/** Day of the week, 0 for Sunday, in the proleptic Gregorian calendar. */
function weekday(year: number, month: number, day: number): number {
  // Sakamoto's method.
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const y = month < 3 ? year - 1 : year;
  return (
    (y +
      Math.floor(y / 4) -
      Math.floor(y / 100) +
      Math.floor(y / 400) +
      offsets[month - 1]! +
      day) %
    7
  );
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;

function readIso(date: string): [number, number, number] | undefined {
  const match = ISO_DATE.exec(date);
  if (match === null) return undefined;
  const [year, month, day] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  return isDate(year, month, day) ? [year, month, day] : undefined;
}

/** Whether `date` is an ISO 8601 `YYYY-MM-DD` date from 0001 to 9999. */
export function isIsoCalendarDate(date: string): boolean {
  return readIso(date) !== undefined;
}

const iso = (year: number, month: number, day: number): IsoCalendarDate =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

function write(
  year: number,
  month: number,
  day: number,
  style: BurmeseDateStyle,
): string {
  switch (style) {
    case 'full':
      return `${myanmarDigits(year)} ${WIDE_MONTHS[month - 1]!} ${myanmarDigits(day)}${SECTION} ${WEEKDAYS[weekday(year, month, day)]!}`;
    case 'long':
      return `${myanmarDigits(year)} ${WIDE_MONTHS[month - 1]!} ${myanmarDigits(day)}`;
    case 'medium':
      return `${myanmarDigits(year)} ${ABBREVIATED_MONTHS[month - 1]!} ${myanmarDigits(day)}`;
    case 'short':
      return `${myanmarDigits(day)}/${myanmarDigits(month)}/${myanmarDigits(year % 100, 2)}`;
  }
}

/** Writes `date` in Burmese. Throws `RangeError` for an invalid date or style. */
export function formatBurmeseDate(
  date: IsoCalendarDate,
  { style }: BurmeseDateFormatOptions,
): BurmeseDateFormatResult {
  if (!STYLES.includes(style))
    throw new RangeError(`Unknown date style: ${String(style)}.`);
  const parts = readIso(date);
  if (parts === undefined)
    throw new RangeError(
      'date must be an ISO 8601 YYYY-MM-DD date from 0001-01-01 to 9999-12-31.',
    );
  return {
    date,
    style,
    profile: BURMESE_DATES_PROFILE,
    output: write(...parts, style),
  };
}

const D = MYANMAR_DIGIT_PATTERN;
const N = MYANMAR_NONZERO_DIGIT_PATTERN;
/** y MMMM|MMM d, then for full `၊ EEEE` (or ` EEEE` from earlier CLDR). */
const WRITTEN_DATE = new RegExp(
  `^(${N}${D}{0,3}) (\\S+) (${N}${D}?)(?:(${SECTION} | )(\\S+))?$`,
  'u',
);

/**
 * Reads a Burmese date in the `full`, `long` or `medium` style. Returns `null`
 * for the value when the text is not such a date.
 */
export function parseBurmeseDate(input: string): BurmeseDateParseResult {
  const result = (value: IsoCalendarDate | null): BurmeseDateParseResult => ({
    input,
    profile: BURMESE_DATES_PROFILE,
    value,
  });
  const match = WRITTEN_DATE.exec(input.normalize('NFC').trim());
  if (match === null) return result(null);
  const [, yearText, monthName, dayText, separator, weekdayName] = match;
  const year = Number(toAsciiDigits(yearText!));
  const day = Number(toAsciiDigits(dayText!));
  const wide = WIDE_MONTHS.indexOf(monthName as (typeof WIDE_MONTHS)[number]);
  const abbreviated = ABBREVIATED_MONTHS.indexOf(
    monthName as (typeof ABBREVIATED_MONTHS)[number],
  );
  // A weekday goes only with the wide month name (full).
  const month =
    (weekdayName === undefined && abbreviated !== -1 ? abbreviated : wide) + 1;
  if (month === 0 || !isDate(year, month, day)) return result(null);
  if (
    weekdayName !== undefined &&
    (separator === undefined ||
      weekdayName !== WEEKDAYS[weekday(year, month, day)])
  )
    return result(null);
  return result(iso(year, month, day));
}
