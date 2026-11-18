import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { GameRecordEntity } from './game-record.entity.js';
import { GameRecordController } from './game-record.controller.js';
import { GameRecordService } from './game-record.service.js';
import { RoundDetailWriterRegistry } from './round-detail-writer.js';

@Module({
  imports: [TypeOrmModule.forFeature([GameRecordEntity]), AuthModule],
  controllers: [GameRecordController],
  providers: [GameRecordService, RoundDetailWriterRegistry],
  exports: [GameRecordService, RoundDetailWriterRegistry],
})
export class GameRecordModule {}
