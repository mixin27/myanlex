import { describe, expect, it } from 'vitest';

import { createSearchKey } from '@myanlex/core';

import {
  ApplicationInputError,
  createMyanLexApplication,
} from '../src/index.js';
import { segmentBurmeseWords } from '../src/words.js';

describe('application search keys', () => {
  const app = createMyanLexApplication({
    wordSegmenter: segmentBurmeseWords,
    maximumTextCodePoints: 40,
  });

  it('keys text with the core profile and its defaults', () => {
    const result = app.createSearchKey({ text: '၀န်ကြီး Café' });
    expect(result).toEqual(createSearchKey('၀န်ကြီး Café'));
    expect(result).toMatchObject({
      profile: 'burmese-search-keys-v1',
      from: 'unicode',
      unit: 'syllable',
      romanized: null,
    });
  });

  it('splits into words through the configured segmenter', () => {
    expect(
      app.createSearchKey({ text: 'မြန်မာ', unit: 'word', romanize: true }),
    ).toMatchObject({ key: 'မြန်မာ', romanized: 'myanma' });
  });

  it('needs a word segmenter only for the word unit', () => {
    const light = createMyanLexApplication();
    expect(light.createSearchKey({ text: 'မြန်မာ' }).key).toBe('မြန် မာ');
    expect(() =>
      light.createSearchKey({ text: 'မြန်မာ', unit: 'word' }),
    ).toThrow(/wordSegmenter/u);
    expect(() =>
      light.batchSearchKeys({ items: [{ id: 'a', text: 'က' }], unit: 'word' }),
    ).toThrow(/wordSegmenter/u);
  });

  it('converts stated Zawgyi and checks the source on request', () => {
    expect(app.createSearchKey({ text: 'ျမန္မာ', from: 'zawgyi' }).text).toBe(
      'မြန်မာ',
    );
    expect(() =>
      app.createSearchKey({
        text: 'မြန်မာနိုင်ငံ',
        from: 'zawgyi',
        validateSource: true,
      }),
    ).toThrowError(expect.objectContaining({ code: 'encoding_mismatch' }));
  });

  it('applies the shared input policy', () => {
    expect(() => app.createSearchKey({ text: 'က'.repeat(41) })).toThrow(
      ApplicationInputError,
    );
  });

  it('keys batches item for item with one set of options', () => {
    const items = [
      { id: 'a', text: 'ရန်ကုန်' },
      { id: 'b', text: 'ABC ၁၂၃' },
      { id: 'c', text: 'က'.repeat(41) },
    ];
    const { results } = app.batchSearchKeys({
      items,
      unit: 'word',
      romanize: true,
    });
    expect(results.slice(0, 2)).toEqual(
      items.slice(0, 2).map(({ id, text }) => ({
        id,
        success: true,
        result: app.createSearchKey({ text, unit: 'word', romanize: true }),
      })),
    );
    expect(results[2]).toMatchObject({
      id: 'c',
      success: false,
      error: { code: 'text_too_long' },
    });
  });
});
