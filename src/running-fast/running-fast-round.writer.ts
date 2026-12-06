import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { RunningFastRoundEntity } from './running-fast-round.entity.js';
import type { CardSnapshot } from '../common/cards/snapshot.js';
import { RoundDetail } from '../game-record/round-detail-writer.js';

export interface RunningFastRoundDetail extends RoundDetail {
  v: number;
  finalHand: CardSnapshot;
  opponents: {
    v: number;
    opponents: Array<{ botId: string; rank: number; remaining: number }>;
  };
}

/** 跑得快明细写入器：由 GameRecordService.recordRound 在事务内调用 */
@Injectable()
export class RunningFastRoundWriter {
  readonly gameType = 'running-fast';

  async write(
    manager: EntityManager,
    gameRecordId: number,
    detail: RoundDetail,
  ): Promise<void> {
    // 快照来自数据库还原，类型层面的非空声明不保证运行时成立，校验按 wire 形状进行
    const round = detail as Omit<
      RunningFastRoundDetail,
      'finalHand' | 'opponents'
    > & {
      finalHand?: RunningFastRoundDetail['finalHand'];
      opponents?: RunningFastRoundDetail['opponents'];
    };
    if (
      round.v !== 1 ||
      !Array.isArray(round.finalHand?.cards) ||
      !Array.isArray(round.opponents?.opponents)
    ) {
      throw new BadRequestException('跑得快对局明细快照结构不合法');
    }
    await manager.save(RunningFastRoundEntity, {
      gameRecordId,
      finalHand: round.finalHand,
      opponents: round.opponents,
    });
  }
}
