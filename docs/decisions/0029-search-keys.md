# 0029 — Search keys

Status: accepted.

Search over Burmese text fails in ways that have nothing to do with meaning. The
same word can be stored with its marks in a different order. It can be typed in
Zawgyi, use digit zero for wa, or have a zero width space inside it. Latin text
differs in case and diacritics. Each application ends up writing its own partial
cleanup, and the results differ between them.

## Decision

- **Profile `burmese-search-keys-v1`** (docs/linguistic/search-keys.md):
  - skips layout controls;
  - reads digit zero with Burmese marks as wa;
  - sorts misordered Burmese marks into the Unicode storage order;
  - applies NFC;
  - maps Myanmar digits to ASCII;
  - drops Latin case and diacritics;
  - splits into syllable or word terms.

  An optional romanized key uses BGN/PCGN 1970 folded to ASCII.

  It's exposed as `POST /v1/search-keys` and its batch route, `createSearchKey`
  in the application, and `searchKey` in the SDKs.

- **A key is not text.** The input is never changed. Every term keeps its
  characters and its code-point span in the text, so a match can be shown in the
  original.
- **The encoding is stated, never detected** (ADR-0017). `from: "zawgyi"`
  converts first, exactly as `/v1/convert` does.
- **Only sourced folds.** Each fold cites Unicode 17 Table 16-4, UTN #11 or UTS
  #39. Look-alikes with no source, such as digit seven and ra, are not folded.
  Mark reordering is used only when the orthography validator accepts the
  result.
- **Keys are frozen per profile.** Callers store keys in their indexes, so any
  change to a fold, to the term rules or to a profile this one uses means a new
  profile. Indexes are rebuilt deliberately, never silently.
- **Words are optional.** The syllable unit needs no word data. The word unit
  uses the injected word segmenter (ADR-0028), so the main entries and the
  browser playground load the word data only when it is asked for.

## Considered

- **Automatic Zawgyi detection** inside the key: rejected under ADR-0017. A
  wrong guess would silently change keys, and indexes would disagree.
- **ICU collation keys** (root or `my` strength 1): these are opaque and differ
  between ICU versions and runtimes. They also give no terms or spans.
- **Folding every UTS #39 confusable**: that targets spoofing across scripts,
  not search within Burmese. Folding Burmese letters to Latin `c` or `o` would
  merge unrelated words.

## Consequences

- Indexes built with `burmese-search-keys-v1` keep matching until the caller
  chooses a new profile.
- Queries must be keyed with the same profile, unit and options as the
  documents.
- Keys aren't for display. They can contain text that was never in the input,
  such as wa where the input had a zero.
