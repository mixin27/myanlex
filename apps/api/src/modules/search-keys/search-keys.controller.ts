import type { SearchKeyRequest } from '@myanlex/application';
import type { SearchKeyResult } from '@myanlex/types';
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
import { searchKeyRequestSchema } from './dto/search-key-request.schema.js';
import { SearchKeysService } from './search-keys.service.js';

@Controller('search-keys')
@RequirePermissions('api.invoke')
export class SearchKeysController {
  constructor(
    @Inject(SearchKeysService)
    private readonly searchKeysService: SearchKeysService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  create(
    @Body(new ZodBodyPipe(searchKeyRequestSchema)) request: SearchKeyRequest,
  ): SearchKeyResult {
    return this.searchKeysService.create(request);
  }
}
