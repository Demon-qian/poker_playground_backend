import { DataSource, EntityManager, Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import {
  GameRecordService,
  type RecordRoundInput,
} from '../src/game-record/game-record.service.js';
import { GameRecordEntity } from '../src/game-record/game-record.entity.js';
import type { RoundDetailWriter } from '../src/game-record/round-detail-writer.js';

function buildInput(
  overrides: Partial<RecordRoundInput> = {},
): RecordRoundInput {
  return {
    sessionId: 'session-1',
    gameType: 'blackjack',
    playerId: 1,
    result: 'win',
    startedAt: new Date('2026-11-18T00:00:00.000Z'),
    endedAt: new Date('2026-11-18T00:05:00.000Z'),
    detail: { v: 1 },
    ...overrides,
  };
}

describe('GameRecordService.recordRound', () => {
  let service: GameRecordService;
  let recordsRepository: { findOne: ReturnType<typeof vi.fn> };
  let transaction: ReturnType<typeof vi.fn>;
  let manager: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let writer: {
    gameType: 'blackjack';
    write: Mock<RoundDetailWriter['write']>;
  };

  beforeEach(() => {
    recordsRepository = { findOne: vi.fn() };
    manager = {
      findOne: vi.fn(() => Promise.resolve(null)),
      save: vi.fn((_entity: unknown, data: Record<string, unknown>) =>
        Promise.resolve({
          ...data,
          id: 42,
        }),
      ),
      query: vi.fn(() => Promise.resolve(undefined)),
    };
    transaction = vi.fn(
      async (callback: (m: EntityManager) => Promise<unknown>) =>
        callback(manager as unknown as EntityManager),
    );
    writer = {
      gameType: 'blackjack',
      write: vi.fn(() => Promise.resolve(undefined)),
    };

    service = new GameRecordService(
      recordsRepository as unknown as Repository<GameRecordEntity>,
      { transaction } as unknown as DataSource,
      { get: vi.fn(() => writer) } as never,
    );
  });

  it('正常结算：写入记录 + 明细 + 统计自增', async () => {
    recordsRepository.findOne.mockResolvedValue(null);

    const result = await service.recordRound(buildInput());

    expect(result.alreadyRecorded).toBe(false);
    expect(result.record.id).toBe(42);
    expect(manager.save).toHaveBeenCalledTimes(1);
    expect(writer.write.mock.calls[0]).toEqual([manager, 42, { v: 1 }]);
    // 统计两段式：INSERT IGNORE 建行 + UPDATE 增量
    expect(manager.query).toHaveBeenCalledTimes(2);
    const [insertSql, insertParams] = manager.query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(insertSql).toContain('INSERT IGNORE INTO player_game_stats');
    expect(insertParams).toEqual([1, 'blackjack']);
    const [updateSql, updateParams] = manager.query.mock.calls[1] as [
      string,
      unknown[],
    ];
    expect(updateSql).toContain('UPDATE player_game_stats');
    expect(updateParams).toEqual([1, 1, 0, 0, 1, 'blackjack']);
  });

  it('幂等命中：session_id 已存在时直接返回，不再写入', async () => {
    const existing = { id: 7, sessionId: 'session-1' } as GameRecordEntity;
    recordsRepository.findOne.mockResolvedValue(existing);

    const result = await service.recordRound(buildInput());

    expect(result.alreadyRecorded).toBe(true);
    expect(result.record.id).toBe(7);
    expect(transaction.mock.calls.length).toBe(0);
    expect(writer.write.mock.calls.length).toBe(0);
    expect(manager.query.mock.calls.length).toBe(0);
  });

  it('并发兜底：事务内触发唯一索引冲突时回查并标记幂等命中', async () => {
    const record = { id: 9, sessionId: 'session-1' } as GameRecordEntity;
    recordsRepository.findOne
      .mockResolvedValueOnce(null) // 事务前检查：未落库
      .mockResolvedValueOnce(record); // 冲突后回查
    manager.save.mockRejectedValueOnce({ code: 'ER_DUP_ENTRY' });

    const result = await service.recordRound(buildInput());

    expect(result.alreadyRecorded).toBe(true);
    expect(result.record.id).toBe(9);
    expect(manager.query.mock.calls.length).toBe(0);
  });
});

describe('GameRecordService.listHistory', () => {
  it('游标分页：满页时返回 nextCursor', async () => {
    const rows = [
      { id: 30 },
      { id: 20 },
      { id: 10 },
    ] as unknown as GameRecordEntity[];
    const queryBuilder = {
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getMany: vi.fn(() => Promise.resolve(rows)),
    };
    const recordsRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(() => queryBuilder),
    };
    const service = new GameRecordService(
      recordsRepository as unknown as Repository<GameRecordEntity>,
      {} as DataSource,
      {} as never,
    );

    const page = await service.listHistory(1, { limit: 2 });

    expect(queryBuilder.take).toHaveBeenCalledWith(3);
    expect(page.items.map((r) => r.id)).toEqual([30, 20]);
    expect(page.nextCursor).toBe(20);
  });

  it('未满页时 nextCursor 为 null', async () => {
    const rows = [{ id: 5 }] as unknown as GameRecordEntity[];
    const queryBuilder = {
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getMany: vi.fn(() => Promise.resolve(rows)),
    };
    const recordsRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(() => queryBuilder),
    };
    const service = new GameRecordService(
      recordsRepository as unknown as Repository<GameRecordEntity>,
      {} as DataSource,
      {} as never,
    );

    const page = await service.listHistory(1, { limit: 20 });

    expect(page.items.length).toBe(1);
    expect(page.nextCursor).toBeNull();
  });
});
