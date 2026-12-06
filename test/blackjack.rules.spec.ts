import { describe, expect, it } from 'vitest';
import {
  calculateHandScore,
  isBlackjack,
  isBust,
} from '../src/blackjack/rules/hand.js';
import { dealerShouldHit } from '../src/blackjack/rules/dealer.js';
import { judgeRound } from '../src/blackjack/rules/judge.js';
import { c } from './helpers/cards.js';

describe('calculateHandScore', () => {
  it('A 默认按 11 计（软点）', () => {
    expect(calculateHandScore([c('A'), c('9')])).toBe(20);
  });

  it('超过 21 时 A 逐张降为 1', () => {
    // A+9+3 = 11+9+3 = 23 → A 降为 1 → 13
    expect(calculateHandScore([c('A'), c('9'), c('3')])).toBe(13);
    // A+A+9 = 31 → 双 A 降为 1+1 → 21（软 12 + 9）
    expect(calculateHandScore([c('A'), c('A', 'H'), c('9')])).toBe(21);
  });

  it('J/Q/K 计 10 点', () => {
    expect(calculateHandScore([c('J'), c('Q', 'H'), c('K', 'D')])).toBe(30);
  });

  it('无 A 时按面值累加', () => {
    expect(calculateHandScore([c('10'), c('9', 'H'), c('5', 'D')])).toBe(24);
  });
});

describe('isBlackjack（天牌）', () => {
  it('首两张 A + 10 值牌为天牌', () => {
    expect(isBlackjack([c('A'), c('K', 'H')])).toBe(true);
  });

  it('三张凑成 21 不是天牌', () => {
    expect(isBlackjack([c('A'), c('K', 'H'), c('Q', 'D')])).toBe(false);
  });

  it('普通两张不是天牌', () => {
    expect(isBlackjack([c('A'), c('A', 'H')])).toBe(false);
    expect(isBlackjack([c('10'), c('10', 'H')])).toBe(false);
  });
});

describe('isBust', () => {
  it('超过 21 点爆牌，含 A 降级后不再爆', () => {
    expect(isBust([c('10'), c('9', 'H'), c('5', 'D')])).toBe(true);
    expect(isBust([c('A'), c('9', 'H'), c('5', 'D')])).toBe(false);
  });
});

describe('dealerShouldHit（庄家策略）', () => {
  it('不足 17 继续要牌，达到 17 停牌', () => {
    expect(dealerShouldHit([c('10'), c('6', 'H')])).toBe(true);
    expect(dealerShouldHit([c('10'), c('7', 'H')])).toBe(false);
    expect(dealerShouldHit([c('10'), c('9', 'H'), c('2', 'D')])).toBe(false);
  });
});

describe('judgeRound（胜负判定）', () => {
  it('玩家天牌胜过庄家非天牌 21 点', () => {
    // 庄家 [10,9,2] = 21 但三张，非天牌
    expect(
      judgeRound([c('A'), c('K', 'H')], [c('10'), c('9', 'H'), c('2', 'D')]),
    ).toBe('win');
  });

  it('双方天牌为平局', () => {
    expect(judgeRound([c('A'), c('K', 'H')], [c('A', 'D'), c('Q', 'C')])).toBe(
      'draw',
    );
  });

  it('庄家天牌玩家非天牌为负', () => {
    expect(judgeRound([c('10'), c('9', 'H')], [c('A'), c('K', 'D')])).toBe(
      'lose',
    );
  });

  it('玩家爆牌直接负', () => {
    expect(
      judgeRound([c('10'), c('9', 'H'), c('5', 'D')], [c('3'), c('2', 'H')]),
    ).toBe('lose');
  });

  it('庄家爆牌玩家赢（玩家未爆）', () => {
    expect(
      judgeRound(
        [c('10'), c('5', 'H')],
        [c('10', 'D'), c('7', 'C'), c('8', 'D')],
      ),
    ).toBe('win');
  });

  it('点数相同平局，不同按点数比', () => {
    expect(judgeRound([c('10'), c('8', 'H')], [c('9', 'D'), c('9', 'C')])).toBe(
      'draw',
    );
    expect(judgeRound([c('10'), c('9', 'H')], [c('9', 'D'), c('8', 'C')])).toBe(
      'win',
    );
    expect(judgeRound([c('9'), c('7', 'H')], [c('10', 'D'), c('7', 'C')])).toBe(
      'lose',
    );
  });
});
