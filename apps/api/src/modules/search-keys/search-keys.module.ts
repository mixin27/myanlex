import { Module } from '@nestjs/common';

import { SearchKeysController } from './search-keys.controller.js';
import { SearchKeysService } from './search-keys.service.js';

@Module({
  controllers: [SearchKeysController],
  providers: [SearchKeysService],
})
export class SearchKeysModule {}
