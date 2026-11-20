/**
 * 扑克牌通用类型与常量（纯数据，所有游戏共用，唯一事实源）。
 * 只放与具体游戏规则无关的牌面定义：花色、点数、一张牌。
 * 点数权重（如 2 最大）、牌型、比较规则属于各游戏 rules/，不放在这里。
 */

export const SUITS = ['S', 'H', 'D', 'C'] as const;
export type Suit = (typeof SUITS)[number];

/** 标准 52 张牌的点数集合（13 个面值，不含大小王）；声明顺序与洗牌无关 */
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  rank: Rank;
  suit: Suit;
}
