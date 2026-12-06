import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlayerGameStatsEntity } from './player-game-stats.entity.js';

export interface GameStatsView {
  game_type: string;
  total_games: number;
  win_count: number;
  lose_count: number;
  draw_count: number;
  win_rate: number;
}

@Injectable()
export class StatsService {
  constructor(
    @InjectRepository(PlayerGameStatsEntity)
    private readonly statsRepository: Repository<PlayerGameStatsEntity>,
  ) {}

  async getStats(playerId: number): Promise<GameStatsView[]> {
    const rows = await this.statsRepository.find({ where: { playerId } });
    return rows.map((row) => ({
      game_type: row.gameType,
      total_games: row.totalGames,
      win_count: row.winCount,
      lose_count: row.loseCount,
      draw_count: row.drawCount,
      win_rate:
        row.totalGames === 0
          ? 0
          : Number((row.winCount / row.totalGames).toFixed(4)),
    }));
  }

  async getGameStats(
    playerId: number,
    gameType: string,
  ): Promise<GameStatsView> {
    const rows = await this.getStats(playerId);
    const row = rows.find((r) => r.game_type === gameType);
    if (!row) {
      throw new NotFoundException(`暂无 ${gameType} 的统计数据`);
    }
    return row;
  }
}
