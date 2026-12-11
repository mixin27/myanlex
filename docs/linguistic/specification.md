# Linguistic specification

This directory defines MyanLex linguistic behavior. Until a rule is written here
and supported by reviewed corpus cases, it must not be treated as settled
project behavior.

Current specifications:

- [Character classes](character-classes.md), pinned to Unicode 17.0.0.
- [Myanmar sequence recognition](sequences.md) for Burmese kinzi and consonant
  stacks.
- [Safe Unicode normalization](normalization.md), using NFC only.
- [Burmese orthographic syllabification](syllabification.md), profile
  `burmese-orthographic-v1`.
- [Burmese orthography validation](orthography-validation.md), profile
  `burmese-orthography-v1`.
- [Unicode and Zawgyi detection](encoding-detection.md), profile
  `zawgyi-unicode-v1`.
- [Unicode and Zawgyi conversion](encoding-conversion.md), profile
  `cldr-zawgyi-v1`.
- [Myanmar-to-Latin transliteration](transliteration.md), ALA-LC 2011 mapping
  profile `ala-lc-2011-mapping-v1`.
- [BGN/PCGN 1970 romanization](transliteration-bgn-pcgn.md), geographical-name
  romanization with voicing within a word, profile `bgn-pcgn-1970-mapping-v2`.
- [Myanmar-aware text tokenization](tokenization.md), lossless profile
  `myanmar-script-tokens-v1` with scoped mixed-script reporting.
- [Burmese word segmentation](word-segmentation.md), statistical profile
  `burmese-words-myword-v1` built on the myWord word dictionaries, and exact
  lookup in its word list.
- [Burmese numbers](burmese-numbers.md), profile `burmese-numbers-v1`: Myanmar
  digits and spelled-out numbers following CLDR `my`.
- [Gregorian dates in Burmese](burmese-gregorian-dates.md), profile
  `burmese-gregorian-dates-v1`: CLDR `my` date patterns and names.
- [Burmese search keys](search-keys.md), profile `burmese-search-keys-v2`:
  folded keys for indexing and matching, never corrections.

## First specification milestone

The initial specification must define:

- supported Unicode and Zawgyi input states;
- normalization profiles and safe transformations;
- syllable boundary rules;
- behavior for kinzi, medials, asat, virama, and stacked consonants;
- digits, punctuation, whitespace, Latin text, and emoji;
- malformed and mixed-encoding input behavior;
- corpus schema, provenance, and review requirements.

Public text spans use zero-based, half-open Unicode code-point offsets as
defined by ADR-0002.

## Unresolved work

Non-Burmese Myanmar-language syllabification, lexical spelling validation, and
linguist-reviewed natural-language cases remain unresolved. They require
documented evidence and reviewed examples.
