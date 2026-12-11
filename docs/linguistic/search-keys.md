# Burmese search keys

## Profile and scope

`burmese-search-keys-v2` derives search keys from text: strings for indexing and
matching, not for display. Two texts that differ only in ways this profile folds
get the same key, so a search for one finds the other. A key is never a
correction: the text itself is never changed, and every term keeps the
characters and code-point span it came from.

The profile folds only what the cited sources treat as the same text or as a
known look-alike. It does not correct spelling, guess an encoding, stem words,
expand synonyms or treat different words as the same.

Keys are stable within a profile: the same input and options always give the
same key. Any change to a fold changes stored keys, so it is a new profile
([ADR-0029](../decisions/0029-search-keys.md)).

## Request

| Field            | Values                        | Default    |
| ---------------- | ----------------------------- | ---------- |
| `text`           | text, within the usual limits | (required) |
| `from`           | `unicode` or `zawgyi`         | `unicode`  |
| `validateSource` | boolean                       | `false`    |
| `unit`           | `syllable` or `word`          | `syllable` |
| `romanize`       | boolean                       | `false`    |

The encoding is never detected
([ADR-0017](../decisions/0017-conversion-source-validation.md)). With
`from: "zawgyi"` the text is first converted to Unicode with `cldr-zawgyi-v1`,
exactly as `/v1/convert` does, including `validateSource`.

## Result

- `input`: the request text.
- `profile`: `burmese-search-keys-v2`.
- `text`: the Unicode text the terms point into; `input` itself unless `from` is
  `zawgyi`, then the converted text.
- `unit` and `from`: as requested.
- `key`: every term's key, joined by one space (U+0020). Empty when the text has
  no terms.
- `romanized`: with `romanize`, every term's romanized key (or its key where it
  has none), joined by one space; otherwise `null`.
- `terms`: each term's `text` (its characters in `text`, unchanged), `start` and
  `end` (zero-based, half-open code-point offsets into `text`), `kind`, `key`
  and `romanized` (`null` unless requested and available).

## How the key is built

### 1. Characters that are skipped or simplified

U+00AD SOFT HYPHEN, U+200B ZERO WIDTH SPACE, U+200C ZERO WIDTH NON-JOINER,
U+200D ZERO WIDTH JOINER, U+2060 WORD JOINER and U+FEFF ZERO WIDTH NO-BREAK
SPACE are skipped: they are layout and line-break controls without letters of
their own. The text around one joins as if it were absent, so a word split by a
zero width space still forms one term. UTN #11 (pp. 12–13) notes that zero width
spaces inside words and word joiners make searching harder. A term's span covers
any skipped character inside it; a skipped character between terms belongs to
neither.

Latin letters are simplified the same way, so a word stays one term:

- an ASCII capital letter becomes its small letter;
- a character whose canonical decomposition (NFD) is an ASCII letter followed
  only by combining diacritics (U+0300..U+036F) becomes that small letter: `É`
  and `é` become `e`, `Å` becomes `a`;
- a combining diacritic (U+0300..U+036F) right after an ASCII letter is skipped,
  so `e` followed by U+0301 also becomes `e`.

Other characters, including Latin letters without such a decomposition (`ß`,
`ø`, `æ`, `ł`) and Greek or Cyrillic letters, are not simplified.

### 2. Digit zero as wa

MYANMAR DIGIT ZERO (U+1040) is read as MYANMAR LETTER WA (U+101D) when it is
immediately followed by:

- a Burmese dependent sign (U+102B..U+103E: vowel signs, anusvara, dot below,
  visarga, virama, asat and medials). UTN #11 (p. 7) says that diacritics on
  U+1040 are assumed to belong to wa; or
- a final consonant: a Burmese consonant followed by asat (U+103A), as in `၀န်`.
  A final closes a syllable and needs a base before it, which a digit cannot be.

Unicode's confusables data (UTS #39) gives the digit and the letter the same
skeleton. A zero followed by anything else stays a digit, so `၁၀` is ten and
`၀က` is a digit and a syllable.

MYANMAR DIGIT SEVEN (U+1047) and MYANMAR LETTER RA (U+101B) are not folded:
neither source lists them as look-alikes.

### 3. Terms

With `unit: "syllable"` the text is split by `myanmar-script-tokens-v1`; with
`unit: "word"`, by `burmese-words-myword-v1`. Whitespace and punctuation are not
terms. Every other token is a term, with the token's kind: `burmese_syllable`
(syllable unit), `word` and `unknown_word` (word unit), `number`, `latin_word`,
`emoji`, `unsupported_myanmar` and `other`.

Steps 1, 2 and 4 apply before splitting, so `Café` is one `latin_word` term and
the word unit looks words up in their folded form. Step 4 works syllable by
syllable.

### 4. Burmese mark order

Unicode 17 (Table 16-4) gives the order in which Burmese marks are stored, and
UTN #11 (pp. 5–7) gives the same order so that a word stored one way is found
when searched the other way. Within a Burmese syllable, every maximal run of
adjacent marks from slots 4–6 of that order (medials ya, ra, wa and ha; vowel e;
upper vowels; lower vowels; vowel aa; anusvara, dot below and visarga) is sorted
into that order, keeping the relative order of marks in the same slot. Asat,
virama, subscript consonants, kinzi and final consonants stay where they are.

The sorted form is used only when `burmese-orthography-v1` reports
`component_order` for the syllable as written and reports nothing for the sorted
syllable. Otherwise the syllable is keyed as written.

### 5. Term keys

- Burmese terms (`burmese_syllable`, `word`, `unknown_word`): the folded
  characters in NFC.
- `number`: NFC, with Myanmar digits (U+1040..U+1049) as ASCII digits.
- `latin_word`: its simplified ASCII letters (step 1).
- Every other term: NFC.

NFC treats U+1037 U+103A and U+103A U+1037 as the same, and U+1025 U+102E as
U+1026.

### 6. Romanized keys

With `romanize`, each Burmese term's key is romanized with `bgn-pcgn-1970`. When
the romanization is complete, its romanized key is that output decomposed (NFD),
with every character other than ASCII letters and digits removed and letters
lowercased: `yan-gôn` becomes `yangon`. When it is not complete (for example a
final `ည်`), the term has no romanized key. `number` and `latin_word` terms use
their key; other terms have none.

Each term is romanized on its own. BGN/PCGN voicing and word division apply
within a term, so with `unit: "syllable"` ရန်ကုန် gives `yan kon` and with
`unit: "word"` it gives `yangon`. Use the word unit for romanized keys.

## Not claimed

- No spelling correction or repair beyond the folds above; misspelled words keep
  their own keys.
- No encoding detection; `from` must be stated.
- No folding of digit seven and ra, of the non-equivalent look-alikes UTN #11
  lists (p. 10, such as U+103F and U+101E U+1039 U+101E), or of other
  confusables.
- Digit groups are separate terms: `၁၂,၃၄၅` gives `12 345`.
- No stemming, synonyms or meaning; a word unit is a statistical split.
- Latin letters without a decomposition to an ASCII letter (`ß`, `ø`, `æ`, `ł`)
  are not simplified. `myanmar-script-tokens-v1` treats them as `other`, so they
  split a Latin word: `Straße` gives `stra ß e`. Greek, Cyrillic and other
  scripts keep their case.
- Shan, Mon and other Myanmar-script languages are keyed in NFC only.
- A romanized key matches a Latin query only when both follow BGN/PCGN 1970;
  other romanizations of a name do not match.

## Sources

- The Unicode Standard, version 17.0, chapter 16, Table 16-4 (Myanmar storage
  order).
- Martin Hosken, _Representing Myanmar in Unicode: Details and Examples_,
  Unicode Technical Note #11, version 4 (2012-12-13): storage order (pp. 5–7),
  digit zero (p. 7), normalization and non-equivalent sequences (p. 10), zero
  width spaces and word joiners (pp. 12–13).
- Unicode Technical Standard #39, `confusables.txt` version 18.0.0 (U+1040 and
  U+101D both map to `o`).
- The profiles this one builds on: `cldr-zawgyi-v1`, `myanmar-script-tokens-v1`,
  `burmese-words-myword-v1`, `burmese-orthography-v1` and
  `bgn-pcgn-1970-mapping-v2`.

## Profile history

- `burmese-search-keys-v2`: romanized keys use `bgn-pcgn-1970-mapping-v2`, so
  terms with `ဿ` now have a romanized key. Other keys are unchanged.
- `burmese-search-keys-v1`: used `bgn-pcgn-1970-mapping-v1`.

## Corpus and review status

The regression corpus is `corpus/search-keys/burmese-search-keys-v2.json`. Cases
are project-authored from this specification and its sources and are marked
`source_verified`. They have not yet received independent review from a
qualified Burmese linguist.
