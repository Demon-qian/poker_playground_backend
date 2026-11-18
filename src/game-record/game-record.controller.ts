import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { GameRecordService } from './game-record.service.js';

@Controller('game-records')
@UseGuards(JwtAuthGuard)
export class GameRecordController {
  constructor(private readonly gameRecordService: GameRecordService) {}

  @Get()
  async listHistory(
    @CurrentUser() user: AuthUser,
    @Query('game_type') gameType?: string,
    @Query('before_id') beforeId?: string,
    @Query('limit') limit?: string,
  ) {
    const page = await this.gameRecordService.listHistory(user.id, {
      gameType: gameType || undefined,
      beforeId: beforeId ? Number(beforeId) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    return { items: page.items, next_cursor: page.nextCursor };
  }
}
