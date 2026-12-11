import type {
  BurmeseDateFormatResult,
  BurmeseDateParseResult,
  BurmeseDateStyle,
  BurmeseNumberFormatResult,
  BurmeseNumberParseResult,
  BurmeseNumberStyle,
  WordSegmentationResult,
  BurmeseOrthographyValidationResult,
  BurmeseSyllableSegment,
  MyanmarConversionEncoding,
  MyanmarEncodingConversionResult,
  MyanmarEncodingDetectionResult,
  MyanmarTransliterationResult,
  MyanmarTransliterationScheme,
  NormalizationResult,
  SearchKeyOptions,
  SearchKeyResult,
  TextTokenizationResult,
} from '@myanlex/types';

export interface TextRequest {
  readonly text: string;
}

export interface ConvertTextRequest extends TextRequest {
  readonly validateSource?: boolean;
  readonly from: MyanmarConversionEncoding;
  readonly to: MyanmarConversionEncoding;
}

export interface TransliterateTextRequest extends TextRequest {
  readonly scheme: MyanmarTransliterationScheme;
}

/** A number to write: a decimal string (`-1234.5`), see `BurmeseNumberValue`. */
export interface FormatNumberRequest {
  readonly value: string;
  readonly style: BurmeseNumberStyle;
}

/** A date to write: ISO 8601 `YYYY-MM-DD`, years 0001 to 9999. */
export interface FormatDateRequest {
  readonly date: string;
  readonly style: BurmeseDateStyle;
}

/**
 * Text to key for search (`burmese-search-keys-v2`). With `from: "zawgyi"`,
 * `validateSource` checks the source before converting, as `convertText` does.
 */
export interface SearchKeyRequest extends TextRequest, SearchKeyOptions {
  readonly validateSource?: boolean;
}

export interface BatchItem extends TextRequest {
  readonly id: string;
}

/** A batch whose items carry only text: one operation applied to each. */
export interface BatchTextRequest {
  readonly items: readonly BatchItem[];
}

export type BatchSyllabifyRequest = BatchTextRequest;

/** One set of search key options for every item. */
export interface BatchSearchKeyRequest
  extends BatchTextRequest, SearchKeyOptions {
  readonly validateSource?: boolean;
}

/** A conversion item carries its own direction and source check. */
export interface BatchConvertItem extends BatchItem {
  readonly validateSource?: boolean;
  readonly from: MyanmarConversionEncoding;
  readonly to: MyanmarConversionEncoding;
}

export interface BatchConvertRequest {
  readonly items: readonly BatchConvertItem[];
}

export interface BatchTransliterateRequest {
  readonly items: readonly BatchItem[];
  readonly scheme: MyanmarTransliterationScheme;
}

export interface SyllabificationResult {
  readonly input: string;
  readonly profile: 'burmese-orthographic-v1';
  readonly segments: readonly BurmeseSyllableSegment[];
}

export interface BatchItemError {
  readonly code: ApplicationInputErrorCode;
  readonly message: string;
}

export interface BatchItemSuccess<Result> {
  readonly id: string;
  readonly success: true;
  readonly result: Result;
}

export interface BatchItemFailure {
  readonly id: string;
  readonly success: false;
  readonly error: BatchItemError;
}

export type BatchItemResult<Result> =
  BatchItemSuccess<Result> | BatchItemFailure;

export interface BatchResult<Result> {
  readonly results: readonly BatchItemResult<Result>[];
}

export interface MyanLexApplication {
  detectText(request: TextRequest): MyanmarEncodingDetectionResult;
  normalizeText(request: TextRequest): NormalizationResult;
  convertText(request: ConvertTextRequest): MyanmarEncodingConversionResult;
  syllabifyText(request: TextRequest): SyllabificationResult;
  validateOrthography(request: TextRequest): BurmeseOrthographyValidationResult;
  transliterateText(
    request: TransliterateTextRequest,
  ): MyanmarTransliterationResult;
  tokenizeText(request: TextRequest): TextTokenizationResult;
  /**
   * Burmese word segmentation. Only when the application was created with a
   * `wordSegmenter` (from `@myanlex/application/words`), which carries the
   * word data; otherwise it throws.
   */
  segmentWords(request: TextRequest): WordSegmentationResult;
  /**
   * Writes a number in Myanmar digits or words. Throws `RangeError` for a
   * value that is not a canonical decimal string within the profile's limits.
   */
  formatNumber(request: FormatNumberRequest): BurmeseNumberFormatResult;
  /** Reads a Burmese number; `value` is `null` when the text is not one. */
  parseNumber(request: TextRequest): BurmeseNumberParseResult;
  /** Writes a date in Burmese. Throws `RangeError` for an invalid date. */
  formatDate(request: FormatDateRequest): BurmeseDateFormatResult;
  /** Reads a Burmese date; `value` is `null` when the text is not one. */
  parseDate(request: TextRequest): BurmeseDateParseResult;
  /**
   * Search keys and terms. `unit: "word"` needs a configured `wordSegmenter`,
   * like `segmentWords`.
   */
  createSearchKey(request: SearchKeyRequest): SearchKeyResult;
  batchDetect(
    request: BatchTextRequest,
  ): BatchResult<MyanmarEncodingDetectionResult>;
  batchNormalize(request: BatchTextRequest): BatchResult<NormalizationResult>;
  batchConvert(
    request: BatchConvertRequest,
  ): BatchResult<MyanmarEncodingConversionResult>;
  batchSyllabify(
    request: BatchSyllabifyRequest,
  ): BatchResult<SyllabificationResult>;
  batchValidateOrthography(
    request: BatchTextRequest,
  ): BatchResult<BurmeseOrthographyValidationResult>;
  batchTransliterate(
    request: BatchTransliterateRequest,
  ): BatchResult<MyanmarTransliterationResult>;
  batchTokenize(request: BatchTextRequest): BatchResult<TextTokenizationResult>;
  /** Like `segmentWords`: only when a `wordSegmenter` was configured. */
  batchSegmentWords(
    request: BatchTextRequest,
  ): BatchResult<WordSegmentationResult>;
  batchSearchKeys(request: BatchSearchKeyRequest): BatchResult<SearchKeyResult>;
}

export type ApplicationInputErrorCode =
  | 'encoding_mixed'
  | 'encoding_mismatch'
  | 'encoding_uncertain'
  | 'batch_empty'
  | 'batch_too_large'
  | 'batch_too_many_items'
  | 'invalid_unicode'
  | 'text_too_long';

export interface ApplicationInputErrorDetails {
  readonly actualCodePoints?: number;
  readonly actualItems?: number;
  readonly actualUtf8Bytes?: number;
  readonly maximumCodePoints?: number;
  readonly maximumItems?: number;
  readonly maximumUtf8Bytes?: number;
}
