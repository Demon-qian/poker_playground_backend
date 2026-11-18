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
| POST | `/api/blackjack/sessions` | 开局 → `{ sessionId, playerHand, dealerUpcard, ... }` | 待实现 |
| POST | `/api/blackjack/sessions/:sessionId/actions` | 提交操作 `{ action: 'hit' \| 'stand' }`（最终操作集以 rules.md 定稿为准）→ 操作后状态；回合结束响应含 `result` 与终局快照 | 待实现 |

- 非法操作（会话不存在 / 已结束 / 轮次错误）返回 4xx，会话状态不受影响
- 服务重启后旧会话失效（首期不支持断线续局），前端需引导重新开局

### 跑得快（需登录）

| 方法 | 路径 | 用途 | 状态 |
|---|---|---|---|
| POST | `/api/running-fast/sessions` | 开局 | 待设计（依赖 rules.md 定稿） |
| POST | `/api/running-fast/sessions/:sessionId/actions` | 提交出牌 | 待设计（依赖 rules.md 定稿） |

### 记录与统计（需登录）

| 方法 | 路径 | 用途 | 状态 |
|---|---|---|---|
| GET | `/api/game-records` | 历史记录，游标分页，可选 `?game_type=` `?before_id=` `?limit=` 过滤 → `{ items, next_cursor }` | 已实现 |
| GET | `/api/stats` | 当前玩家各游戏统计 → `[{ game_type, total_games, win_count, lose_count, draw_count, win_rate }]`，可选 `?game_type=` 取单游戏 | 已实现 |
