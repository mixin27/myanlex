---
'@myanlex/types': minor
'@myanlex/core': minor
'@myanlex/application': minor
'@myanlex/sdk': minor
---

Add the `bgn-pcgn-1970` transliteration scheme (profile
`bgn-pcgn-1970-mapping-v1`): BGN/PCGN 1970 romanization of Burmese, treating
each run of Burmese syllables as one word. `MyanmarTransliterationScheme` and
the result's `profile` widen to include it, and core exports
`MYANMAR_TRANSLITERATION_PROFILES`. ALA-LC output is unchanged.
