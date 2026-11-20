import { RANKS, SUITS } from './types.js';
import type { Card } from './types.js';

/**
 * 生成一副洗好的 52 张标准牌（不含大小王）。
 * 洗牌用 Fisher-Yates；所有游戏共用此实现，禁止各游戏自行复写。
 */
export function createShuffledDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
