# Third-party notices for @myanlex/core

## Google Myanmar Tools Zawgyi detector and converter

The compiled package includes an adapted detector, trained model, conversion
engine, and CLDR-derived generated rules from
[google/myanmar-tools](https://github.com/google/myanmar-tools), version 1.2.0.

Copyright 2017 Google LLC.

Licensed under the Apache License, Version 2.0. You may obtain a copy of the
license at <https://www.apache.org/licenses/LICENSE-2.0>. The full text is
bundled in `licenses/Apache-2.0.txt`.

## Unicode Character Database

The compiled package includes a range table derived from Unicode 17.0.0
`emoji-data.txt`, published by Unicode, Inc.

Copyright © 1991-2025 Unicode, Inc. All rights reserved. Distributed under the
[Unicode License v3](https://www.unicode.org/license.txt). The full license text
retrieved from that official URL on 2026-09-30 is bundled in
`licenses/Unicode-3.0.txt`; the data's original copyright notice above is
retained.

## Unicode CLDR locale data

The compiled package includes Burmese (`my`) locale data from the Unicode Common
Locale Data Repository (CLDR), release 49: the number spellout rules
(`common/rbnf/my.xml`), and the Gregorian month and weekday names and date
patterns (`common/main/my.xml`, with inherited values from
`common/main/root.xml`), in `dist/numbers/burmese-numbers.js` and
`dist/dates/burmese-gregorian-dates.js`.

Copyright © 2001–2026 Unicode, Inc. Distributed under the
[Unicode License v3](https://www.unicode.org/license.txt); the full text is
bundled in `licenses/Unicode-3.0.txt`.

## myWord word dictionaries

The `words` entry point (`dist/segmentation/myword-v1-data.js`) includes word
data generated from the unigram and bigram word dictionaries of
[myWord](https://github.com/ye-kyaw-thu/myWord) (`dict_ver1`, commit
`cae7aa9d38c6283356dc2afc599c62416e8107d1`), filtered and pruned by
`scripts/build-word-data.ts`.

Copyright (c) 2021 Ye Kyaw Thu. Licensed under the MIT License; the full text is
bundled in `licenses/MIT-myWord.txt`.
