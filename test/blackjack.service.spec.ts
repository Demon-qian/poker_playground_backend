import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { BlackjackService } from '../src/blackjack/blackjack.service.js';
import type { BlackjackAction } from '../src/blackjack/dto/blackjack.dto.js';
import type { Card } from '../src/common/cards/types.js';
import type {
  GameRecordService,
  RecordRoundInput,
} from '../src/game-record/game-record.service.js';
import { c } from './helpers/cards.js';

/** 注入固定牌堆：按发牌顺序（玩家 2 张 → 庄家 2 张 → 补牌序列） */
const deckState = vi.hoisted(() => ({ cards: [] as unknown[] }));
vi.mock('../src/common/cards/deck.js', () => ({
  createShuffledDeck: () => [...deckState.cards],
}));

function setDeck(...dealOrder: Card[]): void {
  // startGame 依次从牌堆顶 pop，故倒序存储
  deckState.cards = [...dealOrder].reverse();
}

describe('BlackjackService 终局状态与结算（P0-1 / P1-2 / P1-1）', () => {
  let recordRound: Mock<(input: RecordRoundInput) => Promise<unknown>>;
  let service: BlackjackService;

  beforeEach(() => {
    recordRound = vi.fn((_input: RecordRoundInput) =>
      Promise.resolve({
        record: {},
        alreadyRecorded: false,
      }),
    );
    service = new BlackjackService({
      recordRound,
    } as unknown as GameRecordService);
  });

  it('天牌开局即终局并结算 win（P0-1）', async () => {
    setDeck(c('A'), c('K', 'H'), c('2'), c('3', 'H'));
    const view = await service.startGame(1);
    expect(view.status).toBe('finished');
    expect(view.result).toBe('win');
    expect(view.dealerScore).not.toBeNull();

    expect(recordRound).toHaveBeenCalledTimes(1);
    const input = recordRound.mock.calls[0][0];
    expect(input.gameType).toBe('blackjack');
    expect(input.result).toBe('win');
    expect(input.detail.v).toBe(1);
  });

  it('hit 爆牌即终局 lose（P0-1）', async () => {
    setDeck(c('10'), c('9', 'H'), c('3'), c('2', 'H'), c('5'));
    const started = await service.startGame(1);
    expect(started.status).toBe('player_turn');
    const view = await service.act(1, started.sessionId, 'hit');
    expect(view.status).toBe('finished');
    expect(view.result).toBe('lose');
    expect(view.playerScore).toBe(24);
  });

  it('stand 结算：庄家补牌后返回终局与庄家亮牌（P0-1）', async () => {
    setDeck(
      c('10'),
      c('9', 'H'),
      c('3'),
      c('2', 'H'),
      c('3', 'D'),
      c('4', 'D'),
    );
    const started = await service.startGame(1);
    const view = await service.act(1, started.sessionId, 'stand');
    expect(view.status).toBe('finished');
    expect(view.result).toBe('win');
    // 庄家 3+2=5 → 补 3D(8) → 补 4D(12) → 牌堆耗尽停牌
    expect(view.dealerScore).toBe(12);
    expect(view.dealerHand).toHaveLength(4);
  });

  it('非法 action 返回 400 且不落库（P1-1）', async () => {
    setDeck(c('10'), c('9', 'H'), c('3'), c('2', 'H'));
    const started = await service.startGame(1);
    await expect(
      service.act(1, started.sessionId, 'bogus' as unknown as BlackjackAction),
    ).rejects.toThrow(BadRequestException);
    expect(recordRound).not.toHaveBeenCalled();
  });

  it('终局后同名玩家重放 act 返回缓存终局视图（幂等），他人操作 403（P1-4）', async () => {
    setDeck(c('10'), c('9', 'H'), c('3'), c('2', 'H'), c('3', 'D'));
    const started = await service.startGame(1);
    const final = await service.act(1, started.sessionId, 'stand');
    expect(final.status).toBe('finished');
    expect(final.result).toBe('win');

    // 幂等重放：不再返回 404/400，返回同一终局视图，且不重复落库
    const replay = await service.act(1, started.sessionId, 'hit');
    expect(replay).toEqual(final);
    expect(replay.status).toBe('finished');
    expect(recordRound).toHaveBeenCalledTimes(1);

    // 他人操作终局会话 → 403
    await expect(service.act(2, started.sessionId, 'hit')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('重放缓存 LRU：超上限淘汰最久未使用，被淘汰会话重放 404、未淘汰仍幂等重放（P2）', async () => {
    service = new BlackjackService(
      { recordRound } as unknown as GameRecordService,
      2,
    );
    const decks = [
      [c('10'), c('9', 'H'), c('3'), c('2', 'H'), c('3', 'D')],
      [c('9'), c('8', 'H'), c('K'), c('2', 'H'), c('3', 'D')],
      [c('5'), c('9', 'H'), c('10'), c('2', 'H'), c('3', 'D')],
    ];
    const sessionIds: string[] = [];
    for (const deck of decks) {
      setDeck(...deck);
      const started = await service.startGame(1);
      sessionIds.push(started.sessionId);
      await service.act(1, started.sessionId, 'stand');
    }
    // 第 1 局（最久未使用）已被淘汰 → 重放 404（与服务重启失效同口径）
    await expect(service.act(1, sessionIds[0], 'stand')).rejects.toThrow(
      NotFoundException,
    );
    // 第 2、3 局仍在缓存 → 幂等重放终局视图
    const replay2 = await service.act(1, sessionIds[1], 'stand');
    expect(replay2.status).toBe('finished');
    const replay3 = await service.act(1, sessionIds[2], 'stand');
    expect(replay3.status).toBe('finished');
  });

  it('落库失败恢复：会话回滚到 act 前，重试同一动作可完成终局（P1-4）', async () => {
    setDeck(c('10'), c('9', 'H'), c('3'), c('2', 'H'), c('3', 'D'));
    const started = await service.startGame(1);
    recordRound.mockRejectedValueOnce(new Error('db down'));
    await expect(service.act(1, started.sessionId, 'stand')).rejects.toThrow(
      'db down',
    );

    // 会话未被移除（已回滚到 act 前），重试同一动作 → 正常终局
    const view = await service.act(1, started.sessionId, 'stand');
    expect(view.status).toBe('finished');
    expect(view.result).toBe('win');
    expect(recordRound).toHaveBeenCalledTimes(2);
  });
});
