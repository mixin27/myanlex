# 0028 — Statistical word segmentation with bundled word data

Status: accepted.

Burmese is written without spaces between words, and every operation so far
stops at written syllables. Search, NLP pipelines and editors need words. Unlike
syllables, words can't be derived from rules: the choice between splits is
statistical, and conventions differ (for example, whether particles join the
word before them).

## Decision

- **Profile `burmese-words-myword-v1`** (docs/linguistic/word-segmentation.md):
  Viterbi over Burmese syllables, scored like myWord (bigram probability when
  the pair is known, otherwise unigram; myWord's length penalty for an unknown
  syllable), deterministic tie-breaks. Non-Burmese text passes through as
  tokenization tokens. `POST /v1/segment`, `segmentWords` in the application,
  and `segment` in the TS, Dart and Python SDKs.
- **Data:** the myWord `dict_ver1` word unigrams and bigrams (MIT, Ye Kyaw Thu,
  built from a manually segmented 12-million-word corpus), pinned to a commit
  and checked by SHA-256. `pnpm words:build` filters them to valid Burmese,
  merges canonical-order variants under NFC, keeps bigrams seen at least 5
  times, and generates `packages/core/src/segmentation/myword-v1-data.ts`.
- **Data lives in core**, so every adapter and SDK gets the same answer for the
  same build, as with the other profiles.
- **Size budget: about 1.5 MB gzipped.** The data is 4.4 MB raw and 1.06 MB
  gzipped. It's a separate entry point (`@myanlex/core/words`, re-exported as
  `@myanlex/application/words`) and is injected into the application as
  `wordSegmenter`, so the main entries, and the browser playground, never load
  it. Decoding it takes about 130 ms and 50 MB of heap; the API does it at
  startup.
- **A change to the data, the pruning or the scoring is a new profile.**
- **Evaluation:** a held-out draft set (197 project-authored sentences, `draft`
  review status) scored by boundary F1 in `pnpm quality:report`, with Node's ICU
  word breaker as an informational reference. No openly licensed, independently
  segmented gold set exists: the Myanmar ALT treebank is CC BY-NC-SA, and
  myWord's training corpus is not published. The score guards against
  regressions; it isn't an accuracy claim.

## Considered

- **ICU's Burmese word list** (BSD-style, what `Intl.Segmenter` uses): no
  frequencies, so no way to choose between splits other than longest match; it
  also scored lower on the draft set (F1 0.924 against 0.965).
- **Using the runtime's `Intl.Segmenter`**: its result changes with the ICU
  version of each runtime, and browsers differ, which breaks determinism.
- **A trained model (CRF or neural)**: needs a licensed training corpus and adds
  a runtime; out of scope until one exists.

## Consequences

- `@myanlex/core` grows by 4.4 MB raw (only in the `words` entry).
- Bigram pruning at 5 is a size/quality trade-off the draft set can't yet
  measure (cut-offs 3, 5 and 10 scored within one boundary of each other).
  Revisit with a larger reviewed set.
- The playground doesn't offer word segmentation yet: its local mode runs in a
  browser worker without the data.
