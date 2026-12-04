# Burmese numbers

## Profile and scope

`burmese-numbers-v1` writes numbers in Burmese and reads them back, in two
forms:

- **digits**: Myanmar digits with CLDR's grouping, `12345` ↔ `၁၂,၃၄၅`;
- **words**: the spelled-out cardinal, `12345` ↔
  `တစ်သောင်းနှစ်ထောင့်သုံးရာ့လေးဆယ်ငါး`.

```ts
formatBurmeseNumber('12345', { style: 'words' }).output;
// 'တစ်သောင်းနှစ်ထောင့်သုံးရာ့လေးဆယ်ငါး'
parseBurmeseNumber('၁၂,၃၄၅').value; // '12345'
```

Both forms follow the Unicode CLDR locale data for Burmese (`my`), release 49:
the spellout rules in `common/rbnf/my.xml` (`%spellout-cardinal`) and the number
symbols and decimal pattern that `common/main/my.xml` inherits from
`common/main/root.xml`. CLDR is used under the Unicode License v3.

## Values

A value is a decimal string, so that every value survives JSON in every SDK:

- an optional `-`, an integer part, and an optional `.` and fraction;
- no leading zeros (except a lone `0`), no `+`, no grouping, no exponent;
- no trailing zeros in the fraction (`1.5`, not `1.50`), and no `-0`;
- at most 18 integer digits and 18 fraction digits.

The integer limit is where CLDR's spellout stops: at 10¹⁸ the rules fall back to
digits. A value outside these rules is refused (`RangeError` in the core
library, HTTP 400 at the API), never rounded.

## Digits

The digits form uses the Myanmar digits `၀`–`၉`, the CLDR `my` numbering system
(`mymr`). The pattern is `#,##0.###` with the root symbols, so:

- the integer part is grouped by threes with `,` (minimum grouping digits 1:
  `1234` is `၁,၂၃၄`);
- `.` separates the fraction, and every fraction digit of the value is written
  (the pattern's three-digit fraction limit is not applied: values are never
  rounded);
- `-` marks a negative value.

## Words

The spelled-out form applies CLDR's `%spellout-cardinal` rules as ICU's
rule-based number format does:

| Value            | Rule                           | Example                        |
| ---------------- | ------------------------------ | ------------------------------ |
| 0–9              | the digit word                 | `သုည`, `တစ်` … `ကိုး`          |
| 10               | `ဆယ်`                          | `ဆယ်` (not `တစ်ဆယ်`)           |
| 11–19            | `ဆယ့်` + unit                  | `ဆယ့်ငါး`                      |
| 20–99            | tens + `ဆယ်` + unit            | `နှစ်ဆယ်`, `နှစ်ဆယ်တစ်`        |
| 100–999          | hundreds + `ရာ` / `ရာ့`        | `တစ်ရာ`, `တစ်ရာ့တစ်`           |
| 1,000–9,999      | thousands + `ထောင်` / `ထောင့်` | `နှစ်ထောင်`, `နှစ်ထောင့်ငါးရာ` |
| 10⁴, 10⁵, 10⁶    | `သောင်း`, `သိန်း`, `သန်း`      | `တစ်သောင်းတစ်`                 |
| 10⁷ to 10¹⁴ − 1  | (count) + `ကုဋေ` + rest        | `ဆယ်ကုဋေ` (10⁸)                |
| 10¹⁴ to 10¹⁸ − 1 | (count) + `ကောဋိ` + rest       | `တစ်ကောဋိ`                     |

- **Creaky tone.** `ရာ` and `ထောင်` take the creaky tone (`ရာ့`, `ထောင့်`) when
  more of the number follows, and keep their plain tone on an exact multiple:
  `200` is `နှစ်ရာ`, `250` `နှစ်ရာ့ငါးဆယ်`. (The CLDR rules write this with a
  rule at 101 and 1001; ICU uses the previous rule for an exact multiple of the
  divisor.) `သောင်း`, `သိန်း` and `သန်း` never change.
- **Large units.** `ကုဋေ` (10⁷) and `ကောဋိ` (10¹⁴) count with the full number
  below them: `25,000,000` is `နှစ်ကုဋေငါးသန်း`.
- **Negative values** start with `အနုတ်`: `-5` is `အနုတ်ငါး`.
- **Fractions** follow `ဒသမ` and are read one digit at a time, separated by
  spaces, as ICU does: `1.25` is `တစ်ဒသမနှစ် ငါး`, `0.05` `သုညဒသမသုည ငါး`.

## Parsing

`parseBurmeseNumber(text)` returns the value as a decimal string, or `null` when
the text is not a number in one of the two forms. Before reading, the text is
normalized to NFC (so `့` and `်` typed in either order read the same) and
leading and trailing white space is removed.

- **Digits** are read with or without grouping. When grouped, every group after
  the first must have three digits (`၁၂,၃၄၅`); a misplaced comma is not a
  number.
- **Words** must be the spelled-out form above exactly, with one allowance:
  fraction digits after `ဒသမ` may also be written without the spaces
  (`တစ်ဒသမနှစ်ငါး`), since each digit word is distinct.
- A value outside the limits above (for example 19 digits) is `null`.

The result also says which form was read (`digits` or `words`).

## Non-goals

This profile does not:

- read ASCII digits (`12345`) as a Burmese number, or repair the letter `ဝ`
  typed for the digit `၀`, a common substitution;
- accept other spellings of the spelled-out form, such as `တစ်ဆယ်` for 10, a
  plain tone where CLDR writes the creaky tone, or spaces between words;
- write or read ordinals (`ပထမ`, `ဒုတိယ`), which CLDR defines only for 1–10;
- write or read Burmese numbers inside running text: the whole input is one
  number; or
- round, abbreviate (`၁၂ ထောင်`), or format currency and percentages.

## Corpus and review status

The regression corpus is `corpus/numbers/burmese-numbers-v1.json`. Expected
outputs apply the CLDR rules by hand and were cross-checked against the ICU
rule-based number format shipped with macOS, an implementation independent of
MyanLex. The corpus is `source_verified`: no Burmese linguist has reviewed it.

## Reference

- Unicode CLDR release 49, `common/rbnf/my.xml`, `common/main/my.xml` and
  `common/main/root.xml`: <https://github.com/unicode-org/cldr/tree/release-49>
- Unicode License v3: <https://www.unicode.org/license.txt>
- UTS #35, Part 3 (Numbers), rule-based number formatting:
  <https://www.unicode.org/reports/tr35/tr35-numbers.html>
