import type { MyanLexApplication, TextRequest } from '@myanlex/application';
import type { WordSegmentationResult } from '@myanlex/types';
import { Inject, Injectable } from '@nestjs/common';

import { MYANLEX_APPLICATION } from '../../common/tokens.js';

@Injectable()
export class SegmentService {
  constructor(
    @Inject(MYANLEX_APPLICATION)
    private readonly application: MyanLexApplication,
  ) {}

  execute(request: TextRequest): WordSegmentationResult {
    return this.application.segmentWords(request);
  }
}
