import { describe, expect, it } from 'vitest';
import { cardKey } from '../src/common/cards/card-key.js';
import { createShuffledDeck } from '../src/common/cards/deck.js';
import {
  CARD_SNAPSHOT_VERSION,
  toSnapshot,
} from '../src/common/cards/snapshot.js';
import {
  isCard,
  isRank,
  isSuit,
  RANKS,
  SUITS,
} from '../src/common/cards/types.js';

describe('createShuffledDeck', () => {
  it('52 张、RANKS × SUITS 全覆盖且无重复', () => {
    const deck = createShuffledDeck();
    expect(deck).toHaveLength(52);
    const keys = new Set(deck.map(cardKey));
    expect(keys.size).toBe(52);
    expect([...keys].sort()).toEqual(
      SUITS.flatMap((suit) => RANKS.map((rank) => `${rank}-${suit}`)).sort(),
    );
  });
});

describe('cardKey', () => {
  it('rank-suit 唯一键：不同牌不同键，同点异花键不同', () => {
    expect(cardKey({ rank: 'A', suit: 'S' })).toBe('A-S');
    expect(cardKey({ rank: '10', suit: 'H' })).toBe('10-H');
    expect(cardKey({ rank: '8', suit: 'S' })).not.toBe(
      cardKey({ rank: '8', suit: 'H' }),
    );
  });
});

describe('toSnapshot / CARD_SNAPSHOT_VERSION', () => {
  it('快照版本为导出常量，cards 只含 rank/suit', () => {
    const snapshot = toSnapshot([
      { rank: 'A', suit: 'S' },
      { rank: '10', suit: 'H' },
    ]);
    expect(snapshot.v).toBe(CARD_SNAPSHOT_VERSION);
    expect(snapshot.cards).toEqual([
      { rank: 'A', suit: 'S' },
      { rank: '10', suit: 'H' },
    ]);
    expect(Object.keys(snapshot.cards[0]).sort()).toEqual(['rank', 'suit']);
  });

  it('空手牌快照为空数组', () => {
    expect(toSnapshot([])).toEqual({ v: CARD_SNAPSHOT_VERSION, cards: [] });
  });
});

describe('isRank / isSuit / isCard 类型守卫', () => {
  it('合法值通过，非法值拒绝', () => {
    expect(isRank('A')).toBe(true);
    expect(isRank('10')).toBe(true);
    expect(isRank('x')).toBe(false);
    expect(isRank(1)).toBe(false);

    expect(isSuit('S')).toBe(true);
    expect(isSuit('X')).toBe(false);

    expect(isCard({ rank: 'A', suit: 'S' })).toBe(true);
    expect(isCard({ rank: 'X', suit: 'S' })).toBe(false);
    expect(isCard({ rank: 'A', suit: 'X' })).toBe(false);
    expect(isCard(null)).toBe(false);
    expect(isCard('A-S')).toBe(false);
  });
});
