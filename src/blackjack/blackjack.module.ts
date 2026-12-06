import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import {
  GameRecordModule,
  RoundDetailWriterRegistry,
} from '../game-record/index.js';
import { BlackjackRoundEntity } from './blackjack-round.entity.js';
import { BlackjackRoundWriter } from './blackjack-round.writer.js';
import { BlackjackController } from './blackjack.controller.js';
import { BlackjackService } from './blackjack.service.js';

/**
 * 21 点模块：分三层 ——
 * - controller（接口层）→ service（应用层：会话编排）→ rules/（纯函数规则层）+ writer（持久层）
 * - 依赖 AuthModule 提供登录鉴权，GameRecordModule 提供结算落库
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([BlackjackRoundEntity]),
    GameRecordModule,
    AuthModule,
  ],
  controllers: [BlackjackController],
  providers: [BlackjackRoundWriter, BlackjackService],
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
