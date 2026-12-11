---
'@myanlex/types': minor
'@myanlex/core': minor
'@myanlex/application': minor
'@myanlex/sdk': minor
---

BGN/PCGN 1970 now romanizes `ဿ` (great sa) as the stack `သ္သ`. The source's note
9 refers to a reference source for letters its tables leave out, and the ALA-LC
reading `ss` is used, with note 5 applied as to any stack: `ပြဿနာ` gives
`pyaththana`, and `ဿ` at a word's start gives `ththa`. `ဿ` as a final or the top
of a stack stays unsupported. Because output changed, the profile is now
`bgn-pcgn-1970-mapping-v2`, and search keys, which use it for romanized keys,
move to `burmese-search-keys-v2`. Rebuild indexes that store romanized keys.
Output for text without `ဿ` is unchanged.
