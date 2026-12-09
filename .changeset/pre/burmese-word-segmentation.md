---
'@myanlex/types': minor
'@myanlex/core': minor
'@myanlex/application': minor
'@myanlex/sdk': minor
---

Add Burmese word segmentation (`burmese-words-myword-v1`): `segmentBurmeseWords`
in the new `@myanlex/core/words` entry point (built from the MIT-licensed myWord
word dictionaries, kept out of the main entry), `segmentWords` with a
`wordSegmenter` option in the application service and its
`@myanlex/application/words` entry, and `segment()` in the HTTP SDK for
`POST /v1/segment`.
