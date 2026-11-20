import type { Card } from './types.js';

/** 一张牌的唯一键（点数-花色）：手牌归属校验、去重、快照比对共用 */
export function cardKey(card: Card): string {
  return `${card.rank}-${card.suit}`;
}
