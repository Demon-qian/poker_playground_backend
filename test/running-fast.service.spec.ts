import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RunningFastService } from '../src/running-fast/running-fast.service.js';
import type { Card } from '../src/running-fast/rules/types.js';
import type { RunningFastRoundDetail } from '../src/running-fast/running-fast-round.writer.js';
import type { GameRecordService, RecordRoundInput } from '../src/game-record/game-record.service.js';

/** 注入固定手牌，跳过随机发牌 */
const dealState = vi.hoisted(() => ({ hands: null as unknown }));
vi.mock('../src/running-fast/rules/deal.js', () => ({
  dealHands: () => dealState.hands,
}));

function c(rank: Card['rank'], suit: Card['suit'] = 'S'): Card {
  return { rank, suit };
}

function setHands(player: Card[], bot1: Card[], bot2: Card[]): void {
  dealState.hands = { hands: { player, 'bot-1': bot1, 'bot-2': bot2 }, discarded: [] };
}

describe('RunningFastService 名次与校验（P0-3 / P0-2 / P1-2 / P1-1）', () => {
  let recordRound: ReturnType<typeof vi.fn<Promise<unknown>, [RecordRoundInput]>>;
  let service: RunningFastService;

  beforeEach(() => {
    recordRound = vi.fn(async (_input: RecordRoundInput) => ({ record: {}, alreadyRecorded: false }));
    service = new RunningFastService({ recordRound } as unknown as GameRecordService);
  });

  it('bot-1 获胜：冠军记 rank 1，下家不再错位（P0-3）', async () => {
    setHands([c('3'), c('7', 'C'), c('7', 'D')], [c('4', 'H')], [c('5', 'S'), c('6', 'S')]);
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, { type: 'play', cards: [c('3')] });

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
    expect(detail.finalHand.cards.map((card) => `${card.rank}${card.suit}`)).toEqual(['7C', '7D']);
  });

  it('bot-2 获胜：bot-2 记 rank 1，bot-1 记 rank 2（P0-3 修复前无人是 rank 1）', async () => {
    setHands([c('3'), c('7', 'C'), c('7', 'D')], [c('4', 'H'), c('8', 'H')], [c('5', 'S')]);
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, { type: 'play', cards: [c('3')] });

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
    const view = await service.act(1, started.sessionId, { type: 'play', cards: [c('5')] });

    expect(view.status).toBe('finished');
    expect(view.result).toBe('win');
    const input = recordRound.mock.calls[0][0] as RecordRoundInput;
    expect(input.result).toBe('win');
    const detail = input.detail as RunningFastRoundDetail;
    expect(detail.finalHand.cards).toEqual([]);
    expect(detail.opponents.opponents.every((opponent) => opponent.rank === 2)).toBe(true);
  });

  it('同点数不同花色可出牌（P0-2）：出 8H 压 7D', async () => {
    setHands([c('3'), c('8', 'S'), c('8', 'H')], [c('7', 'D'), c('9', 'C'), c('10', 'C')], [c('4', 'D'), c('5', 'D')]);
    const started = await service.startGame(1);
    // 真人出 3S → bot-1 出 7D → bot-2 过 → 轮到真人
    const first = await service.act(1, started.sessionId, { type: 'play', cards: [c('3')] });
    expect(first.table?.cards[0]).toMatchObject({ rank: '7', suit: 'D' });
    // 出 8H（非枚举代表牌 8S，修复前被判非法）
    const second = await service.act(1, started.sessionId, { type: 'play', cards: [c('8', 'H')] });
    expect(second.playerHand.map((card) => card.suit)).toEqual(['S']);
    expect(second.table).not.toBeNull();
  });

  it('出手里没有的牌返回 400（手牌归属校验）', async () => {
    setHands([c('3'), c('8', 'S')], [c('4', 'H'), c('9', 'C')], [c('5', 'S'), c('6', 'S')]);
    const started = await service.startGame(1);
    await expect(
      service.act(1, started.sessionId, { type: 'play', cards: [c('9')] }),
    ).rejects.toThrow(BadRequestException);
    // 会话状态不受影响
    const view = await service.act(1, started.sessionId, { type: 'play', cards: [c('3')] });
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
    await expect(service.act(1, started.sessionId, { type: 'pass' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('终局后再次操作返回 404，落库失败会话也已先移除（P1-2）', async () => {
    setHands([c('3'), c('7', 'C'), c('7', 'D')], [c('4', 'H')], [c('5', 'S'), c('6', 'S')]);
    const started = await service.startGame(1);
    await service.act(1, started.sessionId, { type: 'play', cards: [c('3')] });
    await expect(service.act(1, started.sessionId, { type: 'pass' })).rejects.toThrow(
      NotFoundException,
    );

    // 落库失败路径：会话在 await recordRound 之前已移除
    setHands([c('3'), c('7', 'C'), c('7', 'D')], [c('4', 'H')], [c('5', 'S'), c('6', 'S')]);
    const another = await service.startGame(1);
    recordRound.mockRejectedValueOnce(new Error('db down'));
    await expect(service.act(1, another.sessionId, { type: 'play', cards: [c('3')] })).rejects.toThrow(
      'db down',
    );
    await expect(service.act(1, another.sessionId, { type: 'pass' })).rejects.toThrow(
      NotFoundException,
    );
  });
});
