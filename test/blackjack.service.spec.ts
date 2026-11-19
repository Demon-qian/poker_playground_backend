import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlackjackService } from '../src/blackjack/blackjack.service.js';
import type { BlackjackAction } from '../src/blackjack/dto/blackjack.dto.js';
import type { Card } from '../src/blackjack/rules/hand.js';
import type { GameRecordService, RecordRoundInput } from '../src/game-record/game-record.service.js';

/** 注入固定牌堆：按发牌顺序（玩家 2 张 → 庄家 2 张 → 补牌序列） */
const deckState = vi.hoisted(() => ({ cards: [] as unknown[] }));
vi.mock('../src/blackjack/rules/deck.js', () => ({
  createShuffledDeck: () => [...deckState.cards],
}));

function c(rank: Card['rank'], suit: Card['suit'] = 'S'): Card {
  return { rank, suit };
}

function setDeck(...dealOrder: Card[]): void {
  // startGame 依次从牌堆顶 pop，故倒序存储
  deckState.cards = [...dealOrder].reverse();
}

describe('BlackjackService 终局状态与结算（P0-1 / P1-2 / P1-1）', () => {
  let recordRound: ReturnType<typeof vi.fn<Promise<unknown>, [RecordRoundInput]>>;
  let service: BlackjackService;

  beforeEach(() => {
    recordRound = vi.fn(async (_input: RecordRoundInput) => ({ record: {}, alreadyRecorded: false }));
    service = new BlackjackService({ recordRound } as unknown as GameRecordService);
  });

  it('天牌开局即终局并结算 win（P0-1）', async () => {
    setDeck(c('A'), c('K', 'H'), c('2'), c('3', 'H'));
    const view = await service.startGame(1);
    expect(view.status).toBe('finished');
    expect(view.result).toBe('win');
    expect(view.dealerScore).not.toBeNull();

    expect(recordRound).toHaveBeenCalledTimes(1);
    const input = recordRound.mock.calls[0][0] as RecordRoundInput;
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
    setDeck(c('10'), c('9', 'H'), c('3'), c('2', 'H'), c('3', 'D'), c('4', 'D'));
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
    await expect(service.act(1, started.sessionId, 'bogus' as unknown as BlackjackAction)).rejects.toThrow(
      BadRequestException,
    );
    expect(recordRound).not.toHaveBeenCalled();
  });

  it('终局后再次操作返回 404（会话已移除）', async () => {
    setDeck(c('10'), c('9', 'H'), c('3'), c('2', 'H'), c('3', 'D'));
    const started = await service.startGame(1);
    await service.act(1, started.sessionId, 'stand');
    await expect(service.act(1, started.sessionId, 'hit')).rejects.toThrow(NotFoundException);
  });

  it('落库失败时会话已先移除，后续请求 404（P1-2）', async () => {
    setDeck(c('10'), c('9', 'H'), c('3'), c('2', 'H'), c('3', 'D'));
    const started = await service.startGame(1);
    recordRound.mockRejectedValueOnce(new Error('db down'));
    await expect(service.act(1, started.sessionId, 'stand')).rejects.toThrow('db down');
    await expect(service.act(1, started.sessionId, 'stand')).rejects.toThrow(NotFoundException);
  });
});
