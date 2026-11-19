/** 玩家可提交的 21 点操作（操作集以 docs/rules.md 定稿为准） */
export type BlackjackAction = 'hit' | 'stand';

export interface BlackjackActionInput {
  action: BlackjackAction;
}
