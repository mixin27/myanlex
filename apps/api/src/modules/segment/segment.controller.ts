import type { TextRequest } from '@myanlex/application';
import type { WordSegmentationResult } from '@myanlex/types';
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
import { SegmentService } from './segment.service.js';

@Controller('segment')
@RequirePermissions('api.invoke')
export class SegmentController {
  constructor(
    @Inject(SegmentService)
    private readonly segmentService: SegmentService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  segmentWords(
    @Body(new ZodBodyPipe(textRequestSchema)) request: TextRequest,
  ): WordSegmentationResult {
    return this.segmentService.execute(request);
  }
}
