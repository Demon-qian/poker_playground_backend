import { describe, expect, it } from 'vitest';
import { dealHands } from '../src/running-fast/rules/deal.js';
import { identifyCombo } from '../src/running-fast/rules/combo.js';
import { canBeat } from '../src/running-fast/rules/compare.js';
import { checkLegalPlay, enumerateCombos, legalMoves } from '../src/running-fast/rules/legal-moves.js';
import { botChoosePlay } from '../src/running-fast/rules/strategy.js';
import { nextSeat } from '../src/running-fast/rules/types.js';
import type { Combo, TablePlay } from '../src/running-fast/rules/types.js';
import type { Card } from '../src/common/cards/types.js';
import { c } from './helpers/cards.js';

function comboOf(cards: Card[]): Combo {
  const combo = identifyCombo(cards);
  if (!combo) {
    throw new Error(`非法牌型: ${cards.map((card) => card.rank).join(',')}`);
  }
  return combo;
}

describe('nextSeat（座位轮转）', () => {
  it('按 player → bot-1 → bot-2 → player 轮转', () => {
    expect(nextSeat('player')).toBe('bot-1');
    expect(nextSeat('bot-1')).toBe('bot-2');
    expect(nextSeat('bot-2')).toBe('player');
  });

  it('非法座位显式抛错（不再静默回绕到 player）', () => {
    expect(() => nextSeat('unknown' as never)).toThrow('非法座位');
  });
});

describe('dealHands', () => {
  it('每人 16 张、弃 4 张、共 52 张且无重复', () => {
    const { hands, discarded } = dealHands();
    expect(hands.player).toHaveLength(16);
    expect(hands['bot-1']).toHaveLength(16);
    expect(hands['bot-2']).toHaveLength(16);
    expect(discarded).toHaveLength(4);
    const all = [...hands.player, ...hands['bot-1'], ...hands['bot-2'], ...discarded];
    const keys = new Set(all.map((card) => `${card.rank}-${card.suit}`));
    expect(keys.size).toBe(52);
  });

  it('手牌按点数升序排列', () => {
    const { hands } = dealHands();
    for (const hand of Object.values(hands)) {
      const values = hand.map((card) => card.rank);
      const order = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
      const sorted = [...values].sort((a, b) => order.indexOf(a) - order.indexOf(b));
      expect(values).toEqual(sorted);
    }
  });
});

describe('identifyCombo', () => {
  it('识别单张、对子、三张、炸弹', () => {
    expect(identifyCombo([c('8')])?.kind).toBe('single');
    expect(identifyCombo([c('8'), c('8', 'H')])?.kind).toBe('pair');
    expect(identifyCombo([c('8'), c('8', 'H'), c('8', 'D')])?.kind).toBe('triple');
    expect(identifyCombo([c('8'), c('8', 'H'), c('8', 'D'), c('8', 'C')])?.kind).toBe('bomb');
  });

  it('识别顺子并按最大一张比主点', () => {
    const combo = identifyCombo([c('3'), c('4', 'H'), c('5', 'D'), c('6'), c('7')]);
    expect(combo?.kind).toBe('straight');
    expect(combo?.mainValue).toBe(7);
  });

  it('10JQKA 是合法顺子，A 是顺子最大点', () => {
    const combo = identifyCombo([c('10'), c('J', 'H'), c('Q'), c('K', 'D'), c('A')]);
    expect(combo?.kind).toBe('straight');
    expect(combo?.mainValue).toBe(14);
  });

  it('含 2 的顺子不合法（不允许 A2345 等）', () => {
    expect(identifyCombo([c('J'), c('Q'), c('K'), c('A'), c('2')])).toBeNull();
    expect(identifyCombo([c('A'), c('2'), c('3'), c('4'), c('5')])).toBeNull();
  });

  it('点数不连续或张数不足 5 不是顺子', () => {
    expect(identifyCombo([c('3'), c('4'), c('5'), c('7'), c('8')])).toBeNull();
    expect(identifyCombo([c('3'), c('4'), c('5'), c('6')])).toBeNull();
  });

  it('不合法组合返回 null', () => {
    expect(identifyCombo([c('8'), c('9')])).toBeNull();
    expect(identifyCombo([c('8'), c('8', 'H'), c('9')])).toBeNull();
    expect(identifyCombo([])).toBeNull();
  });
});

describe('canBeat', () => {
  it('同牌型同张数比主点', () => {
    const pair5 = comboOf([c('5'), c('5', 'H')]);
    const pair8 = comboOf([c('8'), c('8', 'H')]);
    expect(canBeat(pair5, pair8)).toBe(true);
    expect(canBeat(pair8, pair5)).toBe(false);
  });

  it('非炸弹不能压炸弹，炸弹能压任何非炸弹', () => {
    const bomb = comboOf([c('4'), c('4', 'H'), c('4', 'D'), c('4', 'C')]);
    const straight = comboOf([c('3'), c('4'), c('5'), c('6'), c('7')]);
    const triple2 = comboOf([c('2'), c('2', 'H'), c('2', 'D')]);
    expect(canBeat(bomb, straight)).toBe(false);
    expect(canBeat(straight, bomb)).toBe(true);
    expect(canBeat(triple2, bomb)).toBe(true);
  });

  it('炸弹之间比主点', () => {
    const bomb4 = comboOf([c('4'), c('4', 'H'), c('4', 'D'), c('4', 'C')]);
    const bomb9 = comboOf([c('9'), c('9', 'H'), c('9', 'D'), c('9', 'C')]);
    expect(canBeat(bomb4, bomb9)).toBe(true);
    expect(canBeat(bomb9, bomb4)).toBe(false);
  });

  it('不同牌型或不同张数不能互压', () => {
    const pair = comboOf([c('9'), c('9', 'H')]);
    const triple = comboOf([c('5'), c('5', 'H'), c('5', 'D')]);
    const straight5 = comboOf([c('3'), c('4'), c('5'), c('6'), c('7')]);
    const straight6 = comboOf([c('3'), c('4'), c('5'), c('6'), c('7'), c('8')]);
    expect(canBeat(pair, triple)).toBe(false);
    expect(canBeat(straight5, straight6)).toBe(false);
    expect(canBeat(null, pair)).toBe(true);
  });
});

describe('legalMoves', () => {
  it('自由出牌权时返回全部组合且不能过牌', () => {
    const hand = [c('3'), c('3', 'H'), c('7')];
    const moves = legalMoves(hand, null, 'player');
    expect(moves.isFree).toBe(true);
    expect(moves.canPass).toBe(false);
    expect(moves.combos.length).toBeGreaterThanOrEqual(3);
  });

  it('被压时只返回能压上家的组合，且允许过牌', () => {
    const hand = [c('3'), c('5'), c('5', 'H'), c('9')];
    const table: TablePlay = { seat: 'bot-1', combo: comboOf([c('4'), c('4', 'H')]) };
    const moves = legalMoves(hand, table, 'player');
    expect(moves.isFree).toBe(false);
    expect(moves.canPass).toBe(true);
    expect(moves.combos.every((combo) => canBeat(table.combo, combo))).toBe(true);
  });

  it('上家是自己时拥有自由出牌权', () => {
    const hand = [c('3')];
    const table: TablePlay = { seat: 'player', combo: comboOf([c('9')]) };
    expect(legalMoves(hand, table, 'player').isFree).toBe(true);
  });

  it('enumerateCombos 枚举顺子窗口（含更长顺子）', () => {
    const hand = [c('3'), c('4', 'H'), c('5', 'D'), c('6'), c('7'), c('8')];
    const straights = enumerateCombos(hand).filter((combo) => combo.kind === 'straight');
    // 3-7、4-8、3-8 三条顺子
    expect(straights).toHaveLength(3);
  });
});

describe('checkLegalPlay', () => {
  it('合法出牌返回识别结果', () => {
    const hand = [c('5'), c('5', 'H'), c('9')];
    const table: TablePlay = { seat: 'bot-1', combo: comboOf([c('4')]) };
    expect(checkLegalPlay(hand, table, 'player', [c('5')])).toEqual({
      ok: true,
      combo: expect.objectContaining({ kind: 'single' }),
    });
    // 对子不能压单张（不同牌型）
    expect(checkLegalPlay(hand, table, 'player', [c('5'), c('5', 'H')])).toEqual({
      ok: false,
      reason: 'cannot-beat',
    });
    expect(checkLegalPlay(hand, table, 'player', [c('9')]).ok).toBe(true);
  });

  it('压不起 / 不是合法牌型 / 手牌没有的牌返回对应 reason（P1-5）', () => {
    const hand = [c('3')];
    const table: TablePlay = { seat: 'bot-1', combo: comboOf([c('9')]) };
    // 压不起
    expect(checkLegalPlay(hand, table, 'player', [c('3')])).toEqual({
      ok: false,
      reason: 'cannot-beat',
    });
    // 牌型错误：两张不同点散牌
    expect(checkLegalPlay(hand, null, 'player', [c('3'), c('9')])).toEqual({
      ok: false,
      reason: 'invalid-combo',
    });
    // 手上没有这张牌
    expect(checkLegalPlay(hand, null, 'player', [c('9')])).toEqual({
      ok: false,
      reason: 'not-in-hand',
    });
  });
});

describe('botChoosePlay', () => {
  it('自由出牌权时出主点最小的普通牌型', () => {
    const hand = [c('3'), c('5'), c('5', 'H'), c('7'), c('8', 'H'), c('9', 'D'), c('10')];
    const play = botChoosePlay(hand, null, 'bot-1');
    expect(play?.kind).toBe('single');
    expect(play?.mainValue).toBe(3);
  });

  it('被压时出能压上家的最小牌型', () => {
    const hand = [c('5'), c('8'), c('8', 'H'), c('K')];
    const table: TablePlay = { seat: 'player', combo: comboOf([c('6')]) };
    const play = botChoosePlay(hand, table, 'bot-1');
    expect(play?.kind).toBe('single');
    expect(play?.mainValue).toBe(8);
  });

  it('普通牌型压不起时用炸弹，完全压不起则过', () => {
    expect(botChoosePlay([c('4'), c('4', 'H'), c('4', 'D'), c('4', 'C')], {
      seat: 'player',
      combo: comboOf([c('2'), c('2', 'H')]),
    }, 'bot-1')?.kind).toBe('bomb');
    const hand = [c('3')];
    const table: TablePlay = { seat: 'player', combo: comboOf([c('K')]) };
    expect(botChoosePlay(hand, table, 'bot-2')).toBeNull();
  });
});

describe('checkLegalPlay 同点数不同花色与手牌归属（P0-2）', () => {
  it('同点数任意花色均可压更小单张（修复前仅代表牌花色合法）', () => {
    const hand = [c('8', 'S'), c('8', 'H'), c('9')];
    const table: TablePlay = { seat: 'bot-1', combo: comboOf([c('7', 'D')]) };
    expect(checkLegalPlay(hand, table, 'player', [c('8', 'H')]).ok).toBe(true);
    expect(checkLegalPlay(hand, table, 'player', [c('8', 'S')]).ok).toBe(true);
    expect(checkLegalPlay(hand, table, 'player', [c('9')]).ok).toBe(true);
  });

  it('顺子不限定花色，只按主点比大小', () => {
    const hand = [c('4', 'H'), c('5', 'D'), c('6', 'S'), c('7', 'C'), c('8', 'H')];
    const table: TablePlay = {
      seat: 'bot-1',
      combo: comboOf([c('3', 'S'), c('4', 'S'), c('5', 'S'), c('6', 'S'), c('7', 'S')]),
    };
    const result = checkLegalPlay(hand, table, 'player', hand);
    expect(result.ok && result.combo.kind).toBe('straight');
  });

  it('出手里没有的牌返回 not-in-hand（手牌归属校验）', () => {
    const hand = [c('8', 'S'), c('8', 'H')];
    // 8C 不在手
    expect(checkLegalPlay(hand, null, 'player', [c('8', 'C')])).toEqual({
      ok: false,
      reason: 'not-in-hand',
    });
    // 同一张牌出两次（服务层另有重复校验）
    expect(checkLegalPlay(hand, null, 'player', [c('8', 'S'), c('8', 'S')])).toEqual({
      ok: false,
      reason: 'not-in-hand',
    });
  });

  it('自由出牌权（上家是自己）可出任意合法牌型', () => {
    const hand = [c('3')];
    const table: TablePlay = { seat: 'player', combo: comboOf([c('K')]) };
    expect(checkLegalPlay(hand, table, 'player', [c('3')]).ok).toBe(true);
  });
});
