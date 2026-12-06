import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { GameRecordEntity } from './game-record.entity.js';
import {
  RoundDetail,
  RoundDetailWriterRegistry,
} from './round-detail-writer.js';

export type GameResult = 'win' | 'lose' | 'draw';

export interface RecordRoundInput {
  /** 对局会话 ID（UUID），幂等键 */
  sessionId: string;
  gameType: string;
  playerId: number;
  result: GameResult;
  startedAt: Date;
  endedAt: Date;
  detail: RoundDetail;
}

export interface RecordRoundResult {
  record: GameRecordEntity;
  /** true 表示该 session_id 已落过库（幂等命中），统计未重复自增 */
  alreadyRecorded: boolean;
}

export interface HistoryQueryOptions {
  gameType?: string;
  beforeId?: number;
  limit?: number;
}

export interface HistoryPage {
  items: GameRecordEntity[];
  nextCursor: number | null;
}

function isDuplicateEntryError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'ER_DUP_ENTRY'
  );
}

/** 对局记录唯一写入入口：其他模块禁止直接写 game_record / 明细表 / player_game_stats */
@Injectable()
export class GameRecordService {
  constructor(
    @InjectRepository(GameRecordEntity)
    private readonly recordsRepository: Repository<GameRecordEntity>,
    private readonly dataSource: DataSource,
    private readonly writerRegistry: RoundDetailWriterRegistry,
  ) {}

  /**
   * 对局结算落库（game_record + 游戏明细 + 统计，同一事务）。
   * 幂等保障三层：事务前查询 → 事务内复查 → session_id 唯一索引兜底。
   */
  async recordRound(input: RecordRoundInput): Promise<RecordRoundResult> {
    const existing = await this.recordsRepository.findOne({
      where: { sessionId: input.sessionId },
    });
    if (existing) {
      return { record: existing, alreadyRecorded: true };
    }

    const writer = this.writerRegistry.get(input.gameType);

    try {
      const record = await this.dataSource.transaction(async (manager) => {
        const again = await manager.findOne(GameRecordEntity, {
          where: { sessionId: input.sessionId },
        });
        if (again) {
          return again;
        }
        const saved = await manager.save(GameRecordEntity, {
          sessionId: input.sessionId,
          gameType: input.gameType,
          playerId: input.playerId,
          result: input.result,
          startedAt: input.startedAt,
          endedAt: input.endedAt,
        });
        await writer.write(manager, saved.id, input.detail);
        await this.upsertStats(
          manager,
          input.playerId,
          input.gameType,
          input.result,
        );
        return saved;
      });
      return { record, alreadyRecorded: false };
    } catch (error) {
      if (isDuplicateEntryError(error)) {
        const record = await this.recordsRepository.findOne({
          where: { sessionId: input.sessionId },
        });
        if (record) {
          return { record, alreadyRecorded: true };
        }
      }
      throw error;
    }
  }

  /** 历史记录游标分页：WHERE id < before_id ORDER BY id DESC，不使用 OFFSET */
  async listHistory(
    playerId: number,
    options: HistoryQueryOptions = {},
  ): Promise<HistoryPage> {
    const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
    const qb = this.recordsRepository
      .createQueryBuilder('record')
      .where('record.playerId = :playerId', { playerId })
      .orderBy('record.id', 'DESC')
      .take(limit + 1);
    if (options.gameType) {
      qb.andWhere('record.gameType = :gameType', {
        gameType: options.gameType,
      });
    }
    if (options.beforeId) {
      qb.andWhere('record.id < :beforeId', { beforeId: options.beforeId });
    }
    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  /**
   * 统计自增：INSERT IGNORE 建行 + UPDATE 增量（两步在同一事务内）。
   * 不用 ON DUPLICATE KEY UPDATE：MySQL 8 行别名语法下旧行列引用有歧义问题。
   */
  private async upsertStats(
    manager: EntityManager,
    playerId: number,
    gameType: string,
    result: GameResult,
  ): Promise<void> {
    await manager.query(
      `INSERT IGNORE INTO player_game_stats (player_id, game_type) VALUES (?, ?)`,
      [playerId, gameType],
    );
    await manager.query(
      `UPDATE player_game_stats
         SET total_games = total_games + ?,
             win_count = win_count + ?,
             lose_count = lose_count + ?,
             draw_count = draw_count + ?,
             updated_at = UTC_TIMESTAMP(3)
       WHERE player_id = ? AND game_type = ?`,
      [
        1,
        result === 'win' ? 1 : 0,
        result === 'lose' ? 1 : 0,
        result === 'draw' ? 1 : 0,
        playerId,
        gameType,
      ],
    );
  }
}
