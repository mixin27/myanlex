---
'@myanlex/types': minor
'@myanlex/core': minor
'@myanlex/application': minor
'@myanlex/sdk': minor
---

Add Burmese search keys (profile `burmese-search-keys-v1`). Core exports
`createSearchKey` and `BURMESE_SEARCH_KEYS_PROFILE`; the word unit takes an
injected `segmentWords` so the main entry never loads word data. The application
gains `createSearchKey` and `batchSearchKeys`, and the SDK `searchKey` and
`batchSearchKeys` call the new `/v1/search-keys` and `/v1/batch/search-keys`
routes. Keys are for matching, never corrections.
