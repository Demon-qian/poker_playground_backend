import type { Card } from '../../src/common/cards/types.js';

/** 造牌辅助：suit 默认黑桃 S（21 点与跑得快 spec 共用，Card 即 common/cards 类型） */
export function c(rank: Card['rank'], suit: Card['suit'] = 'S'): Card {
  return { rank, suit };
}
