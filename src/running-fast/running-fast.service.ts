import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { GameRecordService } from '../game-record/index.js';
import type { GameResult } from '../game-record/index.js';
import type { CardSnapshot } from '../blackjack/blackjack-round.entity.js';
import type { RunningFastRoundDetail } from './running-fast-round.writer.js';
import type { RunningFastActionInput } from './dto/running-fast.dto.js';
import { dealHands } from './rules/deal.js';
import { identifyCombo } from './rules/combo.js';
import { isLegalPlay } from './rules/legal-moves.js';
import { botChoosePlay } from './rules/strategy.js';
import { RANK_VALUES } from './rules/types.js';
import type { BotSeatId, Card, Combo, GameAction, Rank, SeatId, TablePlay } from './rules/types.js';

const BOT_SEATS: BotSeatId[] = ['bot-1', 'bot-2'];
const VALID_RANKS: Rank[] = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const VALID_SUITS: Card['suit'][] = ['S', 'H', 'D', 'C'];

/**
 * 跑得快应用层：三人回合制会话编排（开局 / 真人出牌 / bot 连续行动 / 结算落库）。
 * 只负责流程编排、权限与合法性校验，牌型识别、压制比较、合法动作枚举、bot 决策一律委托 rules/。
 * 会话存内存（首期限制，见 docs/architecture.md），服务重启即失效。
 */
@Injectable()
export class RunningFastService {
  /** sessionId → 对局会话 */
  private readonly sessions = new Map<string, RunningFastSession>();

  constructor(private readonly gameRecordService: GameRecordService) {}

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
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new NotFoundException('对局不存在或已结束（服务重启后旧会话失效，请重新开局）');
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
    if (input?.type !== 'play' && input?.type !== 'pass') {
      throw new BadRequestException(`无效的动作类型: ${String((input as { type?: unknown })?.type)}`);
    }

    this.applyAction(session, 'player', this.toAction(input, session));

    // 真人出完手牌直接获胜
    if (session.hands.player.length === 0) {
      return this.finish(session, 'win', 'player');
    }

    // 推进 bot 行动，直到重新轮到真人或对局结束
    await this.runBots(session);
    return this.toView(session);
  }

  /** 解析并校验真人动作：出牌须为合法牌型且能压上家（自由出牌权时不允许过） */
  private toAction(input: RunningFastActionInput, session: RunningFastSession): GameAction {
    if (input.type === 'pass') {
      if (!session.table || session.table.seat === 'player') {
        throw new BadRequestException('你拥有自由出牌权，必须出牌');
      }
      return { type: 'pass' };
    }

    const cards = this.parseCards(input.cards);
    const combo = isLegalPlay(session.hands.player, session.table, 'player', cards);
    if (!combo) {
      throw new BadRequestException('出牌不合法：牌型错误或压不起上家');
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
    for (const item of input) {
      if (
        !item ||
        typeof item.rank !== 'string' ||
        typeof item.suit !== 'string' ||
        !VALID_RANKS.includes(item.rank as Rank) ||
        !VALID_SUITS.includes(item.suit as Card['suit'])
      ) {
        throw new BadRequestException(`牌不合法: ${JSON.stringify(item)}`);
      }
      const key = `${item.rank}-${item.suit}`;
      if (keys.has(key)) {
        throw new BadRequestException('出牌含重复的牌');
      }
      keys.add(key);
      cards.push({ rank: item.rank as Rank, suit: item.suit as Card['suit'] });
    }
    return cards;
  }

  /** 应用一个动作：出牌则从该座位手牌移除并更新桌面，过牌则直接推进回合 */
  private applyAction(session: RunningFastSession, seat: SeatId, action: GameAction): void {
    if (action.type === 'pass') {
      session.turn = nextSeat(session.turn);
      return;
    }
    const played = new Set(action.cards.map((card) => `${card.rank}-${card.suit}`));
    session.hands[seat] = session.hands[seat].filter((card) => !played.has(`${card.rank}-${card.suit}`));
    session.table = { seat, combo: identifyCombo(action.cards)! };
    session.turn = nextSeat(session.turn);
  }

  /**
   * bot 连续行动：每个 bot 依贪心策略出牌或过牌，直到重新轮到真人。
   * bot 出完手牌即获胜（真人败），对局立即结束。
   */
  private async runBots(session: RunningFastSession): Promise<void> {
    while (session.status === 'in_progress' && session.turn !== 'player') {
      const seat = session.turn;
      const play = botChoosePlay(session.hands[seat], session.table, seat);
      if (play) {
        this.applyAction(session, seat, { type: 'play', cards: play.cards });
        if (session.hands[seat].length === 0) {
          await this.finish(session, 'lose', seat);
          return;
        }
      } else {
        this.applyAction(session, seat, { type: 'pass' });
      }
    }
  }

  /**
   * 结算：先置终态并移除内存会话（并发请求无法二次推进状态），
   * 再通过 GameRecordService 幂等落库（game_record + 明细 + 统计）。
   * winnerSeat 为率先出完手牌者，用于对手名次记录。
   */
  private async finish(
    session: RunningFastSession,
    result: GameResult,
    winnerSeat: SeatId,
  ): Promise<RunningFastStateView> {
    session.status = 'finished';
    session.result = result;
    this.sessions.delete(session.sessionId);
    await this.gameRecordService.recordRound({
      sessionId: session.sessionId,
      gameType: 'running-fast',
      playerId: session.playerId,
      result,
      startedAt: session.startedAt,
      endedAt: new Date(),
      detail: this.toRoundDetail(session, winnerSeat),
    });
    return this.toView(session);
  }

  /** 终局明细：真人剩余手牌 + 两名电脑的名次与剩余张数（冠军 rank 1，其余 rank 2） */
  private toRoundDetail(session: RunningFastSession, winnerSeat: SeatId): RunningFastRoundDetail {
    const opponents = BOT_SEATS.map((botId) => ({
      botId,
      rank: winnerSeat === botId ? 1 : 2,
      remaining: session.hands[botId].length,
    }));
    return {
      v: 1,
      finalHand: this.toSnapshot(session.hands.player),
      opponents: { v: 1, opponents },
    };
  }

  private toSnapshot(cards: Card[]): CardSnapshot {
    return {
      v: 1,
      cards: cards.map((card) => ({ rank: card.rank, suit: card.suit })),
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
      freeTurn: session.turn === 'player' && (!session.table || session.table.seat === 'player'),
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

function nextSeat(seat: SeatId): SeatId {
  return seat === 'player' ? 'bot-1' : seat === 'bot-1' ? 'bot-2' : 'player';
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
