import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GameRecordModule, RoundDetailWriterRegistry } from '../game-record/index.js';
import { BlackjackRoundEntity } from './blackjack-round.entity.js';
import { BlackjackRoundWriter } from './blackjack-round.writer.js';

/** 数据层就绪模块：21 点对局逻辑（会话/规则）在后续阶段实现 */
@Module({
  imports: [TypeOrmModule.forFeature([BlackjackRoundEntity]), GameRecordModule],
  providers: [BlackjackRoundWriter],
})
export class BlackjackModule implements OnModuleInit {
  constructor(
    private readonly writerRegistry: RoundDetailWriterRegistry,
    private readonly blackjackRoundWriter: BlackjackRoundWriter,
  ) {}

  onModuleInit(): void {
    this.writerRegistry.register(this.blackjackRoundWriter);
  }
}
