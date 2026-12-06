export {
  createMyanLexApplication,
  DefaultMyanLexApplication,
  type MyanLexApplicationOptions,
} from './myanlex-application.js';

/** The value and date checks the format operations apply, for request validation. */
export { isBurmeseNumberValue, isIsoCalendarDate } from '@myanlex/core';

export {
  ApplicationInputError,
  assertValidBatchInput,
  assertValidTextInput,
  DEFAULT_MAX_BATCH_ITEMS,
  DEFAULT_MAX_BATCH_UTF8_BYTES,
  DEFAULT_MAX_TEXT_CODE_POINTS,
} from './input-validation.js';

export type {
  ApplicationInputErrorCode,
  ApplicationInputErrorDetails,
  BatchItem,
  BatchItemError,
  BatchItemFailure,
  BatchItemResult,
  BatchItemSuccess,
  BatchResult,
  BatchConvertItem,
  BatchConvertRequest,
  BatchSearchKeyRequest,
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
