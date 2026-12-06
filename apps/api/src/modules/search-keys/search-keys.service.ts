import type {
  BatchResult,
  BatchSearchKeyRequest,
  MyanLexApplication,
  SearchKeyRequest,
} from '@myanlex/application';
import type { SearchKeyResult } from '@myanlex/types';
import { Inject, Injectable } from '@nestjs/common';

import { MYANLEX_APPLICATION } from '../../common/tokens.js';

@Injectable()
export class SearchKeysService {
  constructor(
    @Inject(MYANLEX_APPLICATION)
    private readonly application: MyanLexApplication,
  ) {}

  create(request: SearchKeyRequest): SearchKeyResult {
    return this.application.createSearchKey(request);
  }

  batch(request: BatchSearchKeyRequest): BatchResult<SearchKeyResult> {
    return this.application.batchSearchKeys(request);
  }
}
