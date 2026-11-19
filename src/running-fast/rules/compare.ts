import type { Combo } from './types.js';

/**
 * target 能否压过 current：
 * - current 为 null（自由出牌权）→ 任意合法牌型
 * - 炸弹压一切非炸弹；炸弹之间比主点
 * - 非炸弹只能同牌型、同张数、主点更大
 */
export function canBeat(current: Combo | null, target: Combo): boolean {
  if (!current) {
    return true;
  }
  if (target.kind === 'bomb') {
    return current.kind !== 'bomb' || target.mainValue > current.mainValue;
  }
  if (current.kind === 'bomb') {
    return false;
  }
  return (
    target.kind === current.kind &&
    target.cards.length === current.cards.length &&
    target.mainValue > current.mainValue
  );
}
