import type {
  BurmeseDateStyle,
  BurmeseNumberStyle,
  BurmeseSyllableSegment,
  MyanmarConversionEncoding,
  MyanmarTransliterationScheme,
  SearchKeyOptions,
} from '@myanlex/types';

export interface TextRequest {
  readonly text: string;
}
export interface ConvertRequest extends TextRequest {
  readonly validateSource?: boolean;
  readonly from: MyanmarConversionEncoding;
  readonly to: MyanmarConversionEncoding;
}
export interface TransliterateRequest extends TextRequest {
  readonly scheme: MyanmarTransliterationScheme;
}
/** A decimal string (`-1234.5`); at most 18 integer and 18 fraction digits. */
export interface FormatNumberRequest {
  readonly value: string;
  readonly style: BurmeseNumberStyle;
}
/** An ISO 8601 date (`2026-12-04`), from 0001-01-01 to 9999-12-31. */
export interface FormatDateRequest {
  readonly date: string;
  readonly style: BurmeseDateStyle;
}
/** Text to key for search; key documents and queries with the same options. */
export interface SearchKeyRequest extends TextRequest, SearchKeyOptions {
  /** With `from: "zawgyi"`, check the source first, as `convert` does. */
  readonly validateSource?: boolean;
}
export interface BatchItem extends TextRequest {
  readonly id: string;
}
/** A batch of texts for one operation (detect, normalize, syllabify, ...). */
export interface BatchTextRequest {
  readonly items: readonly BatchItem[];
}
export type BatchSyllabifyRequest = BatchTextRequest;
export interface BatchConvertItem extends ConvertRequest {
  readonly id: string;
}
export interface BatchConvertRequest {
  readonly items: readonly BatchConvertItem[];
}
/** One set of search key options for every item. */
export interface BatchSearchKeyRequest
  extends BatchTextRequest, SearchKeyOptions {
  readonly validateSource?: boolean;
}
export interface BatchTransliterateRequest extends BatchTextRequest {
  readonly scheme: MyanmarTransliterationScheme;
}
export interface SyllabificationResult {
  readonly input: string;
  readonly profile: 'burmese-orthographic-v1';
  readonly segments: readonly BurmeseSyllableSegment[];
}
export type BatchItemResult<T> =
  | { readonly id: string; readonly success: true; readonly result: T }
  | {
      readonly id: string;
      readonly success: false;
      readonly error: { readonly code: string; readonly message: string };
    };
export interface BatchResult<T> {
  readonly results: readonly BatchItemResult<T>[];
}
export interface HealthResult {
  readonly status: 'ok';
  readonly version: string;
}

export interface RequestOptions {
  readonly signal?: AbortSignal;
}
export type FetchTransport = (
  url: string,
  init: RequestInit,
) => Promise<Response>;
export interface MyanLexOptions {
  readonly apiKey: string;
  /** Versioned API root, e.g. http://localhost:3001/v1. */
  readonly baseUrl?: string;
  /** Deadline includes reading the response body. Default: 30 seconds. */
  readonly timeoutMs?: number;
  readonly fetch?: FetchTransport;
}

export interface ApiProblem {
  readonly type?: string;
  readonly title?: string;
  readonly status?: number;
  readonly code?: string;
  readonly detail?: string;
  readonly instance?: string;
  readonly requestId?: string;
}
