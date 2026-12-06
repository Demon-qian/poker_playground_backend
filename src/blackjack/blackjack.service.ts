import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  FINISHED_VIEW_CACHE_LIMIT,
  LruCache,
} from '../common/session-cache.js';
import { GameRecordService } from '../game-record/index.js';
import type { GameResult } from '../game-record/index.js';
import { createShuffledDeck } from '../common/cards/deck.js';
import { toSnapshot } from '../common/cards/snapshot.js';
import type { BlackjackRoundDetail } from './blackjack-round.writer.js';
import type { BlackjackAction } from './dto/blackjack.dto.js';
import { dealerShouldHit } from './rules/dealer.js';
import { calculateHandScore, isBlackjack, isBust } from './rules/hand.js';
import type { Card } from './rules/hand.js';
import { judgeRound } from './rules/judge.js';

/**
 * 21 点应用层：对局生命周期编排（开局 / 要牌 / 停牌 / 结算落库）。
 * 只负责流程编排与权限校验，点数、庄家策略、胜负判定一律委托 rules/ 纯函数层。
 * 会话存内存（首期限制，见 docs/architecture.md），服务重启即失效。
 *
 * 结算故障语义（P1-4 整改）：
 * - 结算成功（落库完成）后保留终局视图快照：同名玩家重复 act 终局会话 → 幂等重放返回缓存视图，
 *   不再返回 404/400；他人操作仍返回 403
 * - sessions.delete 移到 recordRound 成功之后：落库失败时恢复 act 前的 deck/hands/status
 *   快照并原样抛错，客户端可安全重试同一动作
 */
@Injectable()
export class BlackjackService {
  /** sessionId → 对局会话（结算成功后移除） */
  private readonly sessions = new Map<string, BlackjackSession>();
  /** sessionId → 终局视图快照（结算落库成功后写入，供同名玩家幂等重放；LRU 上限淘汰，
   *  淘汰后重放 404 与服务重启失效同口径；随服务重启清空） */
  private readonly finishedViews: LruCache<
    string,
    { playerId: number; view: BlackjackStateView }
  >;

  constructor(
    private readonly gameRecordService: GameRecordService,
    /** LRU 上限（@Optional：DI 未提供时用默认；测试注入小值便于构造淘汰场景） */
    @Optional()
    private readonly finishedViewCacheLimit: number = FINISHED_VIEW_CACHE_LIMIT,
  ) {
    this.finishedViews = new LruCache(finishedViewCacheLimit);
  }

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

    // 任一方天牌直接终局（开局即发牌，快照即当前发牌结果）
    if (isBlackjack(session.playerHand) || isBlackjack(session.dealerHand)) {
      const outcome = judgeRound(session.playerHand, session.dealerHand);
      return this.finish(session, outcome, {
        deck: [...session.deck],
        playerHand: [...session.playerHand],
        dealerHand: [...session.dealerHand],
      });
    }
    return this.toView(session, false, null);
  }

  async act(
    playerId: number,
    sessionId: string,
    action: BlackjackAction,
  ): Promise<BlackjackStateView> {
    // 终局会话幂等重放：先于 sessions 查找（结算成功后会话已移除，只留终局视图）
    const finished = this.finishedViews.get(sessionId);
    if (finished) {
      if (finished.playerId !== playerId) {
        throw new ForbiddenException('不能操作他人的对局');
      }
      return finished.view;
    }
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new NotFoundException(
        '对局不存在或已结束（服务重启后旧会话失效，请重新开局）',
      );
    }
    if (session.playerId !== playerId) {
      throw new ForbiddenException('不能操作他人的对局');
    }
    if (session.status !== 'player_turn') {
      throw new BadRequestException('对局已结束');
    }
    // 入参静态类型是合法字面量联合，但运行时来自客户端请求，按 unknown 重新校验
    const rawAction: unknown = action;
    if (rawAction !== 'hit' && rawAction !== 'stand') {
      throw new BadRequestException(`无效的操作类型: ${String(rawAction)}`);
    }

    // act 前快照：结算落库失败时恢复到此状态，客户端可重试同一动作
    const snapshot = {
      deck: [...session.deck],
      playerHand: [...session.playerHand],
      dealerHand: [...session.dealerHand],
    };
    try {
      return action === 'hit'
        ? await this.hit(session, snapshot)
        : await this.stand(session, snapshot);
    } catch (e) {
      this.restoreSession(session, snapshot);
      throw e;
    }
  }

  private async hit(
    session: BlackjackSession,
    snapshot: SessionSnapshot,
  ): Promise<BlackjackStateView> {
    session.playerHand.push(session.deck.pop()!);
    if (isBust(session.playerHand)) {
      return this.finish(session, 'lose', snapshot);
    }
    return this.toView(session, false, null);
  }

  private async stand(
    session: BlackjackSession,
    snapshot: SessionSnapshot,
  ): Promise<BlackjackStateView> {
    while (session.deck.length > 0 && dealerShouldHit(session.dealerHand)) {
      session.dealerHand.push(session.deck.pop()!);
    }
    const outcome = judgeRound(session.playerHand, session.dealerHand);
    return this.finish(session, outcome, snapshot);
  }

  /** act 前会话快照（深拷贝 deck/hands，落库失败恢复用） */
  private restoreSession(
    session: BlackjackSession,
    snapshot: SessionSnapshot,
  ): void {
    session.deck = [...snapshot.deck];
    session.playerHand = [...snapshot.playerHand];
    session.dealerHand = [...snapshot.dealerHand];
    session.status = 'player_turn';
  }

  /**
   * 结算：置终态并组装终局视图，recordRound 成功（幂等落库）后才移除内存会话
   * 并写入终局视图快照（供同名玩家幂等重放）；落库失败则恢复 act 前快照并原样抛错。
   */
  private async finish(
    session: BlackjackSession,
    outcome: GameResult,
    snapshot: SessionSnapshot,
  ): Promise<BlackjackStateView> {
    session.status = 'finished';
    const view = this.toView(session, true, outcome);
    try {
      await this.gameRecordService.recordRound({
        sessionId: session.sessionId,
        gameType: 'blackjack',
        playerId: session.playerId,
        result: outcome,
        startedAt: session.startedAt,
        endedAt: new Date(),
        detail: this.toRoundDetail(session),
      });
    } catch (e) {
      // 落库失败：恢复 act 前状态，会话保留（客户端可重试同一动作）
      this.restoreSession(session, snapshot);
      throw e;
    }
    this.finishedViews.set(session.sessionId, {
      playerId: session.playerId,
      view: {
        ...view,
        playerHand: [...view.playerHand],
        dealerHand: [...view.dealerHand],
      },
    });
    this.sessions.delete(session.sessionId);
    return view;
  }

  private toRoundDetail(session: BlackjackSession): BlackjackRoundDetail {
    return {
      v: 1,
      playerFinalHand: toSnapshot(session.playerHand),
      dealerFinalHand: toSnapshot(session.dealerHand),
      playerFinalScore: calculateHandScore(session.playerHand),
      dealerFinalScore: calculateHandScore(session.dealerHand),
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

/** act 前会话快照：落库失败时恢复，保证客户端可重试同一动作 */
export interface SessionSnapshot {
  deck: Card[];
  playerHand: Card[];
  dealerHand: Card[];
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
