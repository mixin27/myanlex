import type {
  WordSegmentationResult,
  BurmeseOrthographyValidationResult,
  BurmeseSyllableSegment,
  MyanmarConversionEncoding,
  MyanmarEncodingConversionResult,
  MyanmarEncodingDetectionResult,
  MyanmarTransliterationResult,
  MyanmarTransliterationScheme,
  NormalizationResult,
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

export interface BatchItem extends TextRequest {
  readonly id: string;
}

/** A batch whose items carry only text: one operation applied to each. */
export interface BatchTextRequest {
  readonly items: readonly BatchItem[];
}

export type BatchSyllabifyRequest = BatchTextRequest;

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
