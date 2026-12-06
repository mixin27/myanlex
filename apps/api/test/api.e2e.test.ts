import 'reflect-metadata';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApiApplication } from '../src/create-api-application.js';

const API_KEY = 'integration-test-key';

describe('MyanLex HTTP API', () => {
  let application: NestFastifyApplication;

  beforeAll(async () => {
    application = await createApiApplication({
      apiKey: API_KEY,
      logger: false,
      serviceVersion: 'test',
    });
  });

  afterAll(async () => {
    await application.close();
  });

  it('serves the public health endpoint under /v1', async () => {
    const response = await application.inject({
      method: 'GET',
      url: '/v1/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', version: 'test' });
  });

  it('serves the authoritative OpenAPI contract as JSON and YAML', async () => {
    const [jsonResponse, yamlResponse] = await Promise.all([
      application.inject({ method: 'GET', url: '/openapi.json' }),
      application.inject({ method: 'GET', url: '/openapi.yaml' }),
    ]);

    expect(jsonResponse.statusCode).toBe(200);
    expect(jsonResponse.json()).toMatchObject({
      openapi: '3.2.1',
      info: { title: 'MyanLex API' },
    });
    expect(yamlResponse.statusCode).toBe(200);
    expect(yamlResponse.body).toContain('openapi: 3.2.1');
  });

  it('serves Swagger and Scalar API documentation', async () => {
    const [swaggerResponse, scalarResponse] = await Promise.all([
      application.inject({ method: 'GET', url: '/swagger' }),
      application.inject({ method: 'GET', url: '/docs' }),
    ]);

    expect(swaggerResponse.statusCode).toBe(200);
    expect(swaggerResponse.body).toContain('Swagger UI');
    expect(scalarResponse.statusCode).toBe(200);
    expect(scalarResponse.body).toContain('MyanLex API Reference');
  });

  it('requires a bearer API key for language operations', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/tokenize',
      payload: { text: 'က' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['content-type']).toContain(
      'application/problem+json',
    );
    expect(response.json()).toMatchObject({
      type: 'about:blank',
      status: 401,
      code: 'unauthorized',
    });
  });

  const cases = [
    {
      name: 'detection',
      url: '/v1/text/detect',
      payload: { text: 'မြန်မာ' },
      expected: { encoding: 'unicode', profile: 'zawgyi-unicode-v1' },
    },
    {
      name: 'normalization',
      url: '/v1/text/normalize',
      payload: { text: 'က့်' },
      expected: { output: 'က့်', profile: 'unicode-nfc' },
    },
    {
      name: 'conversion',
      url: '/v1/text/convert',
      payload: { text: 'ျမန္မာ', from: 'zawgyi', to: 'unicode' },
      expected: { output: 'မြန်မာ', profile: 'cldr-zawgyi-v1' },
    },
    {
      name: 'syllabification',
      url: '/v1/syllabify',
      payload: { text: 'မြန်မာ' },
      expected: { profile: 'burmese-orthographic-v1' },
    },
    {
      name: 'orthography validation',
      url: '/v1/orthography/validate',
      payload: { text: 'က' },
      expected: { valid: true, profile: 'burmese-orthography-v1' },
    },
    {
      name: 'transliteration',
      url: '/v1/transliterate',
      payload: { text: 'က', scheme: 'ala-lc-2011' },
      expected: { output: 'ka', profile: 'ala-lc-2011-mapping-v1' },
    },
    {
      name: 'BGN/PCGN romanization',
      url: '/v1/transliterate',
      payload: { text: 'ရန်ကုန်', scheme: 'bgn-pcgn-1970' },
      expected: {
        output: 'yan-gôn',
        scheme: 'bgn-pcgn-1970',
        profile: 'bgn-pcgn-1970-mapping-v1',
        complete: true,
      },
    },
    {
      name: 'tokenization',
      url: '/v1/tokenize',
      payload: { text: 'Aက' },
      expected: { mixedScript: true, scripts: ['latin', 'myanmar'] },
    },
    {
      name: 'word segmentation',
      url: '/v1/segment',
      payload: { text: 'ကျွန်တော်ကျောင်းသွားသည်။' },
      expected: {
        profile: 'burmese-words-myword-v1',
        words: [
          { kind: 'word', text: 'ကျွန်တော်', start: 0, end: 9, syllables: 2 },
          { kind: 'word', text: 'ကျောင်း', start: 9, end: 16, syllables: 1 },
          { kind: 'word', text: 'သွား', start: 16, end: 20, syllables: 1 },
          { kind: 'word', text: 'သည်', start: 20, end: 23, syllables: 1 },
          {
            kind: 'punctuation',
            text: '။',
            start: 23,
            end: 24,
            syllables: 0,
          },
        ],
      },
    },
    {
      name: 'search keys',
      url: '/v1/search-keys',
      payload: { text: '၀န်ကြီး Café' },
      expected: {
        profile: 'burmese-search-keys-v1',
        from: 'unicode',
        unit: 'syllable',
        key: 'ဝန် ကြီး cafe',
        romanized: null,
        terms: [
          {
            text: '၀န်',
            start: 0,
            end: 3,
            kind: 'burmese_syllable',
            key: 'ဝန်',
          },
          {
            text: 'ကြီး',
            start: 3,
            end: 7,
            kind: 'burmese_syllable',
            key: 'ကြီး',
          },
          { text: 'Café', start: 8, end: 12, kind: 'latin_word', key: 'cafe' },
        ],
      },
    },
    {
      name: 'romanized word search keys',
      url: '/v1/search-keys',
      payload: { text: 'ရန်ကုန်', unit: 'word', romanize: true },
      expected: { unit: 'word', key: 'ရန်ကုန်', romanized: 'yangon' },
    },
    {
      name: 'number formatting',
      url: '/v1/numbers/format',
      payload: { value: '12345', style: 'words' },
      expected: {
        value: '12345',
        style: 'words',
        profile: 'burmese-numbers-v1',
        output: 'တစ်သောင်းနှစ်ထောင့်သုံးရာ့လေးဆယ်ငါး',
      },
    },
    {
      name: 'number parsing',
      url: '/v1/numbers/parse',
      payload: { text: '၁၂,၃၄၅' },
      expected: {
        input: '၁၂,၃၄၅',
        profile: 'burmese-numbers-v1',
        value: '12345',
        form: 'digits',
      },
    },
    {
      name: 'date formatting',
      url: '/v1/dates/format',
      payload: { date: '2026-12-04', style: 'full' },
      expected: {
        date: '2026-12-04',
        style: 'full',
        profile: 'burmese-gregorian-dates-v1',
        output: '၂၀၂၆ ဒီဇင်ဘာ ၄၊ သောကြာ',
      },
    },
    {
      name: 'date parsing',
      url: '/v1/dates/parse',
      payload: { text: '၂၀၂၆ ဒီဇင်ဘာ ၄' },
      expected: {
        input: '၂၀၂၆ ဒီဇင်ဘာ ၄',
        profile: 'burmese-gregorian-dates-v1',
        value: '2026-12-04',
      },
    },
  ] as const;

  it.each(cases)('implements $name', async ({ url, payload, expected }) => {
    const response = await application.inject({
      method: 'POST',
      url,
      headers: { authorization: `Bearer ${API_KEY}` },
      payload,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject(expected);
  });

  it.each([
    ['/v1/numbers/format', { value: '1.50', style: 'words' }],
    ['/v1/numbers/format', { value: '1'.repeat(19), style: 'digits' }],
    ['/v1/numbers/format', { value: 12345, style: 'words' }],
    ['/v1/numbers/format', { value: '1', style: 'ordinal' }],
    ['/v1/dates/format', { date: '2026-02-30', style: 'long' }],
    ['/v1/dates/format', { date: '2026-12-04', style: 'iso' }],
    ['/v1/search-keys', { text: 'က', unit: 'phrase' }],
    ['/v1/search-keys', { text: 'က', from: 'auto' }],
    ['/v1/search-keys', { text: 'က', romanize: 'yes' }],
    [
      '/v1/batch/search-keys',
      { items: [{ id: 'a', text: 'က', unit: 'word' }] },
    ],
  ])('refuses an invalid %s request', async (url, payload) => {
    const response = await application.inject({
      method: 'POST',
      url,
      headers: { authorization: `Bearer ${API_KEY}` },
      payload,
    });
    expect(response.statusCode).toBe(400);
  });

  it('reports text that is not a number or date as null', async () => {
    for (const url of ['/v1/numbers/parse', '/v1/dates/parse']) {
      const response = await application.inject({
        method: 'POST',
        url,
        headers: { authorization: `Bearer ${API_KEY}` },
        payload: { text: 'မြန်မာ' },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ value: null });
    }
  });

  it('rejects unknown request properties', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/tokenize',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { text: 'က', normalize: true },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      status: 400,
      code: 'invalid_request',
    });
  });

  // Strong/ambiguous samples from corpus/encoding/detection-v1.json.
  it.each([
    {
      text: 'အပြည်ပြည်ဆိုင်ရာ / ေၾကညာစာတမ္း',
      from: 'unicode',
      to: 'zawgyi',
      code: 'encoding_mixed',
    },
    {
      text: 'အပြည်ပြည်ဆိုင်ရာ / ေၾကညာစာတမ္း',
      from: 'zawgyi',
      to: 'unicode',
      code: 'encoding_mixed',
    },
    {
      text: 'အပြည်ပြည်ဆိုင်ရာ',
      from: 'zawgyi',
      to: 'unicode',
      code: 'encoding_mismatch',
    },
    {
      text: 'ေၾကညာစာတမ္း',
      from: 'unicode',
      to: 'zawgyi',
      code: 'encoding_mismatch',
    },
    { text: '၊။', from: 'zawgyi', to: 'unicode', code: 'encoding_uncertain' },
  ])(
    'rejects guarded conversion with $code ($from)',
    async ({ code, ...input }) => {
      const response = await application.inject({
        method: 'POST',
        url: '/v1/text/convert',
        headers: { authorization: `Bearer ${API_KEY}` },
        payload: { ...input, validateSource: true },
      });
      expect(response.statusCode).toBe(400);
      expect(response.headers['content-type']).toContain(
        'application/problem+json',
      );
      expect(response.json()).toMatchObject({ code, status: 400 });
      expect(response.json()).not.toHaveProperty('output');
      expect(response.json()).not.toHaveProperty('input');
    },
  );

  it('accepts matching evidence and rejects non-boolean validation flags', async () => {
    for (const validateSource of [true, 'true']) {
      const response = await application.inject({
        method: 'POST',
        url: '/v1/text/convert',
        headers: { authorization: `Bearer ${API_KEY}` },
        payload: {
          text: 'ေၾကညာစာတမ္း',
          from: 'zawgyi',
          to: 'unicode',
          validateSource,
        },
      });
      expect(response.statusCode).toBe(validateSource === true ? 200 : 400);
      if (validateSource === true)
        expect(response.json().output).toBe('ကြေညာစာတမ်း');
    }
  });

  it('maps malformed JSON to a bad-request problem', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/tokenize',
      headers: {
        authorization: `Bearer ${API_KEY}`,
        'content-type': 'application/json',
      },
      payload: '{"text":',
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain(
      'application/problem+json',
    );
    expect(response.json()).toMatchObject({
      status: 400,
      code: 'invalid_request',
    });
  });

  it('maps the code-point input limit to an RFC 9457 problem', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/text/normalize',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { text: 'က'.repeat(100_001) },
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({
      status: 413,
      code: 'text_too_long',
    });
  });

  it('processes syllabification batches in order', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/batch/syllabify',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: {
        items: [
          { id: 'first', text: 'မြန်မာ' },
          { id: 'second', text: 'က' },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      results: [
        { id: 'first', success: true, result: { input: 'မြန်မာ' } },
        { id: 'second', success: true, result: { input: 'က' } },
      ],
    });
  });

  const batchRoutes: Record<string, string> = {
    '/v1/text/detect': '/v1/batch/detect',
    '/v1/text/normalize': '/v1/batch/normalize',
    '/v1/text/convert': '/v1/batch/convert',
    '/v1/syllabify': '/v1/batch/syllabify',
    '/v1/orthography/validate': '/v1/batch/validate',
    '/v1/tokenize': '/v1/batch/tokenize',
    '/v1/segment': '/v1/batch/segment',
  };

  it.each(cases.filter(({ url }) => url in batchRoutes))(
    'batches $name with the single route’s result per item',
    async ({ url, payload }) => {
      const single = await application.inject({
        method: 'POST',
        url,
        headers: { authorization: `Bearer ${API_KEY}` },
        payload,
      });
      const response = await application.inject({
        method: 'POST',
        url: batchRoutes[url]!,
        headers: { authorization: `Bearer ${API_KEY}` },
        payload: {
          items: [
            { id: 'one', ...payload },
            { id: 'bad', ...payload, text: '\ud800' },
          ],
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        results: [
          { id: 'one', success: true, result: single.json() },
          {
            id: 'bad',
            success: false,
            error: {
              code: 'invalid_unicode',
              message: expect.any(String),
            },
          },
        ],
      });
    },
  );

  it('batches search keys with one set of options for every item', async () => {
    const options = { unit: 'word', romanize: true } as const;
    const single = await application.inject({
      method: 'POST',
      url: '/v1/search-keys',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { text: 'ရန်ကုန်မြို့', ...options },
    });
    const response = await application.inject({
      method: 'POST',
      url: '/v1/batch/search-keys',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: {
        items: [
          { id: 'one', text: 'ရန်ကုန်မြို့' },
          { id: 'bad', text: '\ud800' },
        ],
        ...options,
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      results: [
        { id: 'one', success: true, result: single.json() },
        {
          id: 'bad',
          success: false,
          error: { code: 'invalid_unicode', message: expect.any(String) },
        },
      ],
    });
  });

  it('rejects a conversion batch item without a direction', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/batch/convert',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { items: [{ id: 'a', text: 'က', from: 'zawgyi' }] },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'invalid_request' });
  });

  it('isolates batch item failures', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/batch/transliterate',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: {
        scheme: 'ala-lc-2011',
        items: [
          { id: 'too-long', text: 'က'.repeat(100_001) },
          { id: 'valid', text: 'က' },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      results: [
        {
          id: 'too-long',
          success: false,
          error: { code: 'text_too_long' },
        },
        { id: 'valid', success: true, result: { output: 'ka' } },
      ],
    });
  });

  it('rejects batches above the 1,000-item limit', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/batch/syllabify',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: {
        items: Array.from({ length: 1_001 }, (_, index) => ({
          id: String(index),
          text: '',
        })),
      },
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({
      status: 413,
      code: 'batch_too_many_items',
    });
  });

  it('rejects more than 1,000,000 UTF-8 bytes of batch text', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/batch/syllabify',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: {
        items: [{ id: 'large', text: 'a'.repeat(1_000_001) }],
      },
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({
      status: 413,
      code: 'batch_too_large',
    });
  });

  it('rejects HTTP bodies above one mebibyte', async () => {
    const response = await application.inject({
      method: 'POST',
      url: '/v1/tokenize',
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { text: 'a'.repeat(1_048_576) },
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({
      status: 413,
      code: 'payload_too_large',
    });
  });

  it('rate limits authenticated operations but not health checks', async () => {
    const limited = await createApiApplication({
      apiKey: 'rate-limit-test-key',
      logger: false,
      rateLimitMaxRequests: 2,
      rateLimitWindowMs: 60_000,
      serviceVersion: 'test',
    });

    try {
      await limited.inject({ method: 'GET', url: '/v1/health' });
      await limited.inject({ method: 'GET', url: '/v1/health' });

      const first = await limited.inject({
        method: 'POST',
        url: '/v1/tokenize',
        headers: { authorization: 'Bearer rate-limit-test-key' },
        payload: { text: 'က' },
      });
      const second = await limited.inject({
        method: 'POST',
        url: '/v1/tokenize',
        headers: { authorization: 'Bearer rate-limit-test-key' },
        payload: { text: 'ခ' },
      });
      const limitedResponse = await limited.inject({
        method: 'POST',
        url: '/v1/tokenize',
        headers: { authorization: 'Bearer rate-limit-test-key' },
        payload: { text: 'ဂ' },
      });

      expect(first.statusCode).toBe(200);
      expect(first.headers['ratelimit-limit']).toBe('2');
      expect(second.headers['ratelimit-remaining']).toBe('0');
      expect(limitedResponse.statusCode).toBe(429);
      expect(limitedResponse.headers['retry-after']).toBe('60');
      expect(limitedResponse.json()).toMatchObject({
        status: 429,
        code: 'rate_limited',
      });
    } finally {
      await limited.close();
    }
  });
});
