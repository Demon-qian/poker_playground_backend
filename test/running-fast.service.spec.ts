import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RunningFastService } from '../src/running-fast/running-fast.service.js';
import type { Card } from '../src/common/cards/types.js';
import type { RunningFastRoundDetail } from '../src/running-fast/running-fast-round.writer.js';
import type {
  GameRecordService,
  RecordRoundInput,
} from '../src/game-record/game-record.service.js';
import { c } from './helpers/cards.js';

/** 注入固定手牌，跳过随机发牌 */
const dealState = vi.hoisted(() => ({ hands: null }));
vi.mock('../src/running-fast/rules/deal.js', () => ({
  dealHands: () => dealState.hands,
}));

function setHands(player: Card[], bot1: Card[], bot2: Card[]): void {
  dealState.hands = {
    hands: { player, 'bot-1': bot1, 'bot-2': bot2 },
    discarded: [],
  };
}

describe('RunningFastService 名次与校验（P0-3 / P0-2 / P1-2 / P1-1）', () => {
  let recordRound: ReturnType<
    typeof vi.fn<Promise<unknown>, [RecordRoundInput]>
  >;
  let service: RunningFastService;

  beforeEach(() => {
    recordRound = vi.fn(async (_input: RecordRoundInput) => ({
      record: {},
      alreadyRecorded: false,
    }));
    service = new RunningFastService({
      recordRound,
    } as unknown as GameRecordService);
  });

  it('bot-1 获胜：冠军记 rank 1，下家不再错位（P0-3）', async () => {
    setHands(
      [c('3'), c('7', 'C'), c('7', 'D')],
      [c('4', 'H')],
      [c('5', 'S'), c('6', 'S')],
    );
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('3')],
    });

    expect(view.status).toBe('finished');
    expect(view.result).toBe('lose');
    expect(recordRound).toHaveBeenCalledTimes(1);
    const detail = (recordRound.mock.calls[0][0] as RecordRoundInput)
      .detail as RunningFastRoundDetail;
    expect(detail.opponents.opponents).toEqual([
      { botId: 'bot-1', rank: 1, remaining: 0 },
      { botId: 'bot-2', rank: 2, remaining: 2 },
    ]);
    // 真人剩余手牌快照
    expect(
      detail.finalHand.cards.map((card) => `${card.rank}${card.suit}`),
    ).toEqual(['7C', '7D']);
  });

  it('bot-2 获胜：bot-2 记 rank 1，bot-1 记 rank 2（P0-3 修复前无人是 rank 1）', async () => {
    setHands(
      [c('3'), c('7', 'C'), c('7', 'D')],
      [c('4', 'H'), c('8', 'H')],
      [c('5', 'S')],
    );
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('3')],
    });

    expect(view.status).toBe('finished');
    expect(view.result).toBe('lose');
    const detail = (recordRound.mock.calls[0][0] as RecordRoundInput)
      .detail as RunningFastRoundDetail;
    expect(detail.opponents.opponents).toEqual([
      { botId: 'bot-1', rank: 2, remaining: 1 },
      { botId: 'bot-2', rank: 1, remaining: 0 },
    ]);
  });

  it('真人获胜：两 bot 均记 rank 2，finalHand 为空', async () => {
    setHands([c('5')], [c('3', 'H'), c('4', 'H')], [c('4', 'S'), c('5', 'H')]);
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('5')],
    });

    expect(view.status).toBe('finished');
    expect(view.result).toBe('win');
    const input = recordRound.mock.calls[0][0] as RecordRoundInput;
    expect(input.result).toBe('win');
    const detail = input.detail as RunningFastRoundDetail;
    expect(detail.finalHand.cards).toEqual([]);
    expect(
      detail.opponents.opponents.every((opponent) => opponent.rank === 2),
    ).toBe(true);
  });

  it('同点数不同花色可出牌（P0-2）：出 8H 压 7D', async () => {
    setHands(
      [c('3'), c('8', 'S'), c('8', 'H')],
      [c('7', 'D'), c('9', 'C'), c('10', 'C')],
      [c('4', 'D'), c('5', 'D')],
    );
    const started = await service.startGame(1);
    // 真人出 3S → bot-1 出 7D → bot-2 过 → 轮到真人
    const first = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('3')],
    });
    expect(first.table?.cards[0]).toMatchObject({ rank: '7', suit: 'D' });
    // 出 8H（非枚举代表牌 8S，修复前被判非法）
    const second = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('8', 'H')],
    });
    expect(second.playerHand.map((card) => card.suit)).toEqual(['S']);
    expect(second.table).not.toBeNull();
  });

  it('出手里没有的牌返回 400（手牌归属校验）', async () => {
    setHands(
      [c('3'), c('8', 'S')],
      [c('4', 'H'), c('9', 'C')],
      [c('5', 'S'), c('6', 'S')],
    );
    const started = await service.startGame(1);
    await expect(
      service.act(1, started.sessionId, { type: 'play', cards: [c('9')] }),
    ).rejects.toThrow(BadRequestException);
    // 会话状态不受影响
    const view = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('3')],
    });
    expect(view.status).toBe('player_turn');
  });

  it('非法动作类型返回 400（P1-1）', async () => {
    setHands([c('3'), c('8', 'S')], [c('4', 'H')], [c('5', 'S')]);
    const started = await service.startGame(1);
    await expect(
      service.act(1, started.sessionId, { type: 'bogus' } as never),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.act(1, started.sessionId, undefined as never),
    ).rejects.toThrow(BadRequestException);
    expect(recordRound).not.toHaveBeenCalled();
  });

  it('自由出牌权时过牌返回 400', async () => {
    setHands([c('3'), c('8', 'S')], [c('4', 'H')], [c('5', 'S')]);
    const started = await service.startGame(1);
    expect(started.freeTurn).toBe(true);
    await expect(
      service.act(1, started.sessionId, { type: 'pass' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('终局后同名玩家重放 act 返回缓存终局视图（幂等），他人操作 403（P1-4）', async () => {
    setHands(
      [c('3'), c('7', 'C'), c('7', 'D')],
      [c('4', 'H')],
      [c('5', 'S'), c('6', 'S')],
    );
    const started = await service.startGame(1);
    const final = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('3')],
    });
    expect(final.status).toBe('finished');
    expect(final.result).toBe('lose');

    // 幂等重放：不再返回 404/400，返回同一终局视图，且不重复落库
    const replay = await service.act(1, started.sessionId, { type: 'pass' });
    expect(replay).toEqual(final);
    expect(replay.status).toBe('finished');
    expect(replay.result).toBe('lose');
    expect(recordRound).toHaveBeenCalledTimes(1);

    // 他人操作终局会话 → 403
    await expect(
      service.act(2, started.sessionId, { type: 'pass' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('落库失败恢复：会话回滚到 act 前状态，重试同一动作可完成终局（P1-4）', async () => {
    setHands(
      [c('3'), c('7', 'C'), c('7', 'D')],
      [c('4', 'H')],
      [c('5', 'S'), c('6', 'S')],
    );
    const started = await service.startGame(1);
    recordRound.mockRejectedValueOnce(new Error('db down'));
    await expect(
      service.act(1, started.sessionId, { type: 'play', cards: [c('3')] }),
    ).rejects.toThrow('db down');

    // 会话未被移除（已回滚到 act 前），重试同一动作 → 正常终局
    const view = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('3')],
    });
    expect(view.status).toBe('finished');
    expect(view.result).toBe('lose');
    expect(recordRound).toHaveBeenCalledTimes(2);
  });

  it('重放缓存 LRU：超上限淘汰最久未使用，被淘汰会话重放 404、未淘汰仍幂等重放（P2）', async () => {
    service = new RunningFastService(
      { recordRound } as unknown as GameRecordService,
      2,
    );
    const setups: Array<Parameters<typeof setHands>> = [
      [[c('3')], [c('4', 'H')], [c('5', 'S')]],
      [[c('6')], [c('7', 'H')], [c('8', 'S')]],
      [[c('9')], [c('10', 'H')], [c('J', 'S')]],
    ];
    const sessionIds: string[] = [];
    for (const [playerHand, bot1Hand, bot2Hand] of setups) {
      setHands(playerHand, bot1Hand, bot2Hand);
      const started = await service.startGame(1);
      sessionIds.push(started.sessionId);
      // 玩家出一张 → bot-1 压更大数据出完 → 终局 lose
      await service.act(1, started.sessionId, {
        type: 'play',
        cards: playerHand,
      });
    }
    // 第 1 局（最久未使用）已被淘汰 → 重放 404
    await expect(
      service.act(1, sessionIds[0], { type: 'pass' }),
    ).rejects.toThrow(NotFoundException);
    // 第 2、3 局仍在缓存 → 幂等重放终局视图
    const replay2 = await service.act(1, sessionIds[1], { type: 'pass' });
    expect(replay2.status).toBe('finished');
    const replay3 = await service.act(1, sessionIds[2], { type: 'pass' });
    expect(replay3.status).toBe('finished');
  });

  it('新牌型回归：三带一出牌后 table.kind 正确，bot 压不起回玩家（P3 收尾）', async () => {
    // 玩家 trio-single（333+5）留 1 张；bots 只有单张 2 → 跨形态互不压 → 双双过牌回玩家
    setHands(
      [c('3'), c('3', 'H'), c('3', 'D'), c('5'), c('7')],
      [c('2')],
      [c('2', 'H')],
    );
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [c('3'), c('3', 'H'), c('3', 'D'), c('5')],
    });
    expect(view.table).not.toBeNull();
    expect(view.table!.seat).toBe('player');
    expect(view.table!.kind).toBe('trio-single');
    // 双 bot 过牌 → 玩家获得自由出牌权（回合语义经 freeTurn 表达）
    expect(view.freeTurn).toBe(true);
  });

  it('新牌型回归：飞机带单出牌后 table.kind 正确（P3 收尾）', async () => {
    // 玩家 plane-single（333 444 + 55）留 1 张；bots 只有单张 → 压不起 → 回玩家
    setHands(
      [
        c('3'),
        c('3', 'H'),
        c('3', 'D'),
        c('4'),
        c('4', 'H'),
        c('4', 'D'),
        c('5'),
        c('5', 'H'),
        c('9'),
      ],
      [c('10')],
      [c('J')],
    );
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, {
      type: 'play',
      cards: [
        c('3'),
        c('3', 'H'),
        c('3', 'D'),
        c('4'),
        c('4', 'H'),
        c('4', 'D'),
        c('5'),
        c('5', 'H'),
      ],
    });
    expect(view.table!.kind).toBe('plane-single');
    expect(view.table!.cards).toHaveLength(8);
    expect(view.freeTurn).toBe(true);
  });

  // 跨形态互不压制（plane-single 上的对子 → 400）不可在 service 层确定性构造：
  // 贪心 bot 被压时永远存在更小 mainValue 的普通单张可压（table.kind 恒为首期 5 种），
  // 玩家回手时必为自由出牌权（可出任意合法牌型）。互不压语义由 rules 层 canBeat 用例覆盖。

  it('非法出牌错误粒度：压不起 / 牌型错误 / 手上没有这张牌分别返回不同文案（P1-5）', async () => {
    setHands(
      [c('3'), c('3', 'D'), c('7', 'C')],
      [c('4', 'H'), c('9', 'C')],
      [c('5', 'S'), c('5', 'D')],
    );
    const started = await service.startGame(1);
    // 玩家出 3 → bot-1 压 4H → bot-2 过 → 回到玩家，桌面为 bot-1 的单张 4
    await service.act(1, started.sessionId, { type: 'play', cards: [c('3')] });

    // 压不起：单张 3 压不起单张 4
    await expect(
      service.act(1, started.sessionId, { type: 'play', cards: [c('3', 'D')] }),
    ).rejects.toThrow('压不起上家的牌');

    // 牌型错误：两张不同点散牌不成牌型
    await expect(
      service.act(1, started.sessionId, {
        type: 'play',
        cards: [c('7', 'C'), c('3', 'D')],
      }),
    ).rejects.toThrow('牌型不符合规则');

    // 手上没有这张牌：8H 不在玩家手里
    await expect(
      service.act(1, started.sessionId, { type: 'play', cards: [c('8', 'H')] }),
    ).rejects.toThrow('手牌中没有这些牌');

    expect(recordRound).not.toHaveBeenCalled();
  });
});
