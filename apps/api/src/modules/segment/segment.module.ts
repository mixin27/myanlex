import { Module } from '@nestjs/common';

import { SegmentController } from './segment.controller.js';
import { SegmentService } from './segment.service.js';

@Module({
  controllers: [SegmentController],
  providers: [SegmentService],
})
export class SegmentModule {}
