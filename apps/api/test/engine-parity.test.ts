import 'reflect-metadata';

import { createMyanLexApplication } from '@myanlex/application';
import type { MyanLexApplication } from '@myanlex/application';
import { segmentBurmeseWords } from '@myanlex/application/words';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApiApplication } from '../src/create-api-application.js';

// ADR-0030: the npm packages are the main way to use the engine, and the API
// must give exactly the same results. Every language route in the OpenAPI
// contract is listed here, so a new route fails this test until it is added.

const API_KEY = 'engine-parity-key';
const text = 'ရန်ကုန်မြို့ ၀န်ကြီး Café ၁၂၃ 😀';
const items = [
  { id: 'a', text },
  { id: 'b', text: 'မြန်မာနိုင်ငံ' },
  { id: 'bad', text: '\ud800' },
];

type Method = keyof MyanLexApplication;
const routes: Record<string, { method: Method; body: object }> = {
  '/text/detect': { method: 'detectText', body: { text } },
  '/text/normalize': { method: 'normalizeText', body: { text } },
  '/text/convert': {
    method: 'convertText',
    body: { text: 'ျမန္မာ', from: 'zawgyi', to: 'unicode' },
  },
  '/syllabify': { method: 'syllabifyText', body: { text } },
  '/orthography/validate': { method: 'validateOrthography', body: { text } },
  '/transliterate': {
    method: 'transliterateText',
    body: { text, scheme: 'bgn-pcgn-1970' },
  },
  '/tokenize': { method: 'tokenizeText', body: { text } },
  '/segment': { method: 'segmentWords', body: { text } },
  '/numbers/format': {
    method: 'formatNumber',
    body: { value: '-1234.5', style: 'words' },
  },
  '/numbers/parse': { method: 'parseNumber', body: { text: '၁၂,၃၄၅' } },
  '/dates/format': {
    method: 'formatDate',
    body: { date: '2026-12-04', style: 'full' },
  },
  '/dates/parse': { method: 'parseDate', body: { text: '၂၀၂၆ ဒီဇင်ဘာ ၄' } },
  '/search-keys': {
    method: 'createSearchKey',
    body: { text, unit: 'word', romanize: true },
  },
  '/batch/detect': { method: 'batchDetect', body: { items } },
  '/batch/normalize': { method: 'batchNormalize', body: { items } },
  '/batch/convert': {
    method: 'batchConvert',
    body: {
      items: items.map((item) => ({ ...item, from: 'unicode', to: 'zawgyi' })),
    },
  },
  '/batch/syllabify': { method: 'batchSyllabify', body: { items } },
  '/batch/validate': { method: 'batchValidateOrthography', body: { items } },
  '/batch/transliterate': {
    method: 'batchTransliterate',
    body: { items, scheme: 'ala-lc-2011' },
  },
  '/batch/tokenize': { method: 'batchTokenize', body: { items } },
  '/batch/segment': { method: 'batchSegmentWords', body: { items } },
  '/batch/search-keys': {
    method: 'batchSearchKeys',
    body: { items, unit: 'syllable', romanize: true },
  },
};

describe('the API gives the packaged engine’s results', () => {
  let api: NestFastifyApplication;
  const engine = createMyanLexApplication({
    wordSegmenter: segmentBurmeseWords,
  });

  beforeAll(async () => {
    api = await createApiApplication({
      apiKey: API_KEY,
      logger: false,
      serviceVersion: 'test',
    });
  });

  afterAll(async () => {
    await api.close();
  });

  it('lists every language route in the OpenAPI contract', async () => {
    const contract = (
      await api.inject({ method: 'GET', url: '/openapi.json' })
    ).json<{ paths: Record<string, Record<string, unknown>> }>();
    const languageRoutes = Object.entries(contract.paths)
      .filter(
        ([path, operations]) =>
          'post' in operations &&
          !/^\/(platform|payments|health)(\/|$)/u.test(path),
      )
      .map(([path]) => path)
      .sort();
    expect(languageRoutes).toEqual(Object.keys(routes).sort());
  });

  it.each(Object.entries(routes))('%s', async (path, { method, body }) => {
    const response = await api.inject({
      method: 'POST',
      url: `/v1${path}`,
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: body,
    });
    expect(response.statusCode).toBe(200);
    const run = engine[method] as (request: object) => unknown;
    expect(response.json()).toEqual(run.call(engine, body));
  });
});
