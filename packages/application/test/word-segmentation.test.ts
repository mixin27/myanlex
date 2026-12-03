import { describe, expect, it } from 'vitest';
import {
  ApplicationInputError,
  createMyanLexApplication,
} from '../src/index.js';
import {
  segmentBurmeseWords,
  WORD_SEGMENTATION_PROFILE,
} from '../src/words.js';

describe('application word segmentation', () => {
  const app = createMyanLexApplication({
    wordSegmenter: segmentBurmeseWords,
    maximumTextCodePoints: 40,
  });

  it('segments through the configured segmenter', () => {
    const result = app.segmentWords({ text: 'ကျွန်တော်ကျောင်းသွားသည်' });
    expect(result.profile).toBe(WORD_SEGMENTATION_PROFILE);
    expect(result.words.map(({ text }) => text)).toEqual([
      'ကျွန်တော်',
      'ကျောင်း',
      'သွား',
      'သည်',
    ]);
  });

  it('applies the shared input policy', () => {
    expect(() => app.segmentWords({ text: 'က'.repeat(41) })).toThrow(
      ApplicationInputError,
    );
    expect(() => app.segmentWords({ text: '\ud800' })).toThrow(
      ApplicationInputError,
    );
  });

  it('refuses when no segmenter was configured', () => {
    expect(() =>
      createMyanLexApplication().segmentWords({ text: 'မြန်မာ' }),
    ).toThrow(/not configured/);
  });
});
