import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BlackjackRoundEntity } from './blackjack-round.entity.js';
import type { CardSnapshot } from '../common/cards/snapshot.js';
import { RoundDetail } from '../game-record/round-detail-writer.js';

export interface BlackjackRoundDetail extends RoundDetail {
  v: number;
  playerFinalHand: CardSnapshot;
  dealerFinalHand: CardSnapshot;
  playerFinalScore: number;
  dealerFinalScore: number;
}

/** 21 点明细写入器：由 GameRecordService.recordRound 在事务内调用 */
@Injectable()
export class BlackjackRoundWriter {
  readonly gameType = 'blackjack';

  async write(
    manager: EntityManager,
    gameRecordId: number,
    detail: RoundDetail,
  ): Promise<void> {
    // 快照来自数据库还原，类型层面的非空声明不保证运行时成立，校验按 wire 形状进行
    const round = detail as Omit<
      BlackjackRoundDetail,
      'playerFinalHand' | 'dealerFinalHand'
    > & {
      playerFinalHand?: BlackjackRoundDetail['playerFinalHand'];
      dealerFinalHand?: BlackjackRoundDetail['dealerFinalHand'];
    };
    if (
      round.v !== 1 ||
      !Array.isArray(round.playerFinalHand?.cards) ||
      !Array.isArray(round.dealerFinalHand?.cards)
    ) {
      throw new BadRequestException('21 点对局明细快照结构不合法');
    }
    await manager.save(BlackjackRoundEntity, {
      gameRecordId,
      playerFinalHand: round.playerFinalHand,
      dealerFinalHand: round.dealerFinalHand,
      playerFinalScore: round.playerFinalScore,
      dealerFinalScore: round.dealerFinalScore,
    });
  }
}
