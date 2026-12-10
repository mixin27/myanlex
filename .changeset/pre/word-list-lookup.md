---
'@myanlex/core': minor
'@myanlex/application': minor
---

Add exact lookup in the `burmese-words-myword-v1` word list to the `/words`
entries of core and application: `isKnownWord(text)` is true when the text, in
NFC form, is exactly one listed word (no trimming, splitting or Zawgyi
conversion), and `knownWords()` returns every listed word (93,191, most frequent
first) as one frozen array. The main entries still carry no word data.
