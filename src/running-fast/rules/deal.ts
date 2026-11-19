import { RANK_VALUES } from './types.js';
import type { Card, Rank, SeatId } from './types.js';

export interface DealResult {
  hands: Record<SeatId, Card[]>;
  /** 弃置不参与对局的 4 张 */
  discarded: Card[];
}

const RANKS: Rank[] = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const SUITS = ['S', 'H', 'D', 'C'] as const;
const HAND_SIZE = 16;

/** 生成一副洗好的 52 张牌（不含大小王） */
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

/** 发牌：每人 16 张（按点数升序排列便于展示），弃 4 张 */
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
