import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import {
  GameRecordModule,
  RoundDetailWriterRegistry,
} from '../game-record/index.js';
import { RunningFastRoundEntity } from './running-fast-round.entity.js';
import { RunningFastRoundWriter } from './running-fast-round.writer.js';
import { RunningFastController } from './running-fast.controller.js';
import { RunningFastService } from './running-fast.service.js';

/**
 * 跑得快模块：分三层 ——
 * - controller（接口层）→ service（应用层：三人回合编排）→ rules/（纯函数规则层）+ writer（持久层）
 * - 依赖 AuthModule 提供登录鉴权，GameRecordModule 提供结算落库
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([RunningFastRoundEntity]),
    GameRecordModule,
    AuthModule,
  ],
  controllers: [RunningFastController],
  providers: [RunningFastRoundWriter, RunningFastService],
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
