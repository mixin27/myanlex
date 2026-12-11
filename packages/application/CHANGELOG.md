# @myanlex/application

## 0.1.0-beta.3

### Minor Changes

- c2c5f3e: BGN/PCGN 1970 now romanizes `ဿ` (great sa) as the stack `သ္သ`. The
  source's note 9 refers to a reference source for letters its tables leave out,
  and the ALA-LC reading `ss` is used, with note 5 applied as to any stack:
  `ပြဿနာ` gives `pyaththana`, and `ဿ` at a word's start gives `ththa`. `ဿ` as a
  final or the top of a stack stays unsupported. Because output changed, the
  profile is now `bgn-pcgn-1970-mapping-v2`, and search keys, which use it for
  romanized keys, move to `burmese-search-keys-v2`. Rebuild indexes that store
  romanized keys. Output for text without `ဿ` is unchanged.

### Patch Changes

- Updated dependencies [c2c5f3e]
  - @myanlex/types@0.1.0-beta.3
  - @myanlex/core@0.1.0-beta.3

## 0.1.0-beta.2

### Minor Changes

- 375113d: Add exact lookup in the `burmese-words-myword-v1` word list to the
  `/words` entries of core and application: `isKnownWord(text)` is true when the
  text, in NFC form, is exactly one listed word (no trimming, splitting or
  Zawgyi conversion), and `knownWords()` returns every listed word (93,191, most
  frequent first) as one frozen array. The main entries still carry no word
  data.

### Patch Changes

- Updated dependencies [375113d]
  - @myanlex/core@0.1.0-beta.2
  - @myanlex/types@0.1.0-beta.2

## 0.1.0-beta.1

### Minor Changes

- fc54fef: Add batch versions of every language operation. The application gains
  `batchDetect`, `batchNormalize`, `batchConvert` (each item carries its own
  `from`, `to` and `validateSource`), `batchValidateOrthography`,
  `batchTokenize` and `batchSegmentWords`; the HTTP SDK gains the matching
  `batchDetect`, `batchNormalize`, `batchConvert`, `batchValidateOrthography`,
  `batchTokenize` and `batchSegment` for the new `/v1/batch/*` routes. Each item
  succeeds or fails on its own, under the existing batch limits.
- 9b20c27: Add the `bgn-pcgn-1970` transliteration scheme (profile
  `bgn-pcgn-1970-mapping-v1`): BGN/PCGN 1970 romanization of Burmese, treating
  each run of Burmese syllables as one word. `MyanmarTransliterationScheme` and
  the result's `profile` widen to include it, and core exports
  `MYANMAR_TRANSLITERATION_PROFILES`. ALA-LC output is unchanged.
- 80fd1e4: Add Burmese numbers and Gregorian dates from the CLDR `my` data. Core
  exports `formatBurmeseNumber`, `parseBurmeseNumber` and `isBurmeseNumberValue`
  (profile `burmese-numbers-v1`), and `formatBurmeseDate`, `parseBurmeseDate`
  and `isIsoCalendarDate` (profile `burmese-gregorian-dates-v1`). The
  application gains `formatNumber`, `parseNumber`, `formatDate` and `parseDate`,
  and the SDK methods of the same names call the new `/v1/numbers/*` and
  `/v1/dates/*` routes. Parsing returns `value: null` for text that is not a
  number or date.
- 26fac5c: Add Burmese search keys (profile `burmese-search-keys-v1`). Core
  exports `createSearchKey` and `BURMESE_SEARCH_KEYS_PROFILE`; the word unit
  takes an injected `segmentWords` so the main entry never loads word data. The
  application gains `createSearchKey` and `batchSearchKeys`, and the SDK
  `searchKey` and `batchSearchKeys` call the new `/v1/search-keys` and
  `/v1/batch/search-keys` routes. Keys are for matching, never corrections.
- b3e8a81: Add Burmese word segmentation (`burmese-words-myword-v1`):
  `segmentBurmeseWords` in the new `@myanlex/core/words` entry point (built from
  the MIT-licensed myWord word dictionaries, kept out of the main entry),
  `segmentWords` with a `wordSegmenter` option in the application service and
  its `@myanlex/application/words` entry, and `segment()` in the HTTP SDK for
  `POST /v1/segment`.

### Patch Changes

- Updated dependencies [9b20c27]
- Updated dependencies [80fd1e4]
- Updated dependencies [26fac5c]
- Updated dependencies [b3e8a81]
  - @myanlex/types@0.1.0-beta.1
  - @myanlex/core@0.1.0-beta.1

## 0.1.0-beta.0

### Minor Changes

- 3a13e42: Prepare consumer package metadata, standalone documentation and
  redistribution licenses. Verify packed ESM packages, TypeScript declarations
  and browser-worker execution outside the workspace. This records release
  intent only; the initial prerelease version and publication still require
  separate approval.

### Patch Changes

- Updated dependencies [3a13e42]
  - @myanlex/types@0.1.0-beta.0
  - @myanlex/core@0.1.0-beta.0
