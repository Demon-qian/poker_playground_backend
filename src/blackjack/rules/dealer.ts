import { calculateHandScore } from './hand.js';
import type { Card } from './hand.js';

/** 庄家规则：点数不足 17 必须继续要牌（见 docs/rules.md） */
export function dealerShouldHit(dealerHand: Card[]): boolean {
  return calculateHandScore(dealerHand) < 17;
}
