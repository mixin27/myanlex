# BGN/PCGN 1970 romanization

## Profile and scope

`bgn-pcgn-1970-mapping-v2` romanizes Burmese with the BGN/PCGN 1970 system, the
romanization the US Board on Geographic Names and the UK Permanent Committee on
Geographical Names agreed for Burmese geographical names. The public scheme
identifier is `bgn-pcgn-1970`:

```ts
transliterateMyanmar('ရန်ကုန်', { scheme: 'bgn-pcgn-1970' }).output; // 'yan-gôn'
```

Unlike ALA-LC, BGN/PCGN follows pronunciation more than spelling: aspirated and
plain consonants share a letter (`က` and `ခ` are both `ka`), finals are written
as their sound (`ကတ်` is `kat`, `ကုန်` is `kôn`), tones are not written, and
consonants voice inside a word. The romanization is not reversible.

The table is transcribed from the UNGEGN Working Group on Romanization Systems'
report on Burmese (version 4.0, September 2013), which reproduces the BGN/PCGN
1970 system and its notes, and calls it "the only known romanization system of
Burmese". Like `ala-lc-2011`, the profile accepts standard Unicode Burmese only;
convert Zawgyi explicitly first.

## Words

The system's voicing and hyphen rules (notes 1, 3, 4 and 6) apply within a word,
and Burmese is written without spaces between words. This profile treats each
run of adjacent Burmese syllables (text between spaces, punctuation, digits,
Latin text or anything else that is not a Burmese syllable) as one word. That
suits the system's purpose, one place name at a time. For running text, split it
into words first, for example with `/v1/segment`, and romanize each word.

A syllable the profile cannot romanize (below) also ends the word: the next
syllable is treated as the start of a new word.

## Mapping

Each orthographic syllable is analysed into its consonants, medials, vowel signs
and finals (shared with `ala-lc-2011`), then read as one or more spoken
syllables: a consonant with asat, or the upper consonant of a stack, closes the
syllable before it.

### Initial consonants (table I)

| Letters | Romanization                                      |
| ------- | ------------------------------------------------- |
| က ခ     | k                                                 |
| ဂ ဃ     | g                                                 |
| င       | ng                                                |
| စ ဆ     | s                                                 |
| ဇ ဈ     | z                                                 |
| ဉ ည     | ny                                                |
| ဋ ဌ တ ထ | t                                                 |
| ဍ ဎ ဒ ဓ | d                                                 |
| ဏ န     | n                                                 |
| ပ ဖ     | p                                                 |
| ဗ ဘ     | b                                                 |
| မ       | m                                                 |
| ယ ရ     | y                                                 |
| လ ဠ     | l                                                 |
| ဝ       | w                                                 |
| သ       | th                                                |
| ဟ       | h                                                 |
| အ       | none: the syllable starts with its vowel (note 3) |

### Medials (table IV)

- `ျ` and `ြ` add `y` after the consonant: `ကျ` and `ကြ` are `ky`; `ချ` and `ခြ`
  are the exception `ch`.
- `ွ` adds `w`, after `y` when both are written: `ကျွ` is `kyw`.
- `ှ` adds `h` before the consonant: `မှ` is `hm`; `ရှ` is the exception `sh`.

### Vowels and finals (tables III and V)

A consonant with no vowel sign carries `a` (note 2). Tone marks `့` and `း` are
not romanized (note 7).

| Written                       | Open | With `က်` | `င်` | `စ်` | `တ်` | `န်` | `ပ်` | `မ်` | `ံ` |
| ----------------------------- | ---- | --------- | ---- | ---- | ---- | ---- | ---- | ---- | --- |
| no vowel sign                 | a    | et        | in   | it   | at   | an   | at   | an   | an  |
| `ာ` `ါ`                       | a    |           |      |      |      |      |      |      |     |
| `ိ` `ီ`                       | i    |           |      |      | eik  | ein  | eik  | ein  | ein |
| `ု` `ူ`                       | u    |           |      |      | ôk   | ôn   | ôk   | ôn   | ôn  |
| `ေ`                           | e    |           |      |      | it   |      |      |      |     |
| `ဲ`                           | è    |           |      |      |      |      |      |      |     |
| `ော` `ော်`                    | aw   | auk       | aung |      |      |      |      |      |     |
| `ို`                          | o    | aik       | aing |      |      |      |      |      |     |
| `ွ` (medial) or `ဝ` (initial) |      |           |      |      | ut   | un   | ut   | un   | un  |

Also `ယ်` is `è` (`ကယ်`) and `ဉ်` is `in` (`ကဉ်`). With `ွ` or initial `ဝ`, the
`w` belongs to the final: `ကွတ်` is `kut`, `ဝန်` is `wun`; with any other final,
it stays: `ကွက်` is `kwet`. The source lists `ံ` with `ွ` only for initial `ဝ`
(`ဝံ`, `wun`); `ကွံ` follows it, as the table gives `ံ` the values of `န်` and
`မ်` everywhere else.

Independent vowels (table II): `ဣ` `ဤ` `i`, `ဥ` `ဦ` `u`, `ဧ` and `၏` `e`, `ဩ`
and `ဪ` `aw`. A tone mark after one is ignored like any other (`ဦး` is `u`).

### Stacks and kinzi (notes 5 and IV.5)

In a stack (two consonants joined by virama), the upper consonant closes the
syllable before it as its table I letters, and the lower one starts the next:
`ပဉ္ဇ` is `panyza`, `သေတ္တာ` `thetta`, `မိစ္ဆာ` `missa`. Kinzi (`င်္`) gives the
syllable before it the final `င်`: `ဘင်္ဂလား` is `bin-gala`.

### Great sa (note 9)

The tables do not list `ဿ`. Note 9 says a character the tables do not show
should be looked up in a reference source. This profile uses the ALA-LC 2011
table, which romanizes `ဿ` as the doubled `ss`, the stack `သ္သ`. Note 5 then
applies as to any stack: the upper `သ` closes the syllable before it and the
lower `သ` starts the next, both as `th`. So `ပြဿနာ` is `pyaththana`, and `ဿ` at
the start of a word, with no syllable before it, is `ththa` (upper, then lower,
then the vowel, as note 5 orders them).

This is a MyanLex reading, not a source example, and needs a linguist's review.
It spells the letters, not the sound: the usual English spelling of `ပြဿနာ`,
`pyatthana`, follows pronunciation, which the written form does not show. `ဿ`
cannot close a syllable or take a stack itself (`ဿ်`, `ဿ္`); those stay
unsupported.

### Inside a word (notes 1, 3, 4 and 6)

- **Voicing (note 1).** After a syllable that ends in a vowel or a nasal (`n`,
  `ng`), an initial `ch`, `k`, `p`, `s` or `t` becomes `gy`, `g`, `b`, `z` or
  `d`: `ရန်ကုန်` is `yan-gôn` (with the note 6 hyphen), `သီးပင်` `thibin`. A
  consonant after the upper consonant of a stack only voices when that consonant
  is a nasal (`အန္တိမ` is `andima`), and the upper consonant itself never
  changes (note 5).
- **`အ` and independent vowels (notes 3 and 4).** At the start of a word they
  are written as their vowel alone (`အိုဘဲ့` is `obè`); later in the word, with
  a hyphen before it (`မအူ` is `ma-u`, `ကြေဧ` `kye-e`).
- **Hyphens (note 6).** A syllable ending in `n` before one starting with `g` or
  `y`, or one ending in `t` before one starting with `h`, takes a hyphen:
  `အင်းကွတ်` is `in-gut`. This keeps `n` + `g` apart from the letters `ng`.

### Digits and punctuation

Myanmar digits become ASCII digits, and `၊` and `။` a comma and a full stop, as
in `ala-lc-2011`. This is a MyanLex choice: the BGN/PCGN table does not cover
them.

## Not romanized

These are labelled `unsupported`, kept as written, and make `complete` false:

- `ည်` as a final: the source gives `i`, `in` or `e` "depending on the actual
  pronunciation", which the written form does not show;
- table V entry 8 (`eik`): its final consonant cannot be read with certainty in
  the source copy, so it is not mapped;
- any vowel and final combination the tables do not list (for example `ုက်` or
  `ိုး` with a final), finals the tables do not list (`ဏ်`, `ဒ်`, `လ်` and other
  loan-word finals), `ဿ` as a final or the upper consonant of a stack, and the
  abbreviations `၌`, `၍` and `၎`;
- a stack whose upper consonant has a medial; and
- everything `ala-lc-2011` also refuses: malformed or non-Burmese Myanmar text.

## Non-goals

This profile does not:

- capitalize: output is lowercase, while geographical names are written with
  capitals (`Yan-gôn`);
- find word boundaries in running text (see "Words");
- choose a pronunciation where the written form does not decide it;
- reproduce conventional English spellings (`Rangoon`, `Mandalay`) or the 1989
  Myanmar government name spellings; or
- implement MLCTS (the 1980 Myanmar Language Commission system): no openly
  published primary table for it was found.

## Known difference from a source example

Note 5 gives `ဥက္ကဋ္ဌ` as `ukkada`. Applying note 5 as stated (upper consonant,
then lower consonant, no voicing after a stop) gives `ukkatta`, which is what
this profile outputs. The example is kept out of the corpus and recorded here.

## Corpus and review status

The regression corpus is `corpus/transliteration/bgn-pcgn-1970.json`. It covers
every mapped row of the source tables and the source's own examples, plus
project-authored cases for words, stacks and refusals. It is `source_verified`:
no Burmese linguist has reviewed it.

## Profile history

- `bgn-pcgn-1970-mapping-v2`: maps `ဿ` (see "Great sa"). Output is unchanged for
  text without `ဿ`.
- `bgn-pcgn-1970-mapping-v1`: left `ဿ` unsupported.

## Reference

- BGN/PCGN, _Romanization of Burmese: BGN/PCGN 1970 Agreement_ (checked October
  2017), notes 5 and 9:
  <https://assets.publishing.service.gov.uk/media/5ab4dec7ed915d78bc23450f/ROMANIZATION_OF_BURMESE.pdf>
- Library of Congress, _Burmese Romanization Table_ (ALA-LC, 2011), for `ဿ`:
  <https://www.loc.gov/catdir/cpso/romanization/burmese.pdf>
- UNGEGN Working Group on Romanization Systems, _Report on the current status of
  United Nations romanization systems for geographical names: Burmese_, version
  4.0, September 2013:
  <https://unstats.un.org/unsd/ungegn/working_groups/wg5/documents/wgrr4burmese.pdf>
- BGN/PCGN romanization systems:
  <https://www.gov.uk/government/publications/romanization-systems>
