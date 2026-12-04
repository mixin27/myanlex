# Gregorian dates in Burmese

## Profile and scope

`burmese-gregorian-dates-v1` writes Gregorian calendar dates in Burmese and
reads them back:

```ts
formatBurmeseDate('2026-12-04', { style: 'full' }).output;
// '၂၀၂၆ ဒီဇင်ဘာ ၄၊ သောကြာ'
parseBurmeseDate('၂၀၂၆ ဒီဇင်ဘာ ၄').value; // '2026-12-04'
```

The patterns, month names and weekday names are the Unicode CLDR locale data for
Burmese (`my`), release 49 (`common/main/my.xml`, with inherited values resolved
from `common/main/root.xml`), used under the Unicode License v3.

A date is a calendar day with no time and no time zone, written as ISO 8601
`YYYY-MM-DD`. Years run from 0001 to 9999 in the proleptic Gregorian calendar
(the Gregorian rules applied before 1582 too, as ISO 8601 does).

## Styles

| Style    | CLDR pattern     | 2026-12-04               |
| -------- | ---------------- | ------------------------ |
| `full`   | `y MMMM d၊ EEEE` | `၂၀၂၆ ဒီဇင်ဘာ ၄၊ သောကြာ` |
| `long`   | `y MMMM d`       | `၂၀၂၆ ဒီဇင်ဘာ ၄`         |
| `medium` | `y MMM d`        | `၂၀၂၆ ဒီ ၄`              |
| `short`  | `d/M/yy`         | `၄/၁၂/၂၆`                |

`long` and `medium` are inherited from root. Numbers use the Myanmar digits
(`my`'s default numbering system, `mymr`), with no padding except `yy`, the last
two digits of the year (`၀၁` for 2001 and 1901).

### Months

| Month | Wide (`MMMM`) | Abbreviated (`MMM`) |
| ----- | ------------- | ------------------- |
| 1     | ဇန်နဝါရီ      | ဇန်                 |
| 2     | ဖေဖော်ဝါရီ    | ဖေ                  |
| 3     | မတ်           | မတ်                 |
| 4     | ဧပြီ          | ဧ                   |
| 5     | မေ            | မေ                  |
| 6     | ဇွန်          | ဇွန်                |
| 7     | ဇူလိုင်       | ဇူ                  |
| 8     | ဩဂုတ်         | ဩ                   |
| 9     | စက်တင်ဘာ      | စက်                 |
| 10    | အောက်တိုဘာ    | အောက်               |
| 11    | နိုဝင်ဘာ      | နို                 |
| 12    | ဒီဇင်ဘာ       | ဒီ                  |

CLDR marks the abbreviations for March, May and June as inherited; root's
abbreviated months are an alias of the wide names, so they are the wide names.

### Weekdays (`EEEE`)

Sunday `တနင်္ဂနွေ`, Monday `တနင်္လာ`, Tuesday `အင်္ဂါ`, Wednesday `ဗုဒ္ဓဟူး`,
Thursday `ကြာသပတေး`, Friday `သောကြာ`, Saturday `စနေ`.

## Parsing

`parseBurmeseDate(text)` returns the ISO date, or `null` when the text is not a
date in the `full`, `long` or `medium` style. Before reading, the text is
normalized to NFC and leading and trailing white space is removed.

- Each style must match its pattern exactly: single spaces, no leading zeros,
  Myanmar digits, and a month name of the style's width.
- `full` must name the right weekday for the date; a wrong weekday is `null`.
  The `full` pattern of earlier CLDR releases, without the `၊`
  (`၂၀၂၆ ဒီဇင်ဘာ ၄ သောကြာ`), is also read, because ICU builds that still ship it
  (macOS, for one) produce it.
- The date must exist: `၂၀၂၆ ဖေဖော်ဝါရီ ၃၀` is `null`.
- `short` is never read: its two-digit year does not say which century.

## Non-goals

This profile does not:

- use the traditional Myanmar (lunisolar) calendar, Myanmar Era years or
  Buddhist Era years;
- write or read times, time zones or eras (`ခရစ်နှစ်`, `ဘီစီ`);
- read ASCII digits, dates inside running text, or other spellings and orders;
  or
- follow the Julian calendar before 1582, as some ICU builds do: the weekday of
  0001-01-01 is Monday here.

## Corpus and review status

The regression corpus is `corpus/dates/burmese-gregorian-dates-v1.json`. Its
expected outputs fill the CLDR patterns by hand. Month and weekday names were
cross-checked against the ICU date format shipped with macOS (which differs from
CLDR 49 only in the `full` pattern's `၊` and its Julian dates before 1582), and
weekdays against Python's proleptic Gregorian `datetime`. The corpus is
`source_verified`: no Burmese linguist has reviewed it.

## Reference

- Unicode CLDR release 49, `common/main/my.xml` and `common/main/root.xml`:
  <https://github.com/unicode-org/cldr/tree/release-49>
- Unicode License v3: <https://www.unicode.org/license.txt>
- UTS #35, Part 4 (Dates), date field symbols:
  <https://www.unicode.org/reports/tr35/tr35-dates.html>
