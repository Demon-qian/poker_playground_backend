# REST API 契约

> 前后端交界文档，后端是接口契约的权威方。随开发过程持续更新。

## 约定

- 统一前缀：`/api`
- 前端通过 `VITE_API_BASE_URL` 配置后端地址
- 前端不负责游戏规则判定，合法性校验一律以后端为准
- **认证**：除 `health` / `auth` 外，接口均需 `Authorization: Bearer <access_token>`；`player_id` 一律从 JWT 解出，前端传入无效
- **结算权威在服务端**：前端只提交操作（hit / stand / 出牌等），不提交结果；回合结束时服务端依据权威状态自动结算落库，**没有独立的结算接口**
- **幂等**：结算以 `session_id` 唯一索引幂等，重复请求返回首次结果
- **分页**：历史记录采用游标分页，请求带 `?before_id=<上一页最后一条 id>`，响应含 `next_cursor`（为空表示没有更多）；不支持跳页
- **错误格式**：统一 `{ "statusCode": number, "message": string }`

## 接口清单（规划）

### 通用

| 方法 | 路径 | 用途 | 状态 |
|---|---|---|---|
| GET | `/api/health` | 健康检查 → `{ "status": "ok" }` | 已实现 |

### 认证

| 方法 | 路径 | 用途 | 状态 |
|---|---|---|---|
| POST | `/api/auth/register` | 注册：`{ username, password, nickname }` → `{ access_token, player }` | 已实现 |
| POST | `/api/auth/login` | 登录：`{ username, password }` → `{ access_token, player }` | 已实现 |

- username 注册时 trim，大小写不敏感（ci 排序规则）

### 21 点（需登录）

| 方法 | 路径 | 用途 | 状态 |
|---|---|---|---|
| POST | `/api/blackjack/sessions` | 开局 → 状态视图 | 已实现 |
| POST | `/api/blackjack/sessions/:sessionId/actions` | 提交操作 `{ action: 'hit' \| 'stand' }` → 操作后状态视图 | 已实现 |

- **状态视图**：`{ sessionId, status: 'player_turn' \| 'finished', playerHand, playerScore, dealerHand, dealerScore, result }`
- 玩家回合 `dealerHand` 仅含庄家明牌（1 张），`dealerScore` 为 `null`；终局返回庄家全部手牌、`dealerScore` 与 `result`（`win` / `lose` / `draw`）
- 任一方天牌（首两张 21 点）开局即终局并自动结算
- 非法操作（动作类型不合法 / 会话不存在 / 已结束 / 轮次错误）返回 4xx，会话状态不受影响
- 终局响应 `status` 恒为 `finished`（天牌 / 爆牌 / 停牌三条结算路径一致）
- 结算由服务端自动完成（`game_record` + `blackjack_round` + 统计，幂等），无独立结算接口
- 服务重启后旧会话失效（首期不支持断线续局），前端需引导重新开局

### 跑得快（需登录）

| 方法 | 路径 | 用途 | 状态 |
|---|---|---|---|
| POST | `/api/running-fast/sessions` | 开局 → 状态视图 | 已实现 |
| POST | `/api/running-fast/sessions/:sessionId/actions` | 提交动作 → 状态视图 | 已实现 |

- **动作**：`{ type: 'play', cards: [{ rank, suit }] }` 或 `{ type: 'pass' }`；合法性一律由服务端校验（动作类型不合法 / 出手里没有的牌 / 牌型错误 / 压不起 / 自由出牌权时过牌均 4xx）
- 同点数不同花色均可出（压制只看点数不看花色）；同一张牌不可重复提交
- **状态视图**：`{ sessionId, status: 'player_turn' \| 'finished', playerHand, bots: [{ botId, remaining }], table: { seat, cards, kind } \| null, freeTurn, result, revealedHands }`
- `freeTurn` 为 true 表示拥有自由出牌权（开局首手或其余两家已连续过牌），**必须出牌不能过**
- 真人提交动作后，服务端立即推进两名电脑行动（贪心策略），响应直接回到真人回合或终局
- 终局：第一个出完手牌者获胜，真人赢记 `win` 否则 `lose`；`revealedHands` 揭示两名电脑手牌
- 结算由服务端自动完成（`game_record` + `running_fast_round` + 统计，幂等），无独立结算接口
- 服务重启后旧会话失效（首期不支持断线续局），前端需引导重新开局

### 记录与统计（需登录）

| 方法 | 路径 | 用途 | 状态 |
|---|---|---|---|
| GET | `/api/game-records` | 历史记录，游标分页，可选 `?game_type=` `?before_id=` `?limit=` 过滤 → `{ items, next_cursor }` | 已实现 |
| GET | `/api/stats` | 当前玩家各游戏统计 → `[{ game_type, total_games, win_count, lose_count, draw_count, win_rate }]`，可选 `?game_type=` 取单游戏 | 已实现 |
