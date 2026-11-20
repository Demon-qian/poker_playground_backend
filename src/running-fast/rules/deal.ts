import { createShuffledDeck } from '../../common/cards/deck.js';
import { RANK_VALUES } from './types.js';
import type { Card, SeatId } from './types.js';

export interface DealResult {
  hands: Record<SeatId, Card[]>;
  /** 弃置不参与对局的 4 张 */
  discarded: Card[];
}

const HAND_SIZE = 16;

/** 发牌：洗牌（公共实现）后每人 16 张（按点数升序排列便于展示），弃 4 张 */
export function dealHands(): DealResult {
  const deck = createShuffledDeck();
  const hands: Record<SeatId, Card[]> = {
    player: deck.slice(0, HAND_SIZE),
    'bot-1': deck.slice(HAND_SIZE, HAND_SIZE * 2),
    'bot-2': deck.slice(HAND_SIZE * 2, HAND_SIZE * 3),
  };
  const discarded = deck.slice(HAND_SIZE * 3);
  for (const hand of Object.values(hands)) {
    hand.sort((a, b) => RANK_VALUES[a.rank] - RANK_VALUES[b.rank]);
  }
  return { hands, discarded };
}
