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
import { cardKey } from '../common/cards/card-key.js';
import { toSnapshot } from '../common/cards/snapshot.js';
import { isRank, isSuit } from '../common/cards/types.js';
import type { Card } from '../common/cards/types.js';
import type { RunningFastRoundDetail } from './running-fast-round.writer.js';
import type { RunningFastActionInput } from './dto/running-fast.dto.js';
import { dealHands } from './rules/deal.js';
import { identifyCombo } from './rules/combo.js';
import { checkLegalPlay } from './rules/legal-moves.js';
import type { IllegalPlayReason } from './rules/legal-moves.js';
import { botChoosePlay } from './rules/strategy.js';
import { RANK_VALUES, nextSeat } from './rules/types.js';
import type {
  BotSeatId,
  Combo,
  GameAction,
  SeatId,
  TablePlay,
} from './rules/types.js';

const BOT_SEATS: BotSeatId[] = ['bot-1', 'bot-2'];

/** 非法出牌原因 → 用户可读文案（错误粒度收口在应用层） */
const ILLEGAL_PLAY_MESSAGE: Record<IllegalPlayReason, string> = {
  'invalid-combo':
    '出牌不合法：牌型不符合规则（首期牌型：单张/对子/三张/顺子/炸弹）',
  'not-in-hand': '出牌不合法：手牌中没有这些牌',
  'cannot-beat': '出牌不合法：压不起上家的牌',
};

/**
 * 跑得快应用层：三人回合制会话编排（开局 / 真人出牌 / bot 连续行动 / 结算落库）。
 * 只负责流程编排、权限与合法性校验，牌型识别、压制比较、合法动作枚举、bot 决策一律委托 rules/。
 * 会话存内存（首期限制，见 docs/architecture.md），服务重启即失效。
 *
 * 结算故障语义（P1-4 整改）：
 * - 结算成功（落库完成）后保留终局视图快照：同名玩家重复 act 终局会话 → 幂等重放返回缓存视图，
 *   不再返回 404/400；他人操作仍返回 403
 * - sessions.delete 移到 recordRound 成功之后：落库失败时恢复 act 前的 hands/turn/table/status
 *   快照并原样抛错，客户端可安全重试同一动作
 */
@Injectable()
export class RunningFastService {
  /** sessionId → 对局会话（结算成功后移除） */
  private readonly sessions = new Map<string, RunningFastSession>();
  /** sessionId → 终局视图快照（结算落库成功后写入，供同名玩家幂等重放；LRU 上限淘汰，
   *  淘汰后重放 404 与服务重启失效同口径；随服务重启清空） */
  private readonly finishedViews: LruCache<
    string,
    { playerId: number; view: RunningFastStateView }
  >;

  constructor(
    private readonly gameRecordService: GameRecordService,
    /** LRU 上限（@Optional：DI 未提供时用默认；测试注入小值便于构造淘汰场景） */
    @Optional()
    private readonly finishedViewCacheLimit: number = FINISHED_VIEW_CACHE_LIMIT,
  ) {
    this.finishedViews = new LruCache(finishedViewCacheLimit);
  }

  async startGame(playerId: number): Promise<RunningFastStateView> {
    const { hands } = dealHands();
    const session: RunningFastSession = {
      sessionId: randomUUID(),
      playerId,
      startedAt: new Date(),
      hands,
      turn: 'player',
      table: null,
      status: 'in_progress',
      result: null,
    };
    this.sessions.set(session.sessionId, session);
    return this.toView(session);
  }

  async act(
    playerId: number,
    sessionId: string,
    input: RunningFastActionInput,
  ): Promise<RunningFastStateView> {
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
    if (session.status !== 'in_progress') {
      throw new BadRequestException('对局已结束');
    }
    if (session.turn !== 'player') {
      throw new BadRequestException('还未轮到你出牌');
    }
    // 入参静态类型是合法字面量联合，但运行时来自客户端请求，按 wire 形状重新校验
    const rawType = (input as { type?: unknown } | undefined)?.type;
    if (rawType !== 'play' && rawType !== 'pass') {
      throw new BadRequestException(`无效的动作类型: ${String(rawType)}`);
    }

    // act 前快照：任何一步失败（含结算落库失败）恢复到此状态，客户端可重试同一动作
    const snapshot = this.snapshotSession(session);
    try {
      this.applyAction(session, 'player', this.toAction(input, session));

      // 真人出完手牌直接获胜
      if (session.hands.player.length === 0) {
        return await this.finish(session, 'win', 'player', snapshot);
      }

      // 推进 bot 行动，直到重新轮到真人或对局结束
      await this.runBots(session, snapshot);
      return this.toView(session);
    } catch (e) {
      this.restoreSession(session, snapshot);
      throw e;
    }
  }

  /** 解析并校验真人动作：出牌须为合法牌型且能压上家（自由出牌权时不允许过） */
  private toAction(
    input: RunningFastActionInput,
    session: RunningFastSession,
  ): GameAction {
    if (input.type === 'pass') {
      if (!session.table || session.table.seat === 'player') {
        throw new BadRequestException('你拥有自由出牌权，必须出牌');
      }
      return { type: 'pass' };
    }

    const cards = this.parseCards(input.cards);
    const result = checkLegalPlay(
      session.hands.player,
      session.table,
      'player',
      cards,
    );
    if (!result.ok) {
      throw new BadRequestException(ILLEGAL_PLAY_MESSAGE[result.reason]);
    }
    return { type: 'play', cards };
  }

  /** 校验请求里的牌格式、去重，并确认这些牌都在真人手上 */
  private parseCards(input: Array<{ rank: string; suit: string }>): Card[] {
    if (!Array.isArray(input) || input.length === 0) {
      throw new BadRequestException('出牌不能为空');
    }
    const keys = new Set<string>();
    const cards: Card[] = [];
    for (const raw of input) {
      // 数组元素运行时可能为 null/undefined，按可空形状校验
      const item = raw as { rank: string; suit: string } | undefined;
      if (!item || !isRank(item.rank) || !isSuit(item.suit)) {
        throw new BadRequestException(`牌不合法: ${JSON.stringify(item)}`);
      }
      const card: Card = { rank: item.rank, suit: item.suit };
      const key = cardKey(card);
      if (keys.has(key)) {
        throw new BadRequestException('出牌含重复的牌');
      }
      keys.add(key);
      cards.push(card);
    }
    return cards;
  }

  /** 应用一个动作：出牌则从该座位手牌移除并更新桌面，过牌则直接推进回合 */
  private applyAction(
    session: RunningFastSession,
    seat: SeatId,
    action: GameAction,
  ): void {
    if (action.type === 'pass') {
      session.turn = nextSeat(session.turn);
      return;
    }
    const played = new Set(action.cards.map(cardKey));
    session.hands[seat] = session.hands[seat].filter(
      (card) => !played.has(cardKey(card)),
    );
    session.table = { seat, combo: identifyCombo(action.cards)! };
    session.turn = nextSeat(session.turn);
  }

  /**
   * bot 连续行动：每个 bot 依贪心策略出牌或过牌，直到重新轮到真人。
   * bot 出完手牌即获胜（真人败），对局立即结束。
   */
  private async runBots(
    session: RunningFastSession,
    snapshot: SessionSnapshot,
  ): Promise<void> {
    while (session.status === 'in_progress' && session.turn !== 'player') {
      const seat = session.turn;
      const play = botChoosePlay(session.hands[seat], session.table, seat);
      if (play) {
        this.applyAction(session, seat, { type: 'play', cards: play.cards });
        if (session.hands[seat].length === 0) {
          await this.finish(session, 'lose', seat, snapshot);
          return;
        }
      } else {
        this.applyAction(session, seat, { type: 'pass' });
      }
    }
  }

  /**
   * 结算：置终态并组装终局视图，recordRound 成功（幂等落库）后才移除内存会话
   * 并写入终局视图快照（供同名玩家幂等重放）；落库失败则恢复 act 前快照并原样抛错。
   * winnerSeat 为率先出完手牌者，用于对手名次记录。
   */
  private async finish(
    session: RunningFastSession,
    result: GameResult,
    winnerSeat: SeatId,
    snapshot: SessionSnapshot,
  ): Promise<RunningFastStateView> {
    session.status = 'finished';
    session.result = result;
    const view = this.toView(session);
    try {
      await this.gameRecordService.recordRound({
        sessionId: session.sessionId,
        gameType: 'running-fast',
        playerId: session.playerId,
        result,
        startedAt: session.startedAt,
        endedAt: new Date(),
        detail: this.toRoundDetail(session, winnerSeat),
      });
    } catch (e) {
      // 落库失败：恢复 act 前状态，会话保留（客户端可重试同一动作）
      this.restoreSession(session, snapshot);
      throw e;
    }
    this.finishedViews.set(session.sessionId, {
      playerId: session.playerId,
      view,
    });
    this.sessions.delete(session.sessionId);
    return view;
  }

  /** act 前会话快照（深拷贝 hands/table，落库失败恢复用） */
  private snapshotSession(session: RunningFastSession): SessionSnapshot {
    return {
      hands: {
        player: [...session.hands.player],
        'bot-1': [...session.hands['bot-1']],
        'bot-2': [...session.hands['bot-2']],
      },
      turn: session.turn,
      table: session.table
        ? {
            seat: session.table.seat,
            combo: {
              ...session.table.combo,
              cards: [...session.table.combo.cards],
            },
          }
        : null,
      status: session.status,
      result: session.result,
    };
  }

  /** 恢复到快照状态（再次拷贝，避免与快照产生别名引用） */
  private restoreSession(
    session: RunningFastSession,
    snapshot: SessionSnapshot,
  ): void {
    session.hands = {
      player: [...snapshot.hands.player],
      'bot-1': [...snapshot.hands['bot-1']],
      'bot-2': [...snapshot.hands['bot-2']],
    };
    session.turn = snapshot.turn;
    session.table = snapshot.table
      ? {
          seat: snapshot.table.seat,
          combo: {
            ...snapshot.table.combo,
            cards: [...snapshot.table.combo.cards],
          },
        }
      : null;
    session.status = snapshot.status;
    session.result = snapshot.result;
  }

  /** 终局明细：真人剩余手牌 + 两名电脑的名次与剩余张数（冠军 rank 1，其余 rank 2） */
  private toRoundDetail(
    session: RunningFastSession,
    winnerSeat: SeatId,
  ): RunningFastRoundDetail {
    const opponents = BOT_SEATS.map((botId) => ({
      botId,
      rank: winnerSeat === botId ? 1 : 2,
      remaining: session.hands[botId].length,
    }));
    return {
      v: 1,
      finalHand: toSnapshot(session.hands.player),
      opponents: { v: 1, opponents },
    };
  }

  /** 组装前端可见状态（不泄露 bot 手牌，终局才揭示） */
  private toView(session: RunningFastSession): RunningFastStateView {
    const finished = session.status === 'finished';
    return {
      sessionId: session.sessionId,
      status: finished ? 'finished' : 'player_turn',
      playerHand: [...session.hands.player].sort(
        (a, b) => RANK_VALUES[a.rank] - RANK_VALUES[b.rank],
      ),
      bots: BOT_SEATS.map((botId) => ({
        botId,
        remaining: session.hands[botId].length,
      })),
      table: session.table
        ? {
            seat: session.table.seat,
            cards: session.table.combo.cards,
            kind: session.table.combo.kind,
          }
        : null,
      /** 轮到真人且桌上最后出牌者是真人（或开局首手）→ 自由出牌权，必须出牌 */
      freeTurn:
        session.turn === 'player' &&
        (!session.table || session.table.seat === 'player'),
      result: finished ? session.result : null,
      revealedHands: finished
        ? {
            'bot-1': [...session.hands['bot-1']],
            'bot-2': [...session.hands['bot-2']],
          }
        : null,
    };
  }
}

export interface RunningFastSession {
  sessionId: string;
  playerId: number;
  startedAt: Date;
  hands: Record<SeatId, Card[]>;
  turn: SeatId;
  table: TablePlay | null;
  status: 'in_progress' | 'finished';
  result: GameResult | null;
}

/** act 前会话快照：落库失败时恢复，保证客户端可重试同一动作 */
export interface SessionSnapshot {
  hands: Record<SeatId, Card[]>;
  turn: SeatId;
  table: TablePlay | null;
  status: 'in_progress' | 'finished';
  result: GameResult | null;
}

export interface RunningFastStateView {
  sessionId: string;
  status: 'player_turn' | 'finished';
  playerHand: Card[];
  bots: Array<{ botId: BotSeatId; remaining: number }>;
  /** 桌面待压制的牌（null 表示开局尚无人出牌） */
  table: { seat: SeatId; cards: Card[]; kind: Combo['kind'] } | null;
  /** 真人是否拥有自由出牌权（必须出牌，不能过） */
  freeTurn: boolean;
  /** 终局才有值 */
  result: GameResult | null;
  /** 终局揭示两名电脑手牌 */
  revealedHands: Record<BotSeatId, Card[]> | null;
}
