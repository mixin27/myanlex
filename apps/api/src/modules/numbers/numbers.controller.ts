import type { FormatNumberRequest, TextRequest } from '@myanlex/application';
import type {
  BurmeseNumberFormatResult,
  BurmeseNumberParseResult,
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
import { textRequestSchema } from '../../common/validation/text-request.schema.js';
import { ZodBodyPipe } from '../../common/validation/zod-body.pipe.js';
import { formatNumberRequestSchema } from './dto/format-number-request.schema.js';
import { NumbersService } from './numbers.service.js';

@Controller('numbers')
@RequirePermissions('api.invoke')
export class NumbersController {
  constructor(
    @Inject(NumbersService)
    private readonly numbersService: NumbersService,
  ) {}

  @Post('format')
  @HttpCode(HttpStatus.OK)
  formatNumber(
    @Body(new ZodBodyPipe(formatNumberRequestSchema))
    request: FormatNumberRequest,
  ): BurmeseNumberFormatResult {
    return this.numbersService.format(request);
  }

  @Post('parse')
  @HttpCode(HttpStatus.OK)
  parseNumber(
    @Body(new ZodBodyPipe(textRequestSchema)) request: TextRequest,
  ): BurmeseNumberParseResult {
    return this.numbersService.parse(request);
  }
}
