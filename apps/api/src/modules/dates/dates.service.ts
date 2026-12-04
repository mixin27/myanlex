import type {
  FormatDateRequest,
  MyanLexApplication,
  TextRequest,
} from '@myanlex/application';
import type {
  BurmeseDateFormatResult,
  BurmeseDateParseResult,
} from '@myanlex/types';
import { Inject, Injectable } from '@nestjs/common';

import { MYANLEX_APPLICATION } from '../../common/tokens.js';

@Injectable()
export class DatesService {
  constructor(
    @Inject(MYANLEX_APPLICATION)
    private readonly application: MyanLexApplication,
  ) {}

  format(request: FormatDateRequest): BurmeseDateFormatResult {
    return this.application.formatDate(request);
  }

  parse(request: TextRequest): BurmeseDateParseResult {
    return this.application.parseDate(request);
  }
}
