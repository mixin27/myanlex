import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';
import { syncBuiltinESMExports } from 'node:module';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import process from 'node:process';
import { localSuite, wordSuite } from './local-suite.mjs';

let networkCalls = 0;
const denied = () => {
  networkCalls++;
  throw new Error('Network denied in package test');
};
globalThis.fetch = denied;
http.request =
  http.get =
  https.request =
  https.get =
  net.connect =
  net.createConnection =
    denied;
syncBuiltinESMExports();
const directory = realpathSync(fileURLToPath(new URL('./', import.meta.url)));
for (const name of ['types', 'core', 'application', 'sdk']) {
  const module = fileURLToPath(import.meta.resolve('@myanlex/' + name));
  assert.ok(
    realpathSync(module).startsWith(directory + '/node_modules/'),
    'Workspace resolution leak',
  );
}
const application = await import('@myanlex/application');
const core = await import('@myanlex/core');
const { MyanLex, MyanLexRequestError } = await import('@myanlex/sdk');
const results = localSuite(application, core);
const expected = JSON.parse(
  readFileSync(new URL('./expected.json', import.meta.url), 'utf8'),
);
assert.deepEqual(results, expected.local);
assert.throws(
  () => application.createMyanLexApplication().segmentWords({ text: 'က' }),
  /wordSegmenter/u,
  'Word segmentation must need the separate word entry',
);
const words = await import('@myanlex/application/words');
const coreWords = await import('@myanlex/core/words');
assert.equal(words.segmentBurmeseWords, coreWords.segmentBurmeseWords);
assert.equal(words.isKnownWord, coreWords.isKnownWord);
assert.equal(words.knownWords, coreWords.knownWords);
const wordResults = wordSuite(application, words);
assert.deepEqual(wordResults, expected.words);
assert.equal(networkCalls, 0, 'Local engine attempted network access');
assert.equal(results.results[9].error, 'encoding_uncertain');
assert.equal(results.results[10].error, 'invalid_unicode');
assert.equal(results.results[11].error, 'text_too_long');
assert.equal(results.results[7].result.results[1].success, false);
assert.equal(results.results[8].result.results[1].success, false);
assert.equal(results.results[12].result.changed, true);
assert.equal(results.results[13].result.changed, true);
// Batch detect, normalize, validate and tokenize: the lone surrogate fails.
for (const index of [14, 15, 16, 17])
  assert.equal(results.results[index].result.results[1].success, false);
assert.deepEqual(
  results.results[18].result.results.map((item) => item.success),
  [true, false],
);
// Answers from the corpora, not from the code under test.
const value = (index) => results.results[index].result;
assert.equal(value(19).output, 'တစ်'); // numbers format-words-1
assert.equal(value(20).value, '7'); // numbers parse-digits-grouped-7
assert.equal(value(21).output, '၂၀၂၆ ဒီဇင်ဘာ ၄၊ သောကြာ'); // dates format-full-2026-12-04
assert.equal(value(22).value, '2026-12-04'); // dates parse-full-2026-12-04
assert.equal(value(23).output, 'yan-gôn'); // bgn-pcgn-1970 word-yangon
assert.equal(value(24).key, 'ဝန်'); // search keys zero-before-final-is-wa
assert.deepEqual(
  value(25).results.map((item) => item.success),
  [true, false],
);
const wordTexts = (result) => result.words.map(({ text }) => text);
// Word segmentation country-name and place-names.
assert.deepEqual(wordTexts(wordResults.results[0].result), [
  'မြန်မာ',
  'နိုင်ငံ',
]);
const wordBatch = wordResults.results[1].result.results;
assert.deepEqual(wordTexts(wordBatch[0].result), ['ရန်ကုန်', 'မြို့']);
assert.equal(wordBatch[1].success, false);
// Word list lookup: corpus answers and the documented list size.
assert.deepEqual(wordResults.lookup, [true, true, false, false, true]);
assert.equal(wordResults.knownWords, words.MYWORD_V1_STATS.unigramsKept);
// Search keys romanized-word.
assert.equal(wordResults.results[2].result.romanized, 'myanma');
await assert.rejects(
  new MyanLex({
    apiKey: 'fixture-only',
    baseUrl: 'https://api.invalid/v1',
  }).normalize({ text: 'က' }),
  MyanLexRequestError,
);
assert.equal(
  networkCalls,
  1,
  'HTTP SDK must fail explicitly without local fallback or retry',
);
process.stdout.write(
  'Installed ESM/types, every local and batch operation, the word entry, limits and explicit SDK failure passed.\n',
);
