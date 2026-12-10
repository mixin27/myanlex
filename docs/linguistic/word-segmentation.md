# Burmese word segmentation

## Profile and scope

`burmese-words-myword-v1` splits Burmese text into words. Burmese is written
without spaces between words, so this is a statistical choice among possible
splits, not a rule that can be checked like syllable structure. It follows the
conventions of the myWord word dictionaries: where myWord treats a sequence as
one word, so does this profile.

It is deterministic: the same input and data always give the same split. It does
not normalize, repair spelling, detect Zawgyi or convert encodings; call those
explicit APIs first. All spans are zero-based, half-open Unicode code-point
offsets, and concatenating every segment's `text` reconstructs the input
exactly.

## Segments

Text is first tokenized with `myanmar-script-tokens-v1`. Each maximal run of
adjacent Burmese syllables is split into words; every other token passes through
unchanged with its token kind.

- `word`: one or more Burmese syllables found together in the word dictionary;
- `unknown_word`: one Burmese syllable the dictionary doesn't contain as a word,
  kept on its own;
- `number`, `latin_word`, `punctuation`, `whitespace`, `emoji`,
  `unsupported_myanmar` and `other`: as in tokenization.

`syllables` is the number of Burmese syllables in a `word` or `unknown_word`,
and 0 for the others. A run never spans whitespace, punctuation or digits, so a
word never does either.

## How a run is split

1. The run's syllables are each looked up in their NFC form, so a syllable typed
   with asat before dot below matches the dictionary entry typed the other way.
   Output keeps the input's own characters.
2. Every sequence of up to 10 consecutive syllables that is a dictionary word is
   a candidate word; every single syllable is a candidate, known or not.
3. The split with the highest total score wins (Viterbi). A word's score is:
   - after a word it follows in the bigram data: log(count(previous, word) ÷
     count(previous));
   - otherwise: log(count(word) ÷ N), where N is the total word count of the
     myWord training data (12,185,579);
   - for an unknown syllable: log(10 ÷ (N × 10^length)), length in code points,
     as myWord scores unknown strings.
4. Ties go to the split with fewer words, then to the one whose last word starts
   earliest.

## Data

The word data is built by `scripts/build-word-data.mjs` from the myWord
`dict_ver1` unigram and bigram word dictionaries at commit
`cae7aa9d38c6283356dc2afc599c62416e8107d1` (MIT License, Copyright 2021 Ye Kyaw
Thu), checked by SHA-256:

- unigram entries are kept when they are made only of valid Burmese syllables
  (`burmese-orthographic-v1` and `burmese-orthography-v1`), without digits, and
  of at most 10 syllables; entries that differ only by canonical order are
  merged under their NFC form;
- bigram entries are kept when both words are kept and the pair was seen at
  least the minimum count the build records, to keep the data small.

The generated module `packages/core/src/segmentation/myword-v1-data.ts` records
the source, its license and the counts kept and dropped. A change to the data,
the pruning or the scoring is a new profile.

## Word list lookup

The same word list answers two plain questions, without segmenting anything.

### `isKnownWord(text)`

Returns `true` when `text`, in its Unicode NFC form (`unicode-nfc`, the engine's
safe normalization), is exactly one entry of the profile's word list, and
`false` otherwise. It never throws.

- **Normalization is NFC only.** Text typed in another canonical order (asat
  before dot below, or `ဥ` + `ီ` for `ဦ`) is looked up in NFC form and matches.
  Nothing else changes: no trimming, no case folding, no removal of zero-width
  characters, no spelling repair.
- **Zawgyi is neither detected nor converted.** Input is read as Unicode code
  points. Zawgyi-encoded text is normally not a listed word (`ျမန္မာ` is
  `false`), but because the two encodings share code points, it is not rejected
  either: a Zawgyi string that happens to spell a Unicode entry matches it.
  Detection is a probability, not a rule, so a lookup that guessed the encoding
  could not be exact. Callers that may receive Zawgyi detect and convert it
  first with the explicit encoding APIs, as for segmentation.
- **Empty text, whitespace and other scripts.** The list holds only Burmese
  syllables, so the empty string, any text with whitespace (leading, trailing or
  inside), digits, punctuation, Latin, Shan or other scripts is `false`.
- **More than one word.** `true` only if the whole text is itself an entry.
  myWord lists some compounds and phrases (`မြန်မာနိုင်ငံ`) that segmentation
  may still split, and does not list most sentences. A lookup never splits the
  text and never answers for its parts.
- **Entries the build dropped are not words of this profile.** myWord's source
  file also lists punctuation (`။`), digits, Latin words, Zawgyi-encoded and
  structurally invalid strings; the build keeps none of them (see Data), so all
  are `false`.
- Text that is not well-formed Unicode (a lone surrogate) is `false`.

A `word` segment's text is always a known word; an `unknown_word` segment's text
never is.

### `knownWords()`

Returns every entry of the word list once, each in NFC form, as a read-only
array: 93,191 words for `burmese-words-myword-v1`, the `unigramsKept` count in
`MYWORD_V1_STATS`. The order is the generated data's: most frequent in the
myWord training data first. It is fixed for the profile, so it is safe to page
through (for example, to build a sitemap). Each call returns the same frozen
array. `isKnownWord` is `true` for every entry and for nothing else in NFC form.

Both functions live only in the word entry points (`@myanlex/core/words` and
`@myanlex/application/words`), with the word data; the main entries never load
it.

## Non-goals

This profile does not:

- understand meaning, part of speech or grammar;
- recognize names, places or other entities beyond what the dictionary lists;
- split Shan, Mon, Karen, Pali or other non-Burmese text written in Myanmar
  script (it passes through as `unsupported_myanmar`);
- correct spelling or choose between spellings; or
- guarantee agreement with any person's or other tool's segmentation. Words are
  genuinely ambiguous in Burmese, and conventions differ (for example, whether
  particles join the word before them).

## Corpus, evaluation and review status

- The regression corpus is
  `corpus/word-segmentation/burmese-words-myword-v1.json`: project-authored
  cases that pin behaviour (dictionary hits, unknown syllables, stacked
  consonants and kinzi, NFC variants, mixed Latin, numbers, punctuation and
  emoji).
- The word list lookup corpus is
  `corpus/word-lookup/burmese-known-words-myword-v1.json`: project-authored
  inputs whose expected answers were checked against the myWord
  `unigram-word.txt` entries and the build rules above (listed words, NFC
  variants, entries the build drops, Zawgyi, whitespace and other scripts).
- The held-out evaluation set is
  `corpus/evaluation/burmese-words-draft-v1.json`. Its gold segmentation was
  written by the project following myWord's conventions where the dictionary
  shows them. It is `draft`: no Burmese linguist has reviewed it, and no openly
  licensed, independently segmented gold set was found (the Myanmar ALT treebank
  is CC BY-NC-SA). `pnpm quality:report` scores boundary precision, recall and
  F1 against it, to catch regressions when the data or scoring changes. The
  score is not an accuracy claim.
