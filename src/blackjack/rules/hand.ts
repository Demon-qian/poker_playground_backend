/**
 * 21 点手牌计算（纯函数层）。
 * 约束：本目录禁止依赖 NestJS、TypeORM、数据库或网络 IO，只做纯计算，保证可独立单测。
 */

export interface Card {
  rank: 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';
  suit: 'S' | 'H' | 'D' | 'C';
}

/** 计算手牌点数：A 先按 11 计，超过 21 时逐张降为 1（软点规则） */
export function calculateHandScore(cards: Card[]): number {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.rank === 'A') {
      aces++;
      total += 11;
    } else if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

export function isBust(cards: Card[]): boolean {
  return calculateHandScore(cards) > 21;
}

/** 天牌：首两张即 21 点 */
export function isBlackjack(cards: Card[]): boolean {
  return cards.length === 2 && calculateHandScore(cards) === 21;
}
