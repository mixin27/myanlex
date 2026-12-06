import {
  convertMyanmarEncoding,
  createSearchKey,
  detectMyanmarEncoding,
  formatBurmeseDate,
  formatBurmeseNumber,
  parseBurmeseDate,
  parseBurmeseNumber,
  normalizeUnicode,
  segmentBurmeseSyllables,
  SYLLABIFICATION_PROFILE,
  tokenizeText,
  transliterateMyanmar,
  validateBurmeseOrthography,
} from '@myanlex/core';
import type {
  BurmeseDateFormatResult,
  BurmeseDateParseResult,
  BurmeseNumberFormatResult,
  BurmeseNumberParseResult,
  BurmeseOrthographyValidationResult,
  MyanmarEncodingConversionResult,
  MyanmarEncodingDetectionResult,
  MyanmarTransliterationResult,
  NormalizationResult,
  SearchKeyResult,
  TextTokenizationResult,
  WordSegmentationResult,
} from '@myanlex/types';

import type {
  BatchConvertRequest,
  BatchItem,
  BatchSearchKeyRequest,
  BatchItemResult,
  BatchResult,
  BatchSyllabifyRequest,
  BatchTextRequest,
  BatchTransliterateRequest,
  ConvertTextRequest,
  FormatDateRequest,
  FormatNumberRequest,
  MyanLexApplication,
  SearchKeyRequest,
  SyllabificationResult,
  TextRequest,
  TransliterateTextRequest,
} from './contracts.js';
import {
  ApplicationInputError,
  assertValidBatchInput,
  assertValidTextInput,
  DEFAULT_MAX_BATCH_ITEMS,
  DEFAULT_MAX_BATCH_UTF8_BYTES,
  DEFAULT_MAX_TEXT_CODE_POINTS,
} from './input-validation.js';
import { validateConversionSource } from './validate-conversion-source.js';

export interface MyanLexApplicationOptions {
  /**
   * Burmese word segmentation, from `@myanlex/application/words`. Kept out of
   * the main entry because it carries about 1 MB (gzipped) of word data.
   */
  readonly wordSegmenter?: (text: string) => WordSegmentationResult;
  readonly maximumBatchItems?: number;
  readonly maximumBatchUtf8Bytes?: number;
  readonly maximumTextCodePoints?: number;
}

export class DefaultMyanLexApplication implements MyanLexApplication {
  readonly #maximumBatchItems: number;
  readonly #maximumBatchUtf8Bytes: number;
  readonly #maximumTextCodePoints: number;
  readonly #wordSegmenter:
    ((text: string) => WordSegmentationResult) | undefined;

  constructor(options: MyanLexApplicationOptions = {}) {
    const maximumTextCodePoints =
      options.maximumTextCodePoints ?? DEFAULT_MAX_TEXT_CODE_POINTS;
    const maximumBatchItems =
      options.maximumBatchItems ?? DEFAULT_MAX_BATCH_ITEMS;
    const maximumBatchUtf8Bytes =
      options.maximumBatchUtf8Bytes ?? DEFAULT_MAX_BATCH_UTF8_BYTES;

    this.#assertNonNegativeSafeInteger(
      maximumTextCodePoints,
      'maximumTextCodePoints',
    );
    this.#assertNonNegativeSafeInteger(maximumBatchItems, 'maximumBatchItems');
    this.#assertNonNegativeSafeInteger(
      maximumBatchUtf8Bytes,
      'maximumBatchUtf8Bytes',
    );

    this.#maximumTextCodePoints = maximumTextCodePoints;
    this.#maximumBatchItems = maximumBatchItems;
    this.#maximumBatchUtf8Bytes = maximumBatchUtf8Bytes;
    this.#wordSegmenter = options.wordSegmenter;
  }

  detectText({ text }: TextRequest): MyanmarEncodingDetectionResult {
    this.#assertText(text);
    return detectMyanmarEncoding(text);
  }

  normalizeText({ text }: TextRequest): NormalizationResult {
    this.#assertText(text);
    return normalizeUnicode(text);
  }

  convertText({
    text,
    from,
    to,
    validateSource = false,
  }: ConvertTextRequest): MyanmarEncodingConversionResult {
    this.#assertText(text);
    if (validateSource && from !== to) validateConversionSource(text, from);
    return convertMyanmarEncoding(text, { from, to });
  }

  syllabifyText({ text }: TextRequest): SyllabificationResult {
    this.#assertText(text);
    return {
      input: text,
      profile: SYLLABIFICATION_PROFILE,
      segments: segmentBurmeseSyllables(text),
    };
  }

  validateOrthography({
    text,
  }: TextRequest): BurmeseOrthographyValidationResult {
    this.#assertText(text);
    return validateBurmeseOrthography(text);
  }

  transliterateText({
    text,
    scheme,
  }: TransliterateTextRequest): MyanmarTransliterationResult {
    this.#assertText(text);
    return transliterateMyanmar(text, { scheme });
  }

  tokenizeText({ text }: TextRequest): TextTokenizationResult {
    this.#assertText(text);
    return tokenizeText(text);
  }

  formatNumber({
    value,
    style,
  }: FormatNumberRequest): BurmeseNumberFormatResult {
    return formatBurmeseNumber(value, { style });
  }

  parseNumber({ text }: TextRequest): BurmeseNumberParseResult {
    this.#assertText(text);
    return parseBurmeseNumber(text);
  }

  formatDate({ date, style }: FormatDateRequest): BurmeseDateFormatResult {
    return formatBurmeseDate(date, { style });
  }

  parseDate({ text }: TextRequest): BurmeseDateParseResult {
    this.#assertText(text);
    return parseBurmeseDate(text);
  }

  createSearchKey({
    text,
    from = 'unicode',
    validateSource = false,
    unit = 'syllable',
    romanize = false,
  }: SearchKeyRequest): SearchKeyResult {
    const segmentWords =
      unit === 'word' ? this.#requireWordSegmenter() : undefined;
    this.#assertText(text);
    if (validateSource && from === 'zawgyi')
      validateConversionSource(text, from);
    return createSearchKey(text, {
      from,
      unit,
      romanize,
      ...(segmentWords ? { segmentWords } : {}),
    });
  }

  segmentWords({ text }: TextRequest): WordSegmentationResult {
    const segmenter = this.#requireWordSegmenter();
    this.#assertText(text);
    return segmenter(text);
  }

  batchDetect({
    items,
  }: BatchTextRequest): BatchResult<MyanmarEncodingDetectionResult> {
    return this.#batch(items, (item) => this.detectText(item));
  }

  batchNormalize({
    items,
  }: BatchTextRequest): BatchResult<NormalizationResult> {
    return this.#batch(items, (item) => this.normalizeText(item));
  }

  batchConvert({
    items,
  }: BatchConvertRequest): BatchResult<MyanmarEncodingConversionResult> {
    return this.#batch(items, (item) => this.convertText(item));
  }

  batchSyllabify({
    items,
  }: BatchSyllabifyRequest): BatchResult<SyllabificationResult> {
    return this.#batch(items, (item) => this.syllabifyText(item));
  }

  batchValidateOrthography({
    items,
  }: BatchTextRequest): BatchResult<BurmeseOrthographyValidationResult> {
    return this.#batch(items, (item) => this.validateOrthography(item));
  }

  batchTokenize({
    items,
  }: BatchTextRequest): BatchResult<TextTokenizationResult> {
    return this.#batch(items, (item) => this.tokenizeText(item));
  }

  batchSegmentWords({
    items,
  }: BatchTextRequest): BatchResult<WordSegmentationResult> {
    // A configuration error fails the whole request, never one item.
    this.#requireWordSegmenter();
    return this.#batch(items, (item) => this.segmentWords(item));
  }

  batchSearchKeys({
    items,
    ...options
  }: BatchSearchKeyRequest): BatchResult<SearchKeyResult> {
    // A configuration error fails the whole request, never one item.
    if (options.unit === 'word') this.#requireWordSegmenter();
    return this.#batch(items, ({ text }) =>
      this.createSearchKey({ ...options, text }),
    );
  }

  batchTransliterate({
    items,
    scheme,
  }: BatchTransliterateRequest): BatchResult<MyanmarTransliterationResult> {
    return this.#batch(items, ({ text }) =>
      this.transliterateText({ text, scheme }),
    );
  }

  #requireWordSegmenter(): (text: string) => WordSegmentationResult {
    if (!this.#wordSegmenter)
      throw new Error(
        'Word segmentation is not configured: pass wordSegmenter from @myanlex/application/words.',
      );
    return this.#wordSegmenter;
  }

  /**
   * Checks the batch-wide limits, then runs `operation` on each item in
   * order. An item's input error fails only that item.
   */
  #batch<Item extends BatchItem, Result>(
    items: readonly Item[],
    operation: (item: Item) => Result,
  ): BatchResult<Result> {
    this.#assertBatch(items);
    return {
      results: items.map((item) =>
        this.#executeBatchItem(item.id, () => operation(item)),
      ),
    };
  }

  #assertText(text: string): void {
    assertValidTextInput(text, this.#maximumTextCodePoints);
  }

  #assertBatch(items: readonly BatchItem[]): void {
    assertValidBatchInput(
      items,
      this.#maximumBatchItems,
      this.#maximumBatchUtf8Bytes,
    );
  }

  #assertNonNegativeSafeInteger(value: number, name: string): void {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`${name} must be a non-negative safe integer.`);
    }
  }

  #executeBatchItem<Result>(
    id: string,
    operation: () => Result,
  ): BatchItemResult<Result> {
    try {
      return { id, success: true, result: operation() };
    } catch (error) {
      if (!(error instanceof ApplicationInputError)) throw error;

      return {
        id,
        success: false,
        error: { code: error.code, message: error.message },
      };
    }
  }
}

export function createMyanLexApplication(
  options?: MyanLexApplicationOptions,
): MyanLexApplication {
  return new DefaultMyanLexApplication(options);
}
