import type {
  BurmeseNumberFormatOptions,
  BurmeseNumberFormatResult,
  BurmeseNumberParseResult,
  BurmeseNumberStyle,
  BurmeseNumberValue,
} from '@myanlex/types';

import {
  MYANMAR_DIGIT_PATTERN,
  toAsciiDigits,
  toMyanmarDigits,
} from '../burmese/code-points.js';

/**
 * Burmese numbers in Myanmar digits and spelled-out words, following CLDR
 * release 49 for `my` (docs/linguistic/burmese-numbers.md).
 */
export const BURMESE_NUMBERS_PROFILE = 'burmese-numbers-v1' as const;

/** A canonical decimal string: see `BurmeseNumberValue`. */
const VALUE = /^-?(?:0|[1-9]\d{0,17})(?:\.\d{0,17}[1-9])?$/u;

/** Whether `value` is a number this profile writes. */
export function isBurmeseNumberValue(value: string): boolean {
  return VALUE.test(value) && value !== '-0';
}

// CLDR rbnf/my.xml, %spellout-cardinal.
const DIGIT_WORDS = [
  'သုည',
  'တစ်',
  'နှစ်',
  'သုံး',
  'လေး',
  'ငါး',
  'ခြောက်',
  'ခုနှစ်',
  'ရှစ်',
  'ကိုး',
] as const;
const TEN = 'ဆယ်';
const TEENS = 'ဆယ့်';
const MINUS = 'အနုတ်';
const POINT = 'ဒသမ';

/**
 * A unit word: its value and its two forms. `creaky` is written when more of
 * the number follows (the CLDR rules at 101 and 1001); units without a creaky
 * form never change.
 */
const UNITS: readonly {
  readonly value: bigint;
  readonly plain: string;
  readonly creaky?: string;
}[] = [
  { value: 10n ** 14n, plain: 'ကောဋိ' },
  { value: 10n ** 7n, plain: 'ကုဋေ' },
  { value: 10n ** 6n, plain: 'သန်း' },
  { value: 10n ** 5n, plain: 'သိန်း' },
  { value: 10n ** 4n, plain: 'သောင်း' },
  { value: 1000n, plain: 'ထောင်', creaky: 'ထောင့်' },
  { value: 100n, plain: 'ရာ', creaky: 'ရာ့' },
];

/** A non-negative integer below 10¹⁸, spelled out. */
function spellInteger(value: bigint): string {
  if (value < 10n) return DIGIT_WORDS[Number(value)]!;
  if (value === 10n) return TEN;
  if (value < 20n) return TEENS + DIGIT_WORDS[Number(value - 10n)]!;
  if (value < 100n) {
    const rest = value % 10n;
    return (
      spellInteger(value / 10n) + TEN + (rest === 0n ? '' : spellInteger(rest))
    );
  }
  const unit = UNITS.find((candidate) => value >= candidate.value)!;
  const count = value / unit.value;
  const rest = value % unit.value;
  if (rest === 0n) return spellInteger(count) + unit.plain;
  return spellInteger(count) + (unit.creaky ?? unit.plain) + spellInteger(rest);
}

function spell(value: BurmeseNumberValue): string {
  const negative = value.startsWith('-');
  const [integer, fraction] = (negative ? value.slice(1) : value).split('.');
  return (
    (negative ? MINUS : '') +
    spellInteger(BigInt(integer!)) +
    (fraction === undefined
      ? ''
      : POINT +
        [...fraction].map((digit) => DIGIT_WORDS[Number(digit)]!).join(' '))
  );
}

function writeDigits(value: BurmeseNumberValue): string {
  const negative = value.startsWith('-');
  const [integer, fraction] = (negative ? value.slice(1) : value).split('.');
  const grouped = integer!.replace(/\B(?=(?:\d{3})+$)/gu, ',');
  return toMyanmarDigits(
    (negative ? '-' : '') +
      grouped +
      (fraction === undefined ? '' : `.${fraction}`),
  );
}

/** Writes `value` in Burmese. Throws `RangeError` for an invalid value. */
export function formatBurmeseNumber(
  value: BurmeseNumberValue,
  { style }: BurmeseNumberFormatOptions,
): BurmeseNumberFormatResult {
  if (style !== 'digits' && style !== 'words')
    throw new RangeError(`Unknown number style: ${String(style)}.`);
  if (!isBurmeseNumberValue(value))
    throw new RangeError(
      'value must be a decimal string with at most 18 integer and 18 fraction digits, no leading or trailing zeros.',
    );
  return {
    value,
    style,
    profile: BURMESE_NUMBERS_PROFILE,
    output: style === 'words' ? spell(value) : writeDigits(value),
  };
}

/**
 * Longer than the longest form written (an 18-digit integer and 18 fraction
 * digits spelled out: at most 316 UTF-16 code units).
 */
const MAX_WRITTEN_LENGTH = 1_000;

const D = MYANMAR_DIGIT_PATTERN;
/** `-`, then digits grouped by threes with `,` or ungrouped, then `.` fraction. */
const DIGITS_FORM = new RegExp(
  `^(-?)(${D}{1,3}(?:,${D}{3})+|${D}+)(?:\\.(${D}+))?$`,
  'u',
);

function readDigits(text: string): BurmeseNumberValue | undefined {
  const match = DIGITS_FORM.exec(text);
  if (match === null) return undefined;
  const [, sign, integer, fraction] = match;
  return (
    sign! +
    toAsciiDigits(integer!.replaceAll(',', '')) +
    (fraction === undefined ? '' : `.${toAsciiDigits(fraction)}`)
  );
}

/** Reads a non-negative integer in words, or `undefined`; not yet canonical. */
function readInteger(text: string): bigint | undefined {
  if (text === '') return undefined;
  const digit = DIGIT_WORDS.indexOf(text as (typeof DIGIT_WORDS)[number]);
  if (digit !== -1) return BigInt(digit);
  for (const unit of UNITS) {
    for (const form of unit.creaky === undefined
      ? [unit.plain]
      : [unit.creaky, unit.plain]) {
      const at = text.indexOf(form);
      if (at === -1) continue;
      const count = readInteger(text.slice(0, at));
      const restText = text.slice(at + form.length);
      const rest = restText === '' ? 0n : readInteger(restText);
      if (count === undefined || rest === undefined) return undefined;
      return count * unit.value + rest;
    }
  }
  if (text.startsWith(TEENS)) {
    const rest = readInteger(text.slice(TEENS.length));
    return rest === undefined ? undefined : 10n + rest;
  }
  const at = text.indexOf(TEN);
  if (at === -1) return undefined;
  const count = at === 0 ? 1n : readInteger(text.slice(0, at));
  const restText = text.slice(at + TEN.length);
  const rest = restText === '' ? 0n : readInteger(restText);
  if (count === undefined || rest === undefined) return undefined;
  return count * 10n + rest;
}

function readWords(text: string): BurmeseNumberValue | undefined {
  const negative = text.startsWith(MINUS);
  const unsigned = negative ? text.slice(MINUS.length) : text;
  const point = unsigned.indexOf(POINT);
  const integer = readInteger(
    point === -1 ? unsigned : unsigned.slice(0, point),
  );
  if (integer === undefined) return undefined;
  let fraction = '';
  if (point !== -1) {
    let rest = unsigned.slice(point + POINT.length).replaceAll(' ', '');
    while (rest !== '') {
      const digit = DIGIT_WORDS.findIndex((word) => rest.startsWith(word));
      if (digit === -1) return undefined;
      fraction += String(digit);
      rest = rest.slice(DIGIT_WORDS[digit]!.length);
    }
    if (fraction === '') return undefined;
  }
  return `${negative ? '-' : ''}${integer}${point === -1 ? '' : `.${fraction}`}`;
}

/**
 * Reads a Burmese number in Myanmar digits or spelled out. Returns `null` for
 * the value and form when the whole text is not one number in a form this
 * profile writes.
 */
export function parseBurmeseNumber(input: string): BurmeseNumberParseResult {
  const text = input.normalize('NFC').trim();
  const none = {
    input,
    profile: BURMESE_NUMBERS_PROFILE,
    value: null,
    form: null,
  } as const;
  // Text longer than any form this profile writes is not a number; the bound
  // also keeps the word reader's recursion shallow on hostile input.
  if (text.length > MAX_WRITTEN_LENGTH) return none;
  const read = (
    form: BurmeseNumberStyle,
    value: BurmeseNumberValue | undefined,
  ): BurmeseNumberParseResult | undefined => {
    if (value === undefined || !isBurmeseNumberValue(value)) return undefined;
    // Only the form this profile writes is read: anything else that happened
    // to yield a value (`တစ်ဆယ်`, a misplaced comma) is not canonical.
    const written = formatBurmeseNumber(value, { style: form }).output;
    const canonical =
      text === written ||
      (form === 'digits' && text === written.replaceAll(',', '')) ||
      (form === 'words' && text === written.replaceAll(' ', ''));
    return canonical
      ? { input, profile: BURMESE_NUMBERS_PROFILE, value, form }
      : undefined;
  };
  return (
    read('digits', readDigits(text)) ?? read('words', readWords(text)) ?? none
  );
}
