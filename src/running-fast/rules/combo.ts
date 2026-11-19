import { RANK_VALUES, STRAIGHT_MAX_VALUE } from './types.js';
import type { Card, Combo, ComboKind, Rank } from './types.js';

const PAIR_SIZE = 2;
const TRIPLE_SIZE = 3;
const BOMB_SIZE = 4;

function isSameRank(cards: Card[]): boolean {
  return cards.every((card) => card.rank === cards[0].rank);
}

function areConsecutiveDistinct(values: number[]): boolean {
  for (let i = 1; i < values.length; i++) {
    if (values[i] - values[i - 1] !== 1) {
      return false;
    }
  }
  return true;
}

/**
 * 牌型识别：给定一组牌，识别为合法牌型；不合法返回 null。
 * - 1 张 → 单张；2 张同点 → 对子；3 张同点 → 三张；4 张同点 → 炸弹
 * - ≥5 张：点数互不相同且连续，且全部 ≤ A（2 不参与顺子）→ 顺子
 */
export function identifyCombo(cards: Card[]): Combo | null {
  if (cards.length === 0) {
    return null;
  }
  if (cards.length === 1) {
    return { kind: 'single', mainValue: RANK_VALUES[cards[0].rank], cards };
  }
  if (cards.length === PAIR_SIZE || cards.length === TRIPLE_SIZE || cards.length === BOMB_SIZE) {
    if (!isSameRank(cards)) {
      return null;
    }
    const kind: ComboKind =
      cards.length === PAIR_SIZE ? 'pair' : cards.length === TRIPLE_SIZE ? 'triple' : 'bomb';
    return { kind, mainValue: RANK_VALUES[cards[0].rank], cards };
  }

  const values = cards.map((card) => RANK_VALUES[card.rank]).sort((a, b) => a - b);
  const isDistinct = values.every((value, index) => index === 0 || values[index - 1] !== value);
  if (!isDistinct || !areConsecutiveDistinct(values) || values[values.length - 1] > STRAIGHT_MAX_VALUE) {
    return null;
  }
  return { kind: 'straight', mainValue: values[values.length - 1], cards };
}

/** 手牌按点数分组：rank → 该点数的牌（发牌已按点数排序，组内保持花色顺序） */
export function groupByRank(hand: Card[]): Map<Rank, Card[]> {
  const groups = new Map<Rank, Card[]>();
  for (const card of hand) {
    const group = groups.get(card.rank);
    if (group) {
      group.push(card);
    } else {
      groups.set(card.rank, [card]);
    }
  }
  return groups;
}
