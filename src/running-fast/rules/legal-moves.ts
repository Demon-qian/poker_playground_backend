import { cardKey } from '../../common/cards/card-key.js';
import { groupByRank, identifyCombo } from './combo.js';
import { canBeat } from './compare.js';
import {
  PAIR_STRAIGHT_MIN_GROUPS,
  PLANE_MIN_GROUPS,
  RANK_VALUES,
  STRAIGHT_MIN_LENGTH,
  STRAIGHT_MAX_VALUE,
} from './types.js';
import type { Card, Combo, SeatId, TablePlay } from './types.js';

export interface LegalMoves {
  /** 自由出牌权（开局首手，或其余两家已连续过牌） */
  isFree: boolean;
  /** 全部合法出牌组合（已按合法性过滤） */
  combos: Combo[];
  /** 是否允许过牌（拥有自由出牌权时必须出牌） */
  canPass: boolean;
}

/**
 * 枚举手牌所有可成的牌型（二期 P3 定稿「枚举代表性规则」：每种牌型只枚举一个代表组合——
 * 主体取最低可用连续序列，带牌按点数从小到大取前 n 张合规牌，同点按花色顺序；
 * 避免花色排列枚举导致组合爆炸）。
 */
export function enumerateCombos(hand: Card[]): Combo[] {
  const combos: Combo[] = [];
  const groups = groupByRank(hand);
  const sortedRanks = [...groups.keys()].sort(
    (a, b) => RANK_VALUES[a] - RANK_VALUES[b],
  );

  for (const rank of sortedRanks) {
    const group = groups.get(rank)!;
    combos.push({
      kind: 'single',
      mainValue: RANK_VALUES[rank],
      cards: [group[0]],
    });
    if (group.length >= 2) {
      combos.push({
        kind: 'pair',
        mainValue: RANK_VALUES[rank],
        cards: group.slice(0, 2),
      });
    }
    if (group.length >= 3) {
      combos.push({
        kind: 'triple',
        mainValue: RANK_VALUES[rank],
        cards: group.slice(0, 3),
      });
    }
    if (group.length >= 4) {
      combos.push({
        kind: 'bomb',
        mainValue: RANK_VALUES[rank],
        cards: group.slice(0, 4),
      });
    }
  }

  // 连续序列可用的 rank（≤A，2 不参与）
  const seqRanks = sortedRanks.filter(
    (rank) => RANK_VALUES[rank] <= STRAIGHT_MAX_VALUE,
  );

  // 顺子：连续点数窗口内每点取一张代表牌，长度 ≥5 且不超过 A
  for (let start = 0; start < seqRanks.length; start++) {
    for (let end = start + STRAIGHT_MIN_LENGTH; end <= seqRanks.length; end++) {
      const window = seqRanks.slice(start, end);
      if (
        RANK_VALUES[window[window.length - 1]] - RANK_VALUES[window[0]] !==
        window.length - 1
      ) {
        break;
      }
      combos.push({
        kind: 'straight',
        mainValue: RANK_VALUES[window[window.length - 1]],
        cards: window.map((rank) => groups.get(rank)![0]),
      });
    }
  }

  // 连对（二期 P3）：连续 ≥3 对窗口，每点取前 2 张代表牌
  const pairRanks = seqRanks.filter(
    (rank) => (groups.get(rank)?.length ?? 0) >= 2,
  );
  for (let start = 0; start < pairRanks.length; start++) {
    for (
      let end = start + PAIR_STRAIGHT_MIN_GROUPS;
      end <= pairRanks.length;
      end++
    ) {
      const window = pairRanks.slice(start, end);
      if (
        RANK_VALUES[window[window.length - 1]] - RANK_VALUES[window[0]] !==
        window.length - 1
      ) {
        break;
      }
      combos.push({
        kind: 'pair-straight',
        mainValue: RANK_VALUES[window[window.length - 1]],
        cards: window.flatMap((rank) => groups.get(rank)!.slice(0, 2)),
      });
    }
  }

  // 飞机不带（二期 P3）：连续 ≥2 组三张窗口，每点取前 3 张代表牌
  const tripleRanks = seqRanks.filter(
    (rank) => (groups.get(rank)?.length ?? 0) >= 3,
  );
  for (let start = 0; start < tripleRanks.length; start++) {
    for (let end = start + PLANE_MIN_GROUPS; end <= tripleRanks.length; end++) {
      const window = tripleRanks.slice(start, end);
      if (
        RANK_VALUES[window[window.length - 1]] - RANK_VALUES[window[0]] !==
        window.length - 1
      ) {
        break;
      }
      combos.push({
        kind: 'plane',
        mainValue: RANK_VALUES[window[window.length - 1]],
        cards: window.flatMap((rank) => groups.get(rank)!.slice(0, 3)),
      });
    }
  }

  // 三带一 / 三带二 / 飞机带单（二期 P3）：每个主体配一个代表带牌组合
  // （带牌按点数从小到大、同点按花色顺序取，来自主体以外的组；
  //   带牌候选排除构成炸弹的 rank——bot 不拆炸弹，真人识别不受限，见 docs/rules.md）
  for (const tripleRank of tripleRanks) {
    const mainValue = RANK_VALUES[tripleRank];
    const mainCards = groups.get(tripleRank)!.slice(0, 3);
    // 三带一：带点数最小的非主体单张（排除炸弹 rank）
    const singleDonor = sortedRanks.find(
      (rank) =>
        rank !== tripleRank &&
        (groups.get(rank)?.length ?? 0) >= 1 &&
        (groups.get(rank)?.length ?? 0) < 4,
    );
    if (singleDonor) {
      combos.push({
        kind: 'trio-single',
        mainValue,
        cards: [...mainCards, groups.get(singleDonor)![0]],
      });
    }
    // 三带二：带点数最小的非主体对子（排除炸弹 rank）
    const pairDonor = sortedRanks.find(
      (rank) =>
        rank !== tripleRank &&
        (groups.get(rank)?.length ?? 0) >= 2 &&
        (groups.get(rank)?.length ?? 0) < 4,
    );
    if (pairDonor) {
      combos.push({
        kind: 'trio-pair',
        mainValue,
        cards: [...mainCards, ...groups.get(pairDonor)!.slice(0, 2)],
      });
    }
  }

  // 飞机带单（二期 P3）：连续 ≥2 组三张为主体窗口；带牌按「点数升序、同点花色顺序」
  // 展平主体以外的候选牌取前 n 张（允许同点 2 张带牌；排除炸弹 rank）
  for (let start = 0; start < tripleRanks.length; start++) {
    for (let end = start + PLANE_MIN_GROUPS; end <= tripleRanks.length; end++) {
      const window = tripleRanks.slice(start, end);
      if (
        RANK_VALUES[window[window.length - 1]] - RANK_VALUES[window[0]] !==
        window.length - 1
      ) {
        break;
      }
      const windowSet = new Set(window);
      const candidates: Card[] = [];
      for (const rank of sortedRanks) {
        if (windowSet.has(rank) || (groups.get(rank)?.length ?? 0) >= 4) {
          continue;
        }
        // 带牌之间同点最多 2 张（细则约束）：每 rank 最多贡献 2 张候选
        candidates.push(...groups.get(rank)!.slice(0, 2));
      }
      const kickers = candidates.slice(0, window.length);
      if (kickers.length === window.length) {
        combos.push({
          kind: 'plane-single',
          mainValue: RANK_VALUES[window[window.length - 1]],
          cards: [
            ...window.flatMap((rank) => groups.get(rank)!.slice(0, 3)),
            ...kickers,
          ],
        });
      }
    }
  }

  return combos;
}

/**
 * 当前座位的合法动作：
 * - 自由出牌权（桌面无牌或最后出牌者是自己）→ 可出任意牌型，不能过
 * - 否则 → 只能出能压上家的牌型，或过牌
 */
export function legalMoves(
  hand: Card[],
  table: TablePlay | null,
  seat: SeatId,
): LegalMoves {
  const isFree = !table || table.seat === seat;
  const all = enumerateCombos(hand);
  const combos = isFree
    ? all
    : all.filter((combo) => canBeat(table.combo, combo));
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
  { ok: true; combo: Combo } | { ok: false; reason: IllegalPlayReason };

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
