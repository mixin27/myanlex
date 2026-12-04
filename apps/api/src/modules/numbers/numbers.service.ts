import type {
  FormatNumberRequest,
  MyanLexApplication,
  TextRequest,
} from '@myanlex/application';
import type {
  BurmeseNumberFormatResult,
  BurmeseNumberParseResult,
} from '@myanlex/types';
import { Inject, Injectable } from '@nestjs/common';

import { MYANLEX_APPLICATION } from '../../common/tokens.js';

@Injectable()
export class NumbersService {
  constructor(
    @Inject(MYANLEX_APPLICATION)
    private readonly application: MyanLexApplication,
  ) {}

  format(request: FormatNumberRequest): BurmeseNumberFormatResult {
    return this.application.formatNumber(request);
  }

  parse(request: TextRequest): BurmeseNumberParseResult {
    return this.application.parseNumber(request);
  }
}
