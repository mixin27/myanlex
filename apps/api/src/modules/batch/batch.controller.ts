import type {
  BatchConvertRequest,
  BatchResult,
  BatchSearchKeyRequest,
  BatchSyllabifyRequest,
  BatchTextRequest,
  BatchTransliterateRequest,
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
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
} from '@nestjs/common';

import { RequirePermissions } from '../../common/auth/require-permissions.decorator.js';
import { ZodBodyPipe } from '../../common/validation/zod-body.pipe.js';
import { BatchService } from './batch.service.js';
import {
  batchConvertRequestSchema,
  batchSearchKeyRequestSchema,
  batchSyllabifyRequestSchema,
  batchTextRequestSchema,
  batchTransliterateRequestSchema,
} from './dto/batch-request.schema.js';

@Controller('batch')
@RequirePermissions('api.invoke')
export class BatchController {
  constructor(
    @Inject(BatchService) private readonly batchService: BatchService,
  ) {}

  @Post('detect')
  @HttpCode(HttpStatus.OK)
  detect(
    @Body(new ZodBodyPipe(batchTextRequestSchema)) request: BatchTextRequest,
  ): BatchResult<MyanmarEncodingDetectionResult> {
    return this.batchService.detect(request);
  }

  @Post('normalize')
  @HttpCode(HttpStatus.OK)
  normalize(
    @Body(new ZodBodyPipe(batchTextRequestSchema)) request: BatchTextRequest,
  ): BatchResult<NormalizationResult> {
    return this.batchService.normalize(request);
  }

  @Post('convert')
  @HttpCode(HttpStatus.OK)
  convert(
    @Body(new ZodBodyPipe(batchConvertRequestSchema))
    request: BatchConvertRequest,
  ): BatchResult<MyanmarEncodingConversionResult> {
    return this.batchService.convert(request);
  }

  @Post('syllabify')
  @HttpCode(HttpStatus.OK)
  syllabify(
    @Body(new ZodBodyPipe(batchSyllabifyRequestSchema))
    request: BatchSyllabifyRequest,
  ): BatchResult<SyllabificationResult> {
    return this.batchService.syllabify(request);
  }

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  validateOrthography(
    @Body(new ZodBodyPipe(batchTextRequestSchema)) request: BatchTextRequest,
  ): BatchResult<BurmeseOrthographyValidationResult> {
    return this.batchService.validateOrthography(request);
  }

  @Post('transliterate')
  @HttpCode(HttpStatus.OK)
  transliterate(
    @Body(new ZodBodyPipe(batchTransliterateRequestSchema))
    request: BatchTransliterateRequest,
  ): BatchResult<MyanmarTransliterationResult> {
    return this.batchService.transliterate(request);
  }

  @Post('tokenize')
  @HttpCode(HttpStatus.OK)
  tokenize(
    @Body(new ZodBodyPipe(batchTextRequestSchema)) request: BatchTextRequest,
  ): BatchResult<TextTokenizationResult> {
    return this.batchService.tokenize(request);
  }

  @Post('segment')
  @HttpCode(HttpStatus.OK)
  segment(
    @Body(new ZodBodyPipe(batchTextRequestSchema)) request: BatchTextRequest,
  ): BatchResult<WordSegmentationResult> {
    return this.batchService.segmentWords(request);
  }

  @Post('search-keys')
  @HttpCode(HttpStatus.OK)
  searchKeys(
    @Body(new ZodBodyPipe(batchSearchKeyRequestSchema))
    request: BatchSearchKeyRequest,
  ): BatchResult<SearchKeyResult> {
    return this.batchService.searchKeys(request);
  }
}
