import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Index('idx_record_player_type_time', ['playerId', 'gameType', 'createdAt'])
@Index('idx_record_player_time', ['playerId', 'createdAt'])
@Entity('game_record')
export class GameRecordEntity {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  /** 对局会话 ID（UUID），结算幂等键 */
  @Index({ unique: true })
  @Column({ name: 'session_id', type: 'varchar', length: 36 })
  sessionId: string;

  @Column({ name: 'game_type', type: 'varchar', length: 20 })
  gameType: string;

  @Column({ name: 'player_id', type: 'int', unsigned: true })
  playerId: number;

  @Column({ type: 'varchar', length: 20 })
  result: string;

  @Column({ name: 'started_at', type: 'datetime', precision: 3 })
  startedAt: Date;

  @Column({ name: 'ended_at', type: 'datetime', precision: 3 })
  endedAt: Date;

  @CreateDateColumn({ name: 'created_at', precision: 3 })
  createdAt: Date;
}
