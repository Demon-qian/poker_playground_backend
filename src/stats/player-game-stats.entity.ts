import {
  Column,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
  Check,
} from 'typeorm';

/** 玩家游戏统计，复合主键 (player_id, game_type)，每玩家每游戏一行 */
@Check(
  'chk_stats_counts_non_negative',
  'total_games >= 0 AND win_count >= 0 AND lose_count >= 0 AND draw_count >= 0',
)
@Check(
  'chk_stats_sum_equals_total',
  'win_count + lose_count + draw_count = total_games',
)
@Entity('player_game_stats')
export class PlayerGameStatsEntity {
  @PrimaryColumn({ name: 'player_id', type: 'int', unsigned: true })
  playerId: number;

  @PrimaryColumn({ name: 'game_type', type: 'varchar', length: 20 })
  gameType: string;

  @Column({ name: 'total_games', type: 'int', unsigned: true, default: 0 })
  totalGames: number;

  @Column({ name: 'win_count', type: 'int', unsigned: true, default: 0 })
  winCount: number;

  @Column({ name: 'lose_count', type: 'int', unsigned: true, default: 0 })
  loseCount: number;

  @Column({ name: 'draw_count', type: 'int', unsigned: true, default: 0 })
  drawCount: number;

  @UpdateDateColumn({ name: 'updated_at', precision: 3 })
  updatedAt: Date;
}
