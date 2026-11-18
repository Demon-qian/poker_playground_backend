import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { CardSnapshot } from '../blackjack/blackjack-round.entity.js';

export interface OpponentsSnapshot {
  /** 对手快照表示法版本号 */
  v: number;
  opponents: Array<{ botId: string; rank: number; remaining: number }>;
}

/** 跑得快对局明细（1:1 → game_record），game_record_id 直接作主键 */
@Entity('running_fast_round')
export class RunningFastRoundEntity {
  @PrimaryColumn({ name: 'game_record_id', type: 'int', unsigned: true })
  gameRecordId: number;

  @Column({ name: 'final_hand', type: 'json' })
  finalHand: CardSnapshot;

  @Column({ type: 'json' })
  opponents: OpponentsSnapshot;
}
