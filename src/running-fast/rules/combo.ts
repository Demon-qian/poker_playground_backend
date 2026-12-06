import {
  PAIR_STRAIGHT_MIN_GROUPS,
  PLANE_MIN_GROUPS,
  RANK_VALUES,
  STRAIGHT_MAX_VALUE,
  STRAIGHT_MIN_LENGTH,
} from './types.js';
import type { Card, Combo, Rank } from './types.js';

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
 * 牌型识别（二期 P3 定稿细则：docs/rules.md「二期扩展牌型细则」，互斥优先级）：
 * 识别以提交整组为单位，**必须全量消耗每一张牌**；从上到下取第一个成立的解释。
 * 1. 炸弹（4 张同点）
 * 2. 飞机带单 / 飞机不带（最长连续三张序列 + 剩余牌恰好满足带牌约束；不回退更短序列）
 * 3. 连对（≥3 对连续，每点恰好 2 张，≤A）
 * 4. 三带二 / 三带一（3 张同点主体 + 异点带牌）
 * 5. 顺子（≥5 张连续 distinct，≤A）
 * 6. 对子 / 单张 / 三张（2/3 张同点）
 */
export function identifyCombo(cards: Card[]): Combo | null {
  if (cards.length === 0) {
    return null;
  }
  if (cards.length === 1) {
    return { kind: 'single', mainValue: RANK_VALUES[cards[0].rank], cards };
  }
  if (cards.length === PAIR_SIZE || cards.length === TRIPLE_SIZE) {
    if (!isSameRank(cards)) {
      return null;
    }
    return {
      kind: cards.length === PAIR_SIZE ? 'pair' : 'triple',
      mainValue: RANK_VALUES[cards[0].rank],
      cards,
    };
  }
  if (cards.length === BOMB_SIZE && isSameRank(cards)) {
    // 识别优先级 1：4 张同点必判炸弹（高于三带一）
    return { kind: 'bomb', mainValue: RANK_VALUES[cards[0].rank], cards };
  }

  const values = cards
    .map((card) => RANK_VALUES[card.rank])
    .sort((a, b) => a - b);

  // 飞机带单 / 飞机不带（优先级 2，高于连对）：最长连续三张序列 + 剩余恰好满足带牌
  const plane = tryPlane(cards);
  if (plane) {
    return plane;
  }

  // 连对（优先级 3）：每点恰好 2 张、连续、≤A
  const pairStraight = tryPairStraight(cards);
  if (pairStraight) {
    return pairStraight;
  }

  // 三带二（优先级 4）：5 张 = 3 同点 + 2 同点（异点）
  if (cards.length === 5) {
    const groups = countByRank(cards);
    const tripleRank = [...groups.entries()].find(
      ([, count]) => count === TRIPLE_SIZE,
    );
    const pairRank = [...groups.entries()].find(
      ([rank, count]) => count === PAIR_SIZE && rank !== tripleRank?.[0],
    );
    if (tripleRank && pairRank) {
      return {
        kind: 'trio-pair',
        mainValue: RANK_VALUES[tripleRank[0]],
        cards,
      };
    }
  }

  // 三带一（优先级 4）：4 张 = 3 同点 + 1 异点（4 张同点已在炸弹分支）
  if (cards.length === 4) {
    const groups = countByRank(cards);
    const tripleRank = [...groups.entries()].find(
      ([, count]) => count === TRIPLE_SIZE,
    );
    if (tripleRank) {
      return {
        kind: 'trio-single',
        mainValue: RANK_VALUES[tripleRank[0]],
        cards,
      };
    }
    // 4 张非同点且无三带一：不可能是任何牌型（顺子最少 5 张），直接失败
    return null;
  }

  // 顺子（优先级 5）：≥5 张 distinct 连续 ≤A
  const isDistinct = values.every(
    (value, index) => index === 0 || values[index - 1] !== value,
  );
  if (
    cards.length >= STRAIGHT_MIN_LENGTH &&
    isDistinct &&
    areConsecutiveDistinct(values) &&
    values[values.length - 1] <= STRAIGHT_MAX_VALUE
  ) {
    return { kind: 'straight', mainValue: values[values.length - 1], cards };
  }

  return null;
}

/** rank → 出现次数 */
function countByRank(cards: Card[]): Map<Rank, number> {
  const counts = new Map<Rank, number>();
  for (const card of cards) {
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  }
  return counts;
}

/**
 * 飞机识别（优先级 2）：在「点数出现 ≥3 次」的 rank 中找**最长**连续段（n≥PLANE_MIN_GROUPS，≤A），
 * 主体 = 每点取 3 张，剩余牌必须恰好满足带牌（不带：剩余 0；带单：剩余 = n），
 * 且带牌不得与主体同点。**不回退更短序列**：最长段失败即整个飞机解释失败。
 */
function tryPlane(cards: Card[]): Combo | null {
  if (cards.length < PLANE_MIN_GROUPS * TRIPLE_SIZE) {
    return null; // 飞机不带最少 6 张（n=2）
  }
  const counts = countByRank(cards);
  // 候选 rank：出现 ≥3 次，且在连续序列范围（≤A，2 不参与）
  const tripleRanks = [...counts.entries()]
    .filter(
      ([rank, count]) =>
        count >= TRIPLE_SIZE && RANK_VALUES[rank] <= STRAIGHT_MAX_VALUE,
    )
    .map(([rank]) => RANK_VALUES[rank])
    .sort((a, b) => a - b);
  if (tripleRanks.length < PLANE_MIN_GROUPS) {
    return null;
  }

  // 最长连续三张段（并列时取主点最低的一段，与枚举代表规则「主体取最低可用连续序列」一致）
  let bestStart = -1;
  let bestLength = 0;
  let start = 0;
  for (let i = 1; i <= tripleRanks.length; i++) {
    const broken =
      i === tripleRanks.length || tripleRanks[i] - tripleRanks[i - 1] !== 1;
    if (broken) {
      const length = i - start;
      if (length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
      start = i;
    }
  }
  if (bestLength < PLANE_MIN_GROUPS) {
    return null;
  }
  const seqValues = tripleRanks.slice(bestStart, bestStart + bestLength);
  const mainValue = seqValues[seqValues.length - 1];

  // 主体：每点取 3 张（花色无关，保留提交原牌）
  const mainCards: Card[] = [];
  for (const value of seqValues) {
    const rank = rankByValue(value, cards);
    mainCards.push(
      ...cards.filter((card) => card.rank === rank).slice(0, TRIPLE_SIZE),
    );
  }
  const remaining = cards.filter((card) => !mainCards.includes(card));

  // 剩余为空 → 飞机不带
  if (remaining.length === 0) {
    return { kind: 'plane', mainValue, cards };
  }
  // 剩余恰好 n 张 → 飞机带单，带牌约束（定稿细则）：
  // ①带牌不得与主体同点；②带牌之间同点最多 2 张（任一点数 ≥3 张判非法，含 4 张）
  const mainRankSet = new Set(
    seqValues.map((value) => rankByValue(value, cards)),
  );
  const tripleCount = bestLength;
  const remainingCounts = countByRank(remaining);
  if (
    remaining.length === tripleCount &&
    remaining.every((card) => !mainRankSet.has(card.rank)) &&
    [...remainingCounts.values()].every((count) => count < TRIPLE_SIZE)
  ) {
    return { kind: 'plane-single', mainValue, cards };
  }
  // 剩余不满足带牌约束（与主体同点 / 带牌内 ≥3 张同点 / 数量不符）→ 识别失败，不回退更短序列
  return null;
}

/** 按权重反查 rank（同一权重唯一对应一个 rank） */
function rankByValue(value: number, cards: Card[]): Rank {
  for (const card of cards) {
    if (RANK_VALUES[card.rank] === value) {
      return card.rank;
    }
  }
  throw new Error(`权重 ${value} 无对应点数`);
}

/** 连对识别（优先级 3）：每点恰好 2 张、连续、n≥PAIR_STRAIGHT_MIN_GROUPS、≤A */
function tryPairStraight(cards: Card[]): Combo | null {
  if (cards.length < PAIR_STRAIGHT_MIN_GROUPS * PAIR_SIZE) {
    return null;
  }
  const counts = countByRank(cards);
  const ranks = [...counts.entries()].filter(([rank, count]) => {
    return count === PAIR_SIZE && RANK_VALUES[rank] <= STRAIGHT_MAX_VALUE;
  });
  if (ranks.length !== counts.size) {
    return null; // 有非「恰好 2 张」的点 → 不是连对（全量消耗要求）
  }
  const pairValues = ranks
    .map(([rank]) => RANK_VALUES[rank])
    .sort((a, b) => a - b);
  const groups = Math.floor(cards.length / PAIR_SIZE);
  if (
    groups >= PAIR_STRAIGHT_MIN_GROUPS &&
    pairValues.length === groups &&
    areConsecutiveDistinct(pairValues)
  ) {
    return {
      kind: 'pair-straight',
      mainValue: pairValues[pairValues.length - 1],
      cards,
    };
  }
  return null;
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
