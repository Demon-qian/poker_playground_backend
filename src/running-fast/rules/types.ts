/**
 * 跑得快规则层类型定义（纯数据）。
 * 本目录禁止依赖 NestJS、TypeORM、数据库与网络 IO，只做纯计算，保证可独立单测。
 * 规则依据 docs/rules.md（2026-11-19 定稿）。
 * 牌面类型统一来自 common/cards（与 21 点共用同一份定义）。
 */

import type { Card, Rank } from '../../common/cards/types.js';

export type { Card, Rank, Suit } from '../../common/cards/types.js';

/** 点数权重：3 最小，2 最大（15） */
export const RANK_VALUES: Record<Rank, number> = {
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
  '2': 15,
};

/** 权重反查点数（发牌排序用） */
export const VALUE_RANKS: Rank[] = [
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
  '2',
];

export function rankValue(rank: Rank): number {
  return RANK_VALUES[rank];
}

/** 顺子/连对/飞机等连续序列上限：A（2 不参与任何连续序列） */
export const STRAIGHT_MAX_VALUE = RANK_VALUES.A;

export const STRAIGHT_MIN_LENGTH = 5;

/** 连对最少对数（二期 P3） */
export const PAIR_STRAIGHT_MIN_GROUPS = 3;

/** 飞机最少三张组数（二期 P3） */
export const PLANE_MIN_GROUPS = 2;

export type ComboKind =
  | 'single'
  | 'pair'
  | 'triple'
  | 'straight'
  | 'bomb'
  | 'trio-single'
  | 'trio-pair'
  | 'pair-straight'
  | 'plane'
  | 'plane-single';

export interface Combo {
  kind: ComboKind;
  /** 主点权重：单张/对子/三张/炸弹为重复点权重；顺子/连对为序列最大权重；
   *  飞机系为三张序列最高权重；带牌点数不参与比较 */
  mainValue: number;
  cards: Card[];
}

/** 同主点时的牌型优先级（越小越先出；仅影响 bot 在非互压组合间的排序） */
export const KIND_ORDER: Record<ComboKind, number> = {
  single: 1,
  pair: 2,
  triple: 3,
  straight: 4,
  bomb: 5,
  'trio-single': 6,
  'trio-pair': 7,
  'pair-straight': 8,
  plane: 9,
  'plane-single': 10,
};

export type BotSeatId = 'bot-1' | 'bot-2';
export type SeatId = 'player' | BotSeatId;

export const SEAT_ORDER = ['player', 'bot-1', 'bot-2'] as const;

export function nextSeat(seat: SeatId): SeatId {
  const index = (SEAT_ORDER as readonly SeatId[]).indexOf(seat);
  if (index === -1) {
    throw new Error(`非法座位: ${String(seat)}`);
  }
  return SEAT_ORDER[(index + 1) % SEAT_ORDER.length];
}

/** 桌面待压制的牌：null 表示自由出牌权（开局首手或其余两家都已过牌） */
export interface TablePlay {
  seat: SeatId;
  combo: Combo;
}

export type GameAction = { type: 'play'; cards: Card[] } | { type: 'pass' };
