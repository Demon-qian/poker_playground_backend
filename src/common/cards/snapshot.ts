import type { Card } from './types.js';

/** 手牌快照版本号（schema_version）：手牌表示法变更时递增 */
export const CARD_SNAPSHOT_VERSION = 1;

/** 手牌 JSON 快照（落库格式），v 为手牌表示法版本号（schema_version） */
export interface CardSnapshot {
  v: number;
  cards: Array<Pick<Card, 'rank' | 'suit'>>;
}

/** 手牌 → JSON 快照（唯一实现，各游戏明细共用） */
export function toSnapshot(cards: readonly Card[]): CardSnapshot {
  return {
    v: CARD_SNAPSHOT_VERSION,
    cards: cards.map((card) => ({ rank: card.rank, suit: card.suit })),
  };
}
