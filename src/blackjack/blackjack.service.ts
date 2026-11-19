import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { GameRecordService } from '../game-record/index.js';
import type { GameResult } from '../game-record/index.js';
import type { CardSnapshot } from './blackjack-round.entity.js';
import type { BlackjackRoundDetail } from './blackjack-round.writer.js';
import type { BlackjackAction } from './dto/blackjack.dto.js';
import { createShuffledDeck } from './rules/deck.js';
import { dealerShouldHit } from './rules/dealer.js';
import { calculateHandScore, isBlackjack, isBust } from './rules/hand.js';
import type { Card } from './rules/hand.js';
import { judgeRound } from './rules/judge.js';

/**
 * 21 点应用层：对局生命周期编排（开局 / 要牌 / 停牌 / 结算落库）。
 * 只负责流程编排与权限校验，点数、庄家策略、胜负判定一律委托 rules/ 纯函数层。
 * 会话存内存（首期限制，见 docs/architecture.md），服务重启即失效。
 */
@Injectable()
export class BlackjackService {
  /** sessionId → 对局会话 */
  private readonly sessions = new Map<string, BlackjackSession>();

  constructor(private readonly gameRecordService: GameRecordService) {}

  async startGame(playerId: number): Promise<BlackjackStateView> {
    const deck = createShuffledDeck();
    const session: BlackjackSession = {
      sessionId: randomUUID(),
      playerId,
      deck,
      playerHand: [deck.pop()!, deck.pop()!],
      dealerHand: [deck.pop()!, deck.pop()!],
      status: 'player_turn',
      startedAt: new Date(),
    };
    this.sessions.set(session.sessionId, session);

    // 任一方天牌直接终局
    if (isBlackjack(session.playerHand) || isBlackjack(session.dealerHand)) {
      const outcome = judgeRound(session.playerHand, session.dealerHand);
      return this.finish(session, outcome);
    }
    return this.toView(session, false, null);
  }

  async act(
    playerId: number,
    sessionId: string,
    action: BlackjackAction,
  ): Promise<BlackjackStateView> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new NotFoundException('对局不存在或已结束（服务重启后旧会话失效，请重新开局）');
    }
    if (session.playerId !== playerId) {
      throw new ForbiddenException('不能操作他人的对局');
    }
    if (session.status !== 'player_turn') {
      throw new BadRequestException('对局已结束');
    }
    if (action !== 'hit' && action !== 'stand') {
      throw new BadRequestException(`无效的操作类型: ${String(action)}`);
    }
    return action === 'hit' ? this.hit(session) : this.stand(session);
  }

  private async hit(session: BlackjackSession): Promise<BlackjackStateView> {
    session.playerHand.push(session.deck.pop()!);
    if (isBust(session.playerHand)) {
      return this.finish(session, 'lose');
    }
    return this.toView(session, false, null);
  }

  private async stand(session: BlackjackSession): Promise<BlackjackStateView> {
    while (session.deck.length > 0 && dealerShouldHit(session.dealerHand)) {
      session.dealerHand.push(session.deck.pop()!);
    }
    const outcome = judgeRound(session.playerHand, session.dealerHand);
    return this.finish(session, outcome);
  }

  /**
   * 结算：先置终态并移除内存会话（并发请求无法二次推进状态），
   * 再通过 GameRecordService 幂等落库（game_record + 明细 + 统计）。
   */
  private async finish(session: BlackjackSession, outcome: GameResult): Promise<BlackjackStateView> {
    session.status = 'finished';
    this.sessions.delete(session.sessionId);
    await this.gameRecordService.recordRound({
      sessionId: session.sessionId,
      gameType: 'blackjack',
      playerId: session.playerId,
      result: outcome,
      startedAt: session.startedAt,
      endedAt: new Date(),
      detail: this.toRoundDetail(session),
    });
    return this.toView(session, true, outcome);
  }

  private toRoundDetail(session: BlackjackSession): BlackjackRoundDetail {
    return {
      v: 1,
      playerFinalHand: this.toSnapshot(session.playerHand),
      dealerFinalHand: this.toSnapshot(session.dealerHand),
      playerFinalScore: calculateHandScore(session.playerHand),
      dealerFinalScore: calculateHandScore(session.dealerHand),
    };
  }

  private toSnapshot(cards: Card[]): CardSnapshot {
    return {
      v: 1,
      cards: cards.map((card) => ({ rank: card.rank, suit: card.suit })),
    };
  }

  /**
   * 组装前端可见状态：
   * - 玩家回合只返回庄家明牌（第一张），不泄露暗牌
   * - 终局返回庄家全部手牌与胜负结果
   */
  private toView(
    session: BlackjackSession,
    revealDealer: boolean,
    result: GameResult | null,
  ): BlackjackStateView {
    return {
      sessionId: session.sessionId,
      status: session.status,
      playerHand: session.playerHand,
      playerScore: calculateHandScore(session.playerHand),
      dealerHand: revealDealer ? session.dealerHand : [session.dealerHand[0]],
      dealerScore: revealDealer ? calculateHandScore(session.dealerHand) : null,
      result,
    };
  }
}

export interface BlackjackSession {
  sessionId: string;
  playerId: number;
  deck: Card[];
  playerHand: Card[];
  dealerHand: Card[];
  status: 'player_turn' | 'finished';
  startedAt: Date;
}

export interface BlackjackStateView {
  sessionId: string;
  status: 'player_turn' | 'finished';
  playerHand: Card[];
  playerScore: number;
  /** 玩家回合为庄家明牌（1 张），终局为全部手牌 */
  dealerHand: Card[];
  /** 终局才有值 */
  dealerScore: number | null;
  /** 终局才有值 */
  result: GameResult | null;
}
