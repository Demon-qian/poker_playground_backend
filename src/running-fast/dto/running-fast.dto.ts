/** 玩家动作：出牌（给定点数与花色）或过牌；合法性一律由服务端校验 */
export interface RunningFastPlayInput {
  type: 'play';
  cards: Array<{ rank: string; suit: string }>;
}

export interface RunningFastPassInput {
  type: 'pass';
}

export type RunningFastActionInput =
  RunningFastPlayInput | RunningFastPassInput;
