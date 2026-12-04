import type { FormatDateRequest, TextRequest } from '@myanlex/application';
import type {
  BurmeseDateFormatResult,
  BurmeseDateParseResult,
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
import { formatDateRequestSchema } from './dto/format-date-request.schema.js';
import { DatesService } from './dates.service.js';

@Controller('dates')
@RequirePermissions('api.invoke')
export class DatesController {
  constructor(
    @Inject(DatesService)
    private readonly datesService: DatesService,
  ) {}

  @Post('format')
  @HttpCode(HttpStatus.OK)
  formatDate(
    @Body(new ZodBodyPipe(formatDateRequestSchema))
    request: FormatDateRequest,
  ): BurmeseDateFormatResult {
    return this.datesService.format(request);
  }

  @Post('parse')
  @HttpCode(HttpStatus.OK)
  parseDate(
    @Body(new ZodBodyPipe(textRequestSchema)) request: TextRequest,
  ): BurmeseDateParseResult {
    return this.datesService.parse(request);
  }
}
