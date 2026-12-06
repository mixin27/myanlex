import type {
  BatchConvertRequest,
  BatchResult,
  BatchSearchKeyRequest,
  BatchSyllabifyRequest,
  BatchTextRequest,
  BatchTransliterateRequest,
  MyanLexApplication,
  SyllabificationResult,
} from '@myanlex/application';
import type {
  BurmeseOrthographyValidationResult,
  MyanmarEncodingConversionResult,
  MyanmarEncodingDetectionResult,
  MyanmarTransliterationResult,
  NormalizationResult,
  SearchKeyResult,
  TextTokenizationResult,
  WordSegmentationResult,
} from '@myanlex/types';
import { Inject, Injectable } from '@nestjs/common';

import { MYANLEX_APPLICATION } from '../../common/tokens.js';

@Injectable()
export class BatchService {
  constructor(
    @Inject(MYANLEX_APPLICATION)
    private readonly application: MyanLexApplication,
  ) {}

  detect(
    request: BatchTextRequest,
  ): BatchResult<MyanmarEncodingDetectionResult> {
    return this.application.batchDetect(request);
  }

  normalize(request: BatchTextRequest): BatchResult<NormalizationResult> {
    return this.application.batchNormalize(request);
  }

  convert(
    request: BatchConvertRequest,
  ): BatchResult<MyanmarEncodingConversionResult> {
    return this.application.batchConvert(request);
  }

  syllabify(
    request: BatchSyllabifyRequest,
  ): BatchResult<SyllabificationResult> {
    return this.application.batchSyllabify(request);
  }

  validateOrthography(
    request: BatchTextRequest,
  ): BatchResult<BurmeseOrthographyValidationResult> {
    return this.application.batchValidateOrthography(request);
  }

  transliterate(
    request: BatchTransliterateRequest,
  ): BatchResult<MyanmarTransliterationResult> {
    return this.application.batchTransliterate(request);
  }

  tokenize(request: BatchTextRequest): BatchResult<TextTokenizationResult> {
    return this.application.batchTokenize(request);
  }

  segmentWords(request: BatchTextRequest): BatchResult<WordSegmentationResult> {
    return this.application.batchSegmentWords(request);
  }

  searchKeys(request: BatchSearchKeyRequest): BatchResult<SearchKeyResult> {
    return this.application.batchSearchKeys(request);
  }
}
