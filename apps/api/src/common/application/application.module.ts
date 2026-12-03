import { createMyanLexApplication } from '@myanlex/application';
import { segmentBurmeseWords } from '@myanlex/application/words';
import { Global, Module } from '@nestjs/common';

import { MYANLEX_APPLICATION } from '../tokens.js';

// Decode the word data at startup (about 130 ms), not on the first request.
segmentBurmeseWords('မြန်မာ');

@Global()
@Module({
  providers: [
    {
      provide: MYANLEX_APPLICATION,
      useValue: createMyanLexApplication({
        wordSegmenter: segmentBurmeseWords,
      }),
    },
  ],
  exports: [MYANLEX_APPLICATION],
})
export class ApplicationModule {}
