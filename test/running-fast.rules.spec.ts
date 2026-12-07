import { describe, expect, it } from 'vitest';
import { dealHands } from '../src/running-fast/rules/deal.js';
import { identifyCombo } from '../src/running-fast/rules/combo.js';
import { canBeat } from '../src/running-fast/rules/compare.js';
import {
  checkLegalPlay,
  enumerateCombos,
  legalMoves,
} from '../src/running-fast/rules/legal-moves.js';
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
    const all = [
      ...hands.player,
      ...hands['bot-1'],
      ...hands['bot-2'],
      ...discarded,
    ];
    const keys = new Set(all.map((card) => `${card.rank}-${card.suit}`));
    expect(keys.size).toBe(52);
  });

  it('手牌按点数升序排列', () => {
    const { hands } = dealHands();
    for (const hand of Object.values(hands)) {
      const values = hand.map((card) => card.rank);
      const order = [
        '3',
        '4',
        '5',
        '6',
        '7',
        '8',
        '9',
        '10',
        'J',
        'Q',
        'K',
        'A',
        '2',
      ];
      const sorted = [...values].sort(
        (a, b) => order.indexOf(a) - order.indexOf(b),
      );
      expect(values).toEqual(sorted);
    }
  });
});

describe('identifyCombo', () => {
  it('识别单张、对子、三张、炸弹', () => {
    expect(identifyCombo([c('8')])?.kind).toBe('single');
    expect(identifyCombo([c('8'), c('8', 'H')])?.kind).toBe('pair');
    expect(identifyCombo([c('8'), c('8', 'H'), c('8', 'D')])?.kind).toBe(
      'triple',
    );
    expect(
      identifyCombo([c('8'), c('8', 'H'), c('8', 'D'), c('8', 'C')])?.kind,
    ).toBe('bomb');
  });

  it('识别顺子并按最大一张比主点', () => {
    const combo = identifyCombo([
      c('3'),
      c('4', 'H'),
      c('5', 'D'),
      c('6'),
      c('7'),
    ]);
    expect(combo?.kind).toBe('straight');
    expect(combo?.mainValue).toBe(7);
  });

  it('10JQKA 是合法顺子，A 是顺子最大点', () => {
    const combo = identifyCombo([
      c('10'),
      c('J', 'H'),
      c('Q'),
      c('K', 'D'),
      c('A'),
    ]);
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
    const table: TablePlay = {
      seat: 'bot-1',
      combo: comboOf([c('4'), c('4', 'H')]),
    };
    const moves = legalMoves(hand, table, 'player');
    expect(moves.isFree).toBe(false);
    expect(moves.canPass).toBe(true);
    expect(moves.combos.every((combo) => canBeat(table.combo, combo))).toBe(
      true,
    );
  });

  it('上家是自己时拥有自由出牌权', () => {
    const hand = [c('3')];
    const table: TablePlay = { seat: 'player', combo: comboOf([c('9')]) };
    expect(legalMoves(hand, table, 'player').isFree).toBe(true);
  });

  it('enumerateCombos 枚举顺子窗口（含更长顺子）', () => {
    const hand = [c('3'), c('4', 'H'), c('5', 'D'), c('6'), c('7'), c('8')];
    const straights = enumerateCombos(hand).filter(
      (combo) => combo.kind === 'straight',
    );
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
      combo: expect.objectContaining({ kind: 'single' }) as Combo,
    });
    // 对子不能压单张（不同牌型）
    expect(
      checkLegalPlay(hand, table, 'player', [c('5'), c('5', 'H')]),
    ).toEqual({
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
    const hand = [
      c('3'),
      c('5'),
      c('5', 'H'),
      c('7'),
      c('8', 'H'),
      c('9', 'D'),
      c('10'),
    ];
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
    expect(
      botChoosePlay(
        [c('4'), c('4', 'H'), c('4', 'D'), c('4', 'C')],
        {
          seat: 'player',
          combo: comboOf([c('2'), c('2', 'H')]),
        },
        'bot-1',
      )?.kind,
    ).toBe('bomb');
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
    const hand = [
      c('4', 'H'),
      c('5', 'D'),
      c('6', 'S'),
      c('7', 'C'),
      c('8', 'H'),
    ];
    const table: TablePlay = {
      seat: 'bot-1',
      combo: comboOf([
        c('3', 'S'),
        c('4', 'S'),
        c('5', 'S'),
        c('6', 'S'),
        c('7', 'S'),
      ]),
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
    expect(
      checkLegalPlay(hand, null, 'player', [c('8', 'S'), c('8', 'S')]),
    ).toEqual({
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

describe('legalMoves / enumerateCombos 二期扩展牌型（P3 枚举代表性规则）', () => {
  it('三带一代表组合：带牌取点数最小的非主体单张', () => {
    const hand = [c('3'), c('3', 'H'), c('3', 'D'), c('9'), c('5')];
    const trioSingles = enumerateCombos(hand).filter(
      (combo) => combo.kind === 'trio-single',
    );
    expect(trioSingles).toHaveLength(1);
    expect(trioSingles[0].cards.some((card) => card.rank === '5')).toBe(true);
    expect(trioSingles[0].cards.some((card) => card.rank === '9')).toBe(false);
  });

  it('飞机带单代表组合：主体取最低连续序列，带牌按点数升序取前 n 张（允许同点 2 张）', () => {
    const hand = [
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
      c('5'),
      c('9'),
      c('K'),
    ];
    const planeSingles = enumerateCombos(hand).filter(
      (combo) => combo.kind === 'plane-single',
    );
    expect(planeSingles).toHaveLength(1);
    const kickers = planeSingles[0].cards.slice(6);
    expect(kickers.map((card) => card.rank).join(',')).toBe('5,9');
  });

  it('飞机带单代表组合：候选同点 2 张按牌展平取前 n 张（333444 + 55 + 9 → 带牌 5,5）', () => {
    const hand = [
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
      c('5'),
      c('5', 'H'),
      c('9'),
    ];
    const planeSingles = enumerateCombos(hand).filter(
      (combo) => combo.kind === 'plane-single',
    );
    expect(planeSingles).toHaveLength(1);
    const kickers = planeSingles[0].cards.slice(6);
    expect(kickers.map((card) => card.rank).join(',')).toBe('5,5');
  });

  it('三带一代表组合：带牌候选排除构成炸弹的 rank（bot 不拆炸弹）', () => {
    // 两组炸弹（8888 / 9999）互为唯一带牌来源，均被排除 → 无任何 trio-single 代表组合
    const hand = [
      c('8'),
      c('8', 'H'),
      c('8', 'D'),
      c('8', 'C'),
      c('9'),
      c('9', 'H'),
      c('9', 'D'),
      c('9', 'S'),
    ];
    const trioSingles = enumerateCombos(hand).filter(
      (combo) => combo.kind === 'trio-single',
    );
    expect(trioSingles).toHaveLength(0);
  });

  it('连对代表组合按窗口枚举', () => {
    const hand = [
      c('3'),
      c('3', 'H'),
      c('4'),
      c('4', 'H'),
      c('5'),
      c('5', 'H'),
      c('6'),
      c('6', 'S'),
    ];
    const pairStraights = enumerateCombos(hand).filter(
      (combo) => combo.kind === 'pair-straight',
    );
    expect(pairStraights).toHaveLength(3);
  });
});

describe('botChoosePlay 二期扩展牌型（P3）', () => {
  it('自由出牌权下唯一带牌为 2：枚举允许带出，但 bot 贪心不必使用（出最小单张）', () => {
    const hand = [c('8'), c('8', 'H'), c('8', 'D'), c('2')];
    const combos = legalMoves(hand, null, 'bot-1').combos;
    // 枚举层：trio-single（888 带 2）作为合法组合存在（「允许带出」）
    const trioSingle = combos.find((combo) => combo.kind === 'trio-single');
    expect(trioSingle?.cards).toHaveLength(4);
    // 贪心层：自由出牌权出主点最小的 single 8（2 是最大牌 mainValue 15，bot 不必使用 2 作带牌）
    const play = botChoosePlay(hand, null, 'bot-1');
    expect(play?.kind).toBe('single');
    expect(play?.mainValue).toBe(8);
  });

  it('飞机带单形态可被 bot 选用（仅该形态可压时）', () => {
    // 桌面：飞机带单 n=2（333 444 + 7 8，主点 4）；bot 手牌同组数更大（555 666，主点 6）
    // 其他形态（pair/trio-single/plane 不带等）均互不压制 → plane-single 是唯一可压组合
    const hand = [
      c('5'),
      c('5', 'H'),
      c('5', 'D'),
      c('6'),
      c('6', 'H'),
      c('6', 'D'),
      c('2'),
      c('9'),
    ];
    const table: TablePlay = {
      seat: 'player',
      combo: comboOf([
        c('3'),
        c('3', 'H'),
        c('3', 'D'),
        c('4'),
        c('4', 'H'),
        c('4', 'D'),
        c('7'),
        c('8'),
      ]),
    };
    const play = botChoosePlay(hand, table, 'bot-1');
    expect(play?.kind).toBe('plane-single');
    expect(play?.mainValue).toBe(6);
  });

  it('不拆炸弹补带：缺带牌时该形态不可用，bot 出最小可压组合', () => {
    // 手牌只有 4 张同点炸弹：trio-single 缺带牌不可用（枚举不产生）→
    // bot 按首期贪心出「能压上家的最小普通牌型」single 9（不动用炸弹）
    const hand = [c('9'), c('9', 'H'), c('9', 'D'), c('9', 'S')];
    const table: TablePlay = { seat: 'player', combo: comboOf([c('6')]) };
    const play = botChoosePlay(hand, table, 'bot-1');
    expect(play?.kind).toBe('single');
    expect(play?.mainValue).toBe(9);
    // 枚举层：缺带牌的 trio-single 不产生（枚举代表性规则）
    const combos = legalMoves(hand, null, 'bot-1').combos;
    expect(combos.some((combo) => combo.kind === 'trio-single')).toBe(false);
  });
});

describe('identifyCombo 二期扩展牌型（P3 定稿细则）', () => {
  it('三带一：3 同点 + 1 异点；4 张同点仍优先判炸弹', () => {
    const combo = identifyCombo([c('8'), c('8', 'H'), c('8', 'D'), c('5')]);
    expect(combo?.kind).toBe('trio-single');
    expect(combo?.mainValue).toBe(8);
    expect(
      identifyCombo([c('8'), c('8', 'H'), c('8', 'D'), c('8', 'C')])?.kind,
    ).toBe('bomb');
  });

  it('三带二：3 同点 + 1 对（异点）', () => {
    const combo = identifyCombo([
      c('9'),
      c('9', 'H'),
      c('9', 'D'),
      c('5'),
      c('5', 'S'),
    ]);
    expect(combo?.kind).toBe('trio-pair');
    expect(combo?.mainValue).toBe(9);
  });

  it('连对：≥3 对连续（每点恰好 2 张），2 不参与', () => {
    const combo = identifyCombo([
      c('3'),
      c('3', 'H'),
      c('4'),
      c('4', 'H'),
      c('5'),
      c('5', 'S'),
    ]);
    expect(combo?.kind).toBe('pair-straight');
    expect(combo?.mainValue).toBe(5);
    expect(
      identifyCombo([c('3'), c('3', 'H'), c('5'), c('5', 'H')]),
    ).toBeNull();
    expect(
      identifyCombo([
        c('2'),
        c('2', 'H'),
        c('3'),
        c('3', 'H'),
        c('4'),
        c('4', 'S'),
      ]),
    ).toBeNull();
    expect(
      identifyCombo([
        c('3'),
        c('3', 'H'),
        c('6'),
        c('6', 'H'),
        c('9'),
        c('9', 'S'),
      ]),
    ).toBeNull();
  });

  it('飞机不带：≥2 组连续三张，主点为序列最高', () => {
    const combo = identifyCombo([
      c('7'),
      c('7', 'H'),
      c('7', 'D'),
      c('8'),
      c('8', 'H'),
      c('8', 'D'),
    ]);
    expect(combo?.kind).toBe('plane');
    expect(combo?.mainValue).toBe(8);
    const triple = identifyCombo([
      c('7'),
      c('7', 'H'),
      c('7', 'D'),
      c('8'),
      c('8', 'H'),
      c('8', 'D'),
      c('9'),
      c('9', 'H'),
      c('9', 'D'),
    ]);
    expect(triple?.kind).toBe('plane');
    expect(triple?.mainValue).toBe(9);
    expect(
      identifyCombo([
        c('7'),
        c('7', 'H'),
        c('7', 'D'),
        c('9'),
        c('9', 'H'),
        c('9', 'D'),
      ]),
    ).toBeNull();
  });

  it('飞机带单：4n 张 = n 组连续三张 + n 张异点单牌', () => {
    const combo = identifyCombo([
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
      c('5'),
      c('6'),
    ]);
    expect(combo?.kind).toBe('plane-single');
    expect(combo?.mainValue).toBe(4);
  });

  it('互斥：带牌与主体同点 → 整组判非法（不回退更短序列、不忽略剩余牌）', () => {
    expect(
      identifyCombo([
        c('3'),
        c('3', 'H'),
        c('3', 'D'),
        c('4'),
        c('4', 'H'),
        c('4', 'D'),
        c('3', 'S'),
        c('5'),
      ]),
    ).toBeNull();
  });

  it('带牌约束：带牌内 3 张同点判非法；4 张同点带牌亦非法；2 张同点带牌合法（P3 收尾）', () => {
    // 333444555 + 222：带牌 222 为 3 张同点 → 非法
    expect(
      identifyCombo([
        c('3'),
        c('3', 'H'),
        c('3', 'D'),
        c('4'),
        c('4', 'H'),
        c('4', 'D'),
        c('5'),
        c('5', 'H'),
        c('5', 'D'),
        c('2'),
        c('2', 'H'),
        c('2', 'D'),
      ]),
    ).toBeNull();
    // 333444 + 2222（4 张同点带牌）→ 非法（数量也不符 n=2）
    expect(
      identifyCombo([
        c('3'),
        c('3', 'H'),
        c('3', 'D'),
        c('4'),
        c('4', 'H'),
        c('4', 'D'),
        c('2'),
        c('2', 'H'),
        c('2', 'D'),
        c('2', 'S'),
      ]),
    ).toBeNull();
    // 合法：333444 + 55（同点 2 张带牌）→ plane-single
    const combo = identifyCombo([
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
      c('5'),
      c('5', 'H'),
    ]);
    expect(combo?.kind).toBe('plane-single');
    expect(combo?.mainValue).toBe(4);
  });

  it('全量消耗：非连续的三张组不构成飞机（最长段失败不回退，P3 收尾）', () => {
    // 333 444 与 999 10 10 10 均为 n=2 飞机主体：提交 333444 + 999 10 10 10 → 12 张
    // 最长段为 999-10-10-10？3 组三张 3,4 与 9,10,10——取完整验证：
    // 手牌构造两组并列：333444（主点 4）与 999 10JQ？超出——用 333444555 99910JQ 简化：
    // 333 444 555 与 999 10 10 10——提交 333444555 + 999 10 10 10 → 最长段 [9,10]（2 组）
    // 与 [3,4,5]（3 组）不等长 → 取 [3,4,5] n=3 → 剩余 999 10 10 10 = 7 张 ≠ 3 → 非法
    expect(
      identifyCombo([
        c('3'),
        c('3', 'H'),
        c('3', 'D'),
        c('4'),
        c('4', 'H'),
        c('4', 'D'),
        c('5'),
        c('5', 'H'),
        c('5', 'D'),
        c('9'),
        c('9', 'H'),
        c('9', 'D'),
        c('10'),
        c('10', 'H'),
        c('10', 'D'),
      ]),
    ).toBeNull();
    // 并列同长：555666 与 777888 均 n=2，提交 555666 777888 → 最长段 [5,6,7,8]（4 组连续）
    // n=4 → 剩余 0 → plane 主点 8（全量消耗成立）
    const combo = identifyCombo([
      c('5'),
      c('5', 'H'),
      c('5', 'D'),
      c('6'),
      c('6', 'H'),
      c('6', 'D'),
      c('7'),
      c('7', 'H'),
      c('7', 'D'),
      c('8'),
      c('8', 'H'),
      c('8', 'D'),
    ]);
    expect(combo?.kind).toBe('plane');
    expect(combo?.mainValue).toBe(8);
  });

  it('互斥：纯 4 张同点是炸弹', () => {
    expect(
      identifyCombo([c('3'), c('3', 'H'), c('3', 'D'), c('3', 'S')])?.kind,
    ).toBe('bomb');
  });
});

describe('canBeat 二期扩展牌型（P3）', () => {
  it('三带一：同形态同张数比主体主点（带牌点数不参与比较）', () => {
    const small = comboOf([c('3'), c('3', 'H'), c('3', 'D'), c('5')]);
    const big = comboOf([c('8'), c('8', 'H'), c('8', 'D'), c('5', 'S')]);
    expect(canBeat(small, big)).toBe(true);
    expect(canBeat(big, small)).toBe(false);
    // 同主点（都是 888）：带牌更大也不能压（主点相同互不压）
    const sameMain = comboOf([c('8'), c('8', 'H'), c('8', 'D'), c('K')]);
    expect(canBeat(big, sameMain)).toBe(false);
    // 主体更大：带牌无论多小都能压
    const biggerMain = comboOf([c('9'), c('9', 'H'), c('9', 'D'), c('3')]);
    expect(canBeat(big, biggerMain)).toBe(true);
  });

  it('连对 / 飞机：同对数（组数）比主点，不同对数（组数）互不压制', () => {
    const ps4 = comboOf([
      c('3'),
      c('3', 'H'),
      c('4'),
      c('4', 'H'),
      c('5'),
      c('5', 'H'),
      c('6'),
      c('6', 'S'),
    ]);
    const ps3 = comboOf([
      c('3'),
      c('3', 'H'),
      c('4'),
      c('4', 'H'),
      c('5'),
      c('5', 'S'),
    ]);
    expect(canBeat(ps3, ps4)).toBe(false);
    const ps3Big = comboOf([
      c('4'),
      c('4', 'H'),
      c('5'),
      c('5', 'H'),
      c('6'),
      c('6', 'S'),
    ]);
    expect(canBeat(ps3, ps3Big)).toBe(true);

    const plane2 = comboOf([
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
    ]);
    const plane3 = comboOf([
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
      c('5'),
      c('5', 'H'),
      c('5', 'D'),
    ]);
    expect(canBeat(plane2, plane3)).toBe(false);
    const plane2Big = comboOf([
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
      c('5'),
      c('5', 'H'),
      c('5', 'D'),
    ]);
    expect(canBeat(plane2, plane2Big)).toBe(true);
  });

  it('飞机不带与飞机带单互不压制（不同形态）；炸弹压一切', () => {
    const plane = comboOf([
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
    ]);
    const planeSingle = comboOf([
      c('3'),
      c('3', 'H'),
      c('3', 'D'),
      c('4'),
      c('4', 'H'),
      c('4', 'D'),
      c('5'),
      c('6'),
    ]);
    expect(canBeat(plane, planeSingle)).toBe(false);
    expect(canBeat(planeSingle, plane)).toBe(false);
    const bomb = comboOf([c('9'), c('9', 'H'), c('9', 'D'), c('9', 'S')]);
    expect(canBeat(plane, bomb)).toBe(true);
    expect(canBeat(planeSingle, bomb)).toBe(true);
  });
});
