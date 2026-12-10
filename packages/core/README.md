# @myanlex/core

Developer preview on npm under the `beta` tag; independent linguistic review is
still outstanding. Framework-independent Myanmar text processing for JavaScript
runtimes. Models and rule tables are bundled: runtime processing needs no API,
account, database, remote model download, or API quota.

For most integrations use `@myanlex/application`, which adds validated input
limits, guarded conversion and batch operations. This lower-level package
exposes algorithms and types; callers are responsible for appropriate input
policy.

```sh
npm install @myanlex/core@beta
```

```ts
import { normalizeUnicode, segmentBurmeseSyllables } from '@myanlex/core';

const normalized = normalizeUnicode('ဦ');
const segments = segmentBurmeseSyllables(normalized.output);
```

Exports include detection, explicit encoding conversion, NFC normalization,
written-syllable segmentation, structural orthography validation, ALA-LC
transliteration and BGN/PCGN romanization, syllable/script tokenization, Burmese
numbers and Gregorian dates, and search keys. These are not spelling repair,
pronunciation, or automatic mixed-encoding repair.

Statistical word segmentation lives in a separate entry, `@myanlex/core/words`,
because it carries the myWord word data (about 7 MB unminified, about 1 MB
compressed). The main entry never loads it:

```ts
import { segmentBurmeseWords } from '@myanlex/core/words';

segmentBurmeseWords('မြန်မာနိုင်ငံ').words; // မြန်မာ | နိုင်ငံ
```

The same entry answers whether text is exactly one listed word, after NFC only
(no trimming, no Zawgyi conversion), and lists every word:

```ts
import { isKnownWord, knownWords } from '@myanlex/core/words';

isKnownWord('မြန်မာ'); // true
isKnownWord('ကျွန်တော်ကျောင်းသွားသည်'); // false: a sentence, not an entry
knownWords().length; // 93191, most frequent first
```

ESM only; declarations are included. Use a worker for substantial browser
processing. An application must deliver/cache its own assets to support offline
page loading. NFC uses the runtime's Unicode implementation; matching packages
alone do not prove equivalence across arbitrary Unicode/runtime versions.

See
[publishing and compatibility](https://github.com/mixin27/myanlex/blob/main/docs/publishing.md).
Offsets use Unicode code points and refer to the exact analyzed text.
Independent linguistic review and broader conformance evaluation remain
outstanding.

Project code is MIT licensed. Adapted components/data retain their own licenses;
redistributors must retain THIRD_PARTY_NOTICES.md and the bundled license texts.
