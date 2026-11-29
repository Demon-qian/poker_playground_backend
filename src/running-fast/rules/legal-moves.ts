import { cardKey } from '../../common/cards/card-key.js';
import { groupByRank, identifyCombo } from './combo.js';
import { canBeat } from './compare.js';
import { RANK_VALUES, STRAIGHT_MIN_LENGTH, STRAIGHT_MAX_VALUE } from './types.js';
import type { Card, Combo, SeatId, TablePlay } from './types.js';

export interface LegalMoves {
  /** 自由出牌权（开局首手，或其余两家已连续过牌） */
  isFree: boolean;
  /** 全部合法出牌组合（已按合法性过滤） */
  combos: Combo[];
  /** 是否允许过牌（拥有自由出牌权时必须出牌） */
  canPass: boolean;
}

/** 枚举手牌所有可成的牌型（每种组合各取一张代表牌） */
export function enumerateCombos(hand: Card[]): Combo[] {
  const combos: Combo[] = [];
  const groups = groupByRank(hand);
  const sortedRanks = [...groups.keys()].sort(
    (a, b) => RANK_VALUES[a] - RANK_VALUES[b],
  );

  for (const rank of sortedRanks) {
    const group = groups.get(rank)!;
    combos.push({ kind: 'single', mainValue: RANK_VALUES[rank], cards: [group[0]] });
    if (group.length >= 2) {
      combos.push({ kind: 'pair', mainValue: RANK_VALUES[rank], cards: group.slice(0, 2) });
    }
    if (group.length >= 3) {
      combos.push({ kind: 'triple', mainValue: RANK_VALUES[rank], cards: group.slice(0, 3) });
    }
    if (group.length >= 4) {
      combos.push({ kind: 'bomb', mainValue: RANK_VALUES[rank], cards: group.slice(0, 4) });
    }
  }

  // 顺子：连续点数窗口内每点取一张代表牌，长度 ≥5 且不超过 A
  const straightRanks = sortedRanks.filter((rank) => RANK_VALUES[rank] <= STRAIGHT_MAX_VALUE);
  for (let start = 0; start < straightRanks.length; start++) {
    for (let end = start + STRAIGHT_MIN_LENGTH; end <= straightRanks.length; end++) {
      const window = straightRanks.slice(start, end);
      if (RANK_VALUES[window[window.length - 1]] - RANK_VALUES[window[0]] !== window.length - 1) {
        break;
      }
      combos.push({
        kind: 'straight',
        mainValue: RANK_VALUES[window[window.length - 1]],
        cards: window.map((rank) => groups.get(rank)![0]),
      });
    }
  }

  return combos;
}

/**
 * 当前座位的合法动作：
 * - 自由出牌权（桌面无牌或最后出牌者是自己）→ 可出任意牌型，不能过
 * - 否则 → 只能出能压上家的牌型，或过牌
 */
export function legalMoves(hand: Card[], table: TablePlay | null, seat: SeatId): LegalMoves {
  const isFree = !table || table.seat === seat;
  const all = enumerateCombos(hand);
  const combos = isFree ? all : all.filter((combo) => canBeat(table.combo, combo));
  return { isFree, combos, canPass: !isFree };
}

/**
 * 校验一组牌是否为当前合法动作（用于真人出牌校验），区分失败原因：
 * 1. invalid-combo：牌型识别不合法（identifyCombo 失败）
 * 2. not-in-hand：每张牌必须真实持有（rank-suit 键，防止出手里没有的牌）
 * 3. cannot-beat：非自由出牌权时必须压过桌上牌
 * 不再与 enumerateCombos 的代表牌做精确匹配——同点数不同花色均合法
 */
export type IllegalPlayReason = 'invalid-combo' | 'not-in-hand' | 'cannot-beat';

export type LegalPlayResult =
  | { ok: true; combo: Combo }
  | { ok: false; reason: IllegalPlayReason };

export function checkLegalPlay(
  hand: Card[],
  table: TablePlay | null,
  seat: SeatId,
  cards: Card[],
): LegalPlayResult {
  const combo = identifyCombo(cards);
  if (!combo) {
    return { ok: false, reason: 'invalid-combo' };
  }
  // 按张数校验手牌归属：每张牌必须真实持有（同一张牌不能出两次）
  const handCounts = new Map<string, number>();
  for (const card of hand) {
    const key = cardKey(card);
    handCounts.set(key, (handCounts.get(key) ?? 0) + 1);
  }
  for (const card of cards) {
    const key = cardKey(card);
    const remaining = handCounts.get(key) ?? 0;
    if (remaining === 0) {
      return { ok: false, reason: 'not-in-hand' };
    }
    handCounts.set(key, remaining - 1);
  }
  const isFree = !table || table.seat === seat;
  if (isFree || canBeat(table.combo, combo)) {
    return { ok: true, combo };
  }
  return { ok: false, reason: 'cannot-beat' };
}
