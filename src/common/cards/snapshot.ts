import type { Card } from './types.js';

/** 手牌 JSON 快照（落库格式），v 为手牌表示法版本号（schema_version） */
export interface CardSnapshot {
  v: number;
  cards: Array<{ rank: string; suit: string }>;
}

/** 手牌 → JSON 快照（唯一实现，各游戏明细共用） */
export function toSnapshot(cards: readonly Card[]): CardSnapshot {
  return {
    v: 1,
    cards: cards.map((card) => ({ rank: card.rank, suit: card.suit })),
  };
}
