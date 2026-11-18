import { Column, Entity, PrimaryColumn } from 'typeorm';

export interface CardSnapshot {
  /** 手牌表示法版本号 */
  v: number;
  cards: Array<{ rank: string; suit: string }>;
}

/** 21 点对局明细（1:1 → game_record），game_record_id 直接作主键 */
@Entity('blackjack_round')
export class BlackjackRoundEntity {
  @PrimaryColumn({ name: 'game_record_id', type: 'int', unsigned: true })
  gameRecordId: number;

  @Column({ name: 'player_final_hand', type: 'json' })
  playerFinalHand: CardSnapshot;

  @Column({ name: 'dealer_final_hand', type: 'json' })
  dealerFinalHand: CardSnapshot;

  @Column({ name: 'player_final_score', type: 'smallint' })
  playerFinalScore: number;

  @Column({ name: 'dealer_final_score', type: 'smallint' })
  dealerFinalScore: number;
}
