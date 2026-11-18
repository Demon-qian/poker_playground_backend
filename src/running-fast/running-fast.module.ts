import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GameRecordModule, RoundDetailWriterRegistry } from '../game-record/index.js';
import { RunningFastRoundEntity } from './running-fast-round.entity.js';
import { RunningFastRoundWriter } from './running-fast-round.writer.js';

/** 数据层就绪模块：跑得快对局逻辑（会话/规则）依赖 rules.md 定稿，后续实现 */
@Module({
  imports: [TypeOrmModule.forFeature([RunningFastRoundEntity]), GameRecordModule],
  providers: [RunningFastRoundWriter],
})
export class RunningFastModule implements OnModuleInit {
  constructor(
    private readonly writerRegistry: RoundDetailWriterRegistry,
    private readonly runningFastRoundWriter: RunningFastRoundWriter,
  ) {}

  onModuleInit(): void {
    this.writerRegistry.register(this.runningFastRoundWriter);
  }
}
