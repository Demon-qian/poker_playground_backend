import { legalMoves } from './legal-moves.js';
import { KIND_ORDER } from './types.js';
import type { Card, Combo, SeatId, TablePlay } from './types.js';

function pickSmallest(combos: Combo[]): Combo {
  return [...combos].sort((a, b) => {
    if (a.mainValue !== b.mainValue) {
      return a.mainValue - b.mainValue;
    }
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  })[0];
}

/**
 * 电脑贪心策略（纯函数）：返回要出的组合，null 表示过牌。
 * - 自由出牌权：出主点最小的非炸弹牌型；只剩炸弹时出炸弹
 * - 被压时：出能压上家的最小牌型（优先非炸弹），压不起则过
 */
export function botChoosePlay(
  hand: Card[],
  table: TablePlay | null,
  seat: SeatId,
): Combo | null {
  const { isFree, combos } = legalMoves(hand, table, seat);
  if (combos.length === 0) {
    return null;
  }
  const normal = combos.filter((combo) => combo.kind !== 'bomb');
  // 自由出牌权必须出牌：没有普通牌型时才动炸弹
  if (isFree && normal.length === 0) {
    return pickSmallest(combos);
  }
  if (normal.length > 0) {
    return pickSmallest(normal);
  }
  // 被压且只剩炸弹可压：贪心策略仍出炸弹
  return pickSmallest(combos);
}
