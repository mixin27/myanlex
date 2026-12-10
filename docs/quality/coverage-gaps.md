# NLP coverage-gap review

Initial inventory: 2026-09-25. Counts are an inventory, not coverage
percentages; rerun `pnpm quality:report` for current results. All datasets
currently have `source_verified` status. No independent linguistic sign-off is
recorded.

| Feature                  | Cases | Existing evidence                                                                   | Missing evaluation / boundary                                                                                                                                                                   |
| ------------------------ | ----: | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Character classification |    36 | Assigned/reserved Unicode 17 scalars                                                | Selected examples do not exhaust the pinned tables; add an independently derived full-table audit before claiming exhaustive classification coverage.                                           |
| Sequence recognition     |    13 | Burmese kinzi, supported stacks and fallback                                        | No language-aware Mon kinzi/repha support; broader combinations need reviewed evidence.                                                                                                         |
| NFC normalization        |    10 | Composition, canonical ordering, idempotence, mixed text                            | Not a full Unicode normalization conformance suite; runtime/version conformance remains separate. No spelling repair or offset mapping.                                                         |
| Syllabification          |    17 | Contractions, stacks, Great Sa, fallback and offsets                                | Independent boundaries on licensed natural-language text are missing; units are written syllables, not dictionary words.                                                                        |
| Orthography              |    18 | Structural ordering, duplicates, orphan marks and diagnostics                       | Need independent assessment of false positives/negatives; structural validity does not establish spelling or meaning.                                                                           |
| Encoding detection       |    11 | Strong, ambiguous, separated mixed runs, Shan, emoji offsets                        | No representative held-out accuracy evaluation. Within-run switches are unresolved; one Shan case is not multilingual validation.                                                               |
| Encoding conversion      |   142 | Explicit directions, 126 Google fixtures, 8 Rabbit pairs                            | Compatibility is not independent semantic review. Mixed/mislabelled source conversion is unsafe; no automatic mixed-text repair. Both directions need broader reviewed real-text evaluation.    |
| Transliteration          |    72 | Table mappings, compositions, preserved unsupported text                            | Need independent table/composition review; lexical division, pronunciation and contextual capitalization are outside this profile.                                                              |
| BGN/PCGN romanization    |   139 | Every mapped table row, the source's examples, voicing, hyphens, stacks, refusals   | Need independent review. Words are runs of Burmese syllables; `ည်` finals stay unromanized; one source example (`ukkada`) disagrees with note 5. MLCTS: no openly published primary table.      |
| Word segmentation        |    38 | Dictionary hits, unknown syllables, stacks/kinzi, NFC variants, pass-through tokens | The held-out set (197 sentences) is project-written and `draft`; no openly licensed, independently segmented gold exists. Conventions differ between tools; meaning and names are out of scope. |
| Word list lookup         |    30 | Listed words, multi-word entries, NFC variants, entries the build drops, Zawgyi     | Membership only: says nothing about spelling, meaning or whether an unlisted string is a word. Inherits the word list's coverage and the build's filters.                                       |
| Tokenization             |    15 | Lossless script groups, emoji and code-point spans                                  | Not Burmese word segmentation or full grapheme conformance. Unknown scripts and non-ASCII Latin are preserved without comprehensive script identification.                                      |
| Numbers                  |   117 | CLDR spellout and digit forms, ICU cross-check, round trips, refusals               | Need independent review of the CLDR forms themselves. Only the forms CLDR writes are read: other spellings, ASCII digits, ordinals and numbers in running text are out of scope.                |
| Gregorian dates          |    64 | CLDR patterns, every month and weekday, leap years, ICU and calendar cross-checks   | Need independent review. Gregorian only (no Myanmar calendar); the short style is never read; earlier CLDR's full pattern without `၊` is read as an allowance.                                  |
| Search keys              |    47 | Every fold, zero/wa and its limits, mark order, both units, Zawgyi, romanized keys  | Need independent review. Seven/ra is not folded (no source lists it); the zero-before-final rule is a project reading of UTN #11; Latin simplification covers ASCII letters only.               |

## Prioritized reviewer questions

1. Review syllabification `written-contraction`,
   `kinzi-inside-written-syllable`, `second-final-starts-new-unit`, and
   orthography `canonical-asat-dot-orders`, `kinzi-stack-and-contraction`,
   `unsupported-stack-target`. Do the expected boundaries/diagnostics follow the
   documented profile, including fallback?
2. Review transliteration `modified-pali-example`, `mon-loan-example`,
   `myanmar-name`, and conjunct/final cases against the stated mechanical scope.
   Do not silently expand into cataloging or pronunciation rules.
3. Review conversion source groups independently. A Rabbit/Google agreement is
   compatibility evidence, not two independent judgments of linguistic meaning.
4. Review BGN/PCGN `note-5-*`, `kinzi-voicing`, `voicing-after-ng`, `anusvara-w`
   and `independent-vowel-tone`: they apply the notes beyond the source's own
   examples.
5. Review numbers `parse-words-ten-with-one`, `parse-words-creaky-exact` and
   `parse-words-plain-before-more`: CLDR's forms are the only ones read. Should
   common alternatives such as `တစ်ဆယ်` be accepted, and on what source?
6. Review search keys `zero-before-final-is-wa`, `zero-before-consonant` and
   `order-not-applied-to-duplicates`: UTN #11 states the zero rule only for
   diacritics. Is a zero before a final always wa in practice, and are there
   other look-alikes (such as seven and ra) with a citable source?
7. Plan a separately licensed held-out evaluation for detection and conversion.
   Include short/common-subset input, non-Burmese languages, malformed input,
   switches between runs and within runs, both targets, and preservation of
   unrelated text. Do not derive the reference answer from MyanLex itself.

These are sampling priorities, not permission to mark an entire dataset reviewed
after checking only these IDs. The generated queue includes every pending case.

## Ambiguities remain explicit

Automatic target-only mixed-text conversion is deferred under
[ADR-0017](../decisions/0017-conversion-source-validation.md). Do not change
detector thresholds, invent syllable boundaries for encoding switches, or add
`from: "auto"` during release preparation. Define a separate evaluation and
specification before proposing such a contract.

Each accepted correction must follow specification → provenance-recorded corpus
→ failing regression → implementation → full regression suite. Record unresolved
disagreements rather than selecting whichever output currently passes tests.
