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
  MyanLexOptions,
  RequestOptions,
  TextRequest,
  ConvertRequest,
  FormatDateRequest,
  FormatNumberRequest,
  TransliterateRequest,
  SearchKeyRequest,
  SyllabificationResult,
  BatchConvertRequest,
  BatchSearchKeyRequest,
  BatchSyllabifyRequest,
  BatchTextRequest,
  BatchTransliterateRequest,
  BatchResult,
  HealthResult,
} from './contracts.js';
import { HttpTransport } from './transport.js';

export class MyanLex {
  readonly #http: HttpTransport;
  constructor(options: MyanLexOptions) {
    this.#http = new HttpTransport(options);
  }
  health(options?: RequestOptions) {
    return this.#http.request<HealthResult>('health', undefined, options);
  }
  detect(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<MyanmarEncodingDetectionResult>(
      'text/detect',
      input,
      options,
    );
  }
  normalize(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<NormalizationResult>(
      'text/normalize',
      input,
      options,
    );
  }
  convert(input: ConvertRequest, options?: RequestOptions) {
    return this.#http.request<MyanmarEncodingConversionResult>(
      'text/convert',
      input,
      options,
    );
  }
  syllabify(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<SyllabificationResult>(
      'syllabify',
      input,
      options,
    );
  }
  validateOrthography(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<BurmeseOrthographyValidationResult>(
      'orthography/validate',
      input,
      options,
    );
  }
  transliterate(input: TransliterateRequest, options?: RequestOptions) {
    return this.#http.request<MyanmarTransliterationResult>(
      'transliterate',
      input,
      options,
    );
  }
  tokenize(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<TextTokenizationResult>(
      'tokenize',
      input,
      options,
    );
  }
  /** Burmese word segmentation (POST /v1/segment). */
  segment(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<WordSegmentationResult>(
      'segment',
      input,
      options,
    );
  }
  /** Writes a number in Myanmar digits or words (POST /v1/numbers/format). */
  formatNumber(input: FormatNumberRequest, options?: RequestOptions) {
    return this.#http.request<BurmeseNumberFormatResult>(
      'numbers/format',
      input,
      options,
    );
  }
  /** Reads a Burmese number; `value` is null if it is not one (POST /v1/numbers/parse). */
  parseNumber(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<BurmeseNumberParseResult>(
      'numbers/parse',
      input,
      options,
    );
  }
  /** Writes a Gregorian date in Burmese (POST /v1/dates/format). */
  formatDate(input: FormatDateRequest, options?: RequestOptions) {
    return this.#http.request<BurmeseDateFormatResult>(
      'dates/format',
      input,
      options,
    );
  }
  /** Reads a Burmese date; `value` is null if it is not one (POST /v1/dates/parse). */
  parseDate(input: TextRequest, options?: RequestOptions) {
    return this.#http.request<BurmeseDateParseResult>(
      'dates/parse',
      input,
      options,
    );
  }
  /** Search keys and terms for indexing and matching (POST /v1/search-keys). */
  searchKey(input: SearchKeyRequest, options?: RequestOptions) {
    return this.#http.request<SearchKeyResult>('search-keys', input, options);
  }
  batchDetect(input: BatchTextRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<MyanmarEncodingDetectionResult>>(
      'batch/detect',
      input,
      options,
    );
  }
  batchNormalize(input: BatchTextRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<NormalizationResult>>(
      'batch/normalize',
      input,
      options,
    );
  }
  /** Each item carries its own `from`, `to` and `validateSource`. */
  batchConvert(input: BatchConvertRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<MyanmarEncodingConversionResult>>(
      'batch/convert',
      input,
      options,
    );
  }
  batchSyllabify(input: BatchSyllabifyRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<SyllabificationResult>>(
      'batch/syllabify',
      input,
      options,
    );
  }
  batchValidateOrthography(input: BatchTextRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<BurmeseOrthographyValidationResult>>(
      'batch/validate',
      input,
      options,
    );
  }
  batchTransliterate(
    input: BatchTransliterateRequest,
    options?: RequestOptions,
  ) {
    return this.#http.request<BatchResult<MyanmarTransliterationResult>>(
      'batch/transliterate',
      input,
      options,
    );
  }
  batchTokenize(input: BatchTextRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<TextTokenizationResult>>(
      'batch/tokenize',
      input,
      options,
    );
  }
  /** Burmese word segmentation for many texts (POST /v1/batch/segment). */
  batchSegment(input: BatchTextRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<WordSegmentationResult>>(
      'batch/segment',
      input,
      options,
    );
  }
  /** Search keys for many texts with one set of options (POST /v1/batch/search-keys). */
  batchSearchKeys(input: BatchSearchKeyRequest, options?: RequestOptions) {
    return this.#http.request<BatchResult<SearchKeyResult>>(
      'batch/search-keys',
      input,
      options,
    );
  }
}
