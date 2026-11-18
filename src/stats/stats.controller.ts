import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { StatsService } from './stats.service.js';

@Controller('stats')
@UseGuards(JwtAuthGuard)
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Get()
  getStats(
    @CurrentUser() user: AuthUser,
    @Query('game_type') gameType?: string,
  ): Promise<unknown> {
    if (gameType) {
      return this.statsService.getGameStats(user.id, gameType);
    }
    return this.statsService.getStats(user.id);
  }
}
