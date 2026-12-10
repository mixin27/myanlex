import { createMyanLexApplication } from '@myanlex/application';
import { normalizeUnicode } from '@myanlex/core';
import type { NormalizationResult } from '@myanlex/types';
import { MyanLex } from '@myanlex/sdk';
import {
  isKnownWord,
  knownWords,
  segmentBurmeseWords,
} from '@myanlex/application/words';
import type { SearchKeyResult, WordSegmentationResult } from '@myanlex/types';

const app = createMyanLexApplication();
const result: NormalizationResult = app.normalizeText({ text: 'ဦ' });
normalizeUnicode(result.output);
new MyanLex({ apiKey: 'fixture-only', baseUrl: 'https://api.invalid/v1' });
// @ts-expect-error conversion requires an explicit source and target
app.convertText({ text: 'က' });
// @ts-expect-error only the documented scheme is supported
app.transliterateText({ text: 'က', scheme: 'pronunciation' });
const words = createMyanLexApplication({ wordSegmenter: segmentBurmeseWords });
const segmented: WordSegmentationResult = words.segmentWords({ text: 'က' });
const key: SearchKeyResult = words.createSearchKey({
  text: segmented.input,
  unit: 'word',
  romanize: true,
});
words.formatNumber({ value: '12345', style: 'digits' });
words.parseDate({ text: key.key });
const known: boolean = isKnownWord(knownWords()[0] ?? '');
// @ts-expect-error the word list is read-only
knownWords().push(String(known));
// @ts-expect-error the search key unit is syllable or word
app.createSearchKey({ text: 'က', unit: 'phrase' });
