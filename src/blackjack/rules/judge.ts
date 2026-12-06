import { calculateHandScore, isBlackjack } from './hand.js';
import type { Card } from './hand.js';

export type BlackjackOutcome = 'win' | 'lose' | 'draw';

/**
 * 胜负判定：
 * - 任一方天牌（首两张 21 点）直接按天牌规则判定，天牌 > 非 21 点
 * - 玩家爆牌直接输；庄家爆牌玩家赢（玩家未爆时）
 * - 其余按点数比较，相同为平局
 */
export function judgeRound(
  playerHand: Card[],
  dealerHand: Card[],
): BlackjackOutcome {
  const playerScore = calculateHandScore(playerHand);
  const dealerScore = calculateHandScore(dealerHand);
  const playerBlackjack = isBlackjack(playerHand);
  const dealerBlackjack = isBlackjack(dealerHand);

  if (playerBlackjack || dealerBlackjack) {
    if (playerBlackjack && dealerBlackjack) {
      return 'draw';
    }
    return playerBlackjack ? 'win' : 'lose';
  }
  if (playerScore > 21) {
    return 'lose';
  }
  if (dealerScore > 21) {
    return 'win';
  }
  if (playerScore > dealerScore) {
    return 'win';
  }
  if (playerScore < dealerScore) {
    return 'lose';
  }
  return 'draw';
}
