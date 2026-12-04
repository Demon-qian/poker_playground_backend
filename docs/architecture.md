# 后端架构与模块说明

> 记录后端现状，随开发过程持续更新。

## 总体架构

```text
frontend (Vite + React + Tailwind)   ← 独立仓库
   │  REST API（/api 前缀）
   ▼
backend (NestJS + TypeORM)           ← 本仓库
   │
   ▼
MySQL 8
```

## 核心设计原则

- **结算权威在服务端**：对局状态由后端进程内 `GameSessionStore` 维护（sessionId = UUID），前端只提交操作；回合结束时服务端在同一事务内写 `game_record` + 游戏明细 + 统计（唯一入口 `GameRecordService.recordRound()`），以 `session_id` 唯一索引幂等
- **终局处理顺序（2026-11-19 评审整改）**：进入结算先置终态并从内存移除会话，再异步幂等落库——并发/重复请求无法二次推进状态；落库失败时会话已终结，前端需重新开局
- **请求体校验（2026-11-19 评审整改）**：DTO 为 TS 类型 + service 层显式运行时校验（动作类型 / 牌格式 / 手牌归属），非法一律 400；不引入 ValidationPipe 与额外校验依赖
- **首期限制**：会话存内存 ⇒ 服务重启丢局、不支持断线续局、单实例部署；多实例需引入 Redis 等共享会话存储
- **扩展方式**：公共 game-record 模块只依赖 `RoundDetailWriter` 接口，各游戏模块注册自己的 writer，新增游戏不改公共实体与公共模块

## 模块划分

| 模块 | 职责 | 状态 |
|---|---|---|
| `common/cards/` | 扑克牌通用能力（纯函数）：`Card`/`Rank`/`Suit` 类型、类型守卫 `isRank`/`isSuit`/`isCard`、`createShuffledDeck`、`cardKey`（牌键唯一实现，手写 `rank-suit` 拼接禁止）、`toSnapshot` + `CardSnapshot`（牌面收口到 `Pick<Card,'rank'\|'suit'>`，版本常量 `CARD_SNAPSHOT_VERSION`） | 已建（唯一事实源） |
| `player/` | 玩家实体 | 已建 |
| `auth/` | 注册 / 登录、JWT 签发与校验（自研 guard，无 passport） | 已建 |
| `blackjack/` | 21 点规则、会话状态、回合管理 | 已实现（接口/应用/规则/持久分层，会话存内存） |
| `running-fast/` | 跑得快规则、会话状态、回合管理 | 已实现（规则 2026-11-19 定稿，接口/应用/规则/持久分层，会话存内存） |
| `game-record/` | 对局记录唯一写入入口、游标分页历史查询 | 已建 |
| `stats/` | 玩家游戏统计查询 | 已建 |

不同游戏业务规则相互独立，共享能力通过明确的模块接口提供。

## 游戏模块内部分层（2026-11-19 定稿，blackjack / running-fast 均已落地）

```text
<game>/
├── <game>.controller.ts   # 接口层：路由、鉴权、参数透传，无业务逻辑
├── <game>.service.ts      # 应用层：会话生命周期编排与结算落库
├── rules/                 # 领域层：纯函数，禁止 NestJS/TypeORM/IO 依赖
├── dto/                   # 请求输入类型
├── *-round.entity.ts      # 持久层：实体
└── *-round.writer.ts      # 持久层：明细落盘
```

- 依赖方向固定：`controller → service → rules / writer`，`rules → common/cards`；**rules/ 与 common/ 均为纯函数**，可独立单测
- service 只编排流程与权限校验（对局归属、状态检查），规则计算一律委托 rules/
- blackjack rules/：`hand`（点数）、`dealer`（庄家策略）、`judge`（胜负）；洗牌走 `common/cards`
- running-fast rules/：`types`、`deal`（16 张发牌，洗牌走 `common/cards`）、`combo`（牌型识别）、`compare`（压制）、`legal-moves`（合法动作枚举）、`strategy`（bot 贪心策略）
- 新增游戏按同一分层结构实现，规则先在 rules.md 定稿再写代码

**公共能力边界（2026-11-20 抽取）**：`common/cards/` 只放“与游戏规则无关的牌具能力”（牌面类型、洗牌、牌键、快照），两个游戏共用一份实现，禁止各自复写；点数权重、牌型、比较规则仍属各游戏 rules/（如跑得快 2 最大、21 点 A 计 1/11 互不相同）。各游戏 service 的流程编排骨架（finish 等）保持各自实现，不做跨游戏抽象。

## 基础设施现状

- NestJS 12（ESM：相对导入以 `.js` 结尾，测试用 Vitest）
- `ConfigModule` 全局启用，配置项从 `.env` 读取
- TypeORM + mysql2，`autoLoadEntities` 开启，`synchronize` 固定 `false`（检测到 `DB_SYNCHRONIZE=true` 启动失败），**建表一律走迁移**：基线迁移已入库，`npm run migration:run / revert / status`（自研 runner，ESM 原生）
- 列名 snake_case 由实体 `@Column({ name })` 显式声明（typeorm 1.x 已移除 `SnakeNamingStrategy`）
- API 统一前缀 `/api`，已开启 CORS；`GET /api/health` 已实现
- 测试：单元测试 Vitest（`npm run test`）；E2E 走 supertest + 独立测试库 `poker_playground_test`（`npm run test:e2e`，自动建库跑迁移、用例间清表、结束销毁，覆盖注册/登录/鉴权/两游戏全链路/并发幂等/唯一索引兜底）；测试共享辅助在 `test/helpers/`（`e2e-db.ts` 测试库管理、`cards.ts` 造牌辅助 `c(rank, suit)`）
- 共享工具：`.env` 加载统一在 `src/database/env.ts` 的 `loadEnvFile()`（基于 dotenv，`override: false` 不覆盖已存在的环境变量；dotenv 已提升为显式依赖），`data-source.ts` 与 e2e 测试辅助共用，禁止各自复写；跑得快座位轮转 `nextSeat` 对非法座位显式抛错
- 运维脚本：统计对账 `npm run stats:audit`（`src/database/audit-stats.ts`，game_record 聚合核对 player_game_stats，不一致退出码 1；启动打印目标库、支持 `--database=` 覆盖；建议低峰期执行，避免与并发结算同时运行读到中间态误报）
- Lint 使用 ESLint + typescript-eslint（类型感知，flat config `eslint.config.mjs`；`npm run lint`）
- 独立 Git 仓库已初始化（`main` 分支，仓库级身份配置）

## 文档索引

- [database.md](database.md)：数据库设计
- [api.md](api.md)：REST API 契约
- [rules.md](rules.md)：游戏规则细则（**单一事实源**，前端仓库引用此处）

## 相关文档

- 后端阶段计划：[plans/](../plans/)
- 前端仓库：`../frontend`（结构见其 `docs/architecture.md`）
- 项目总体规划：总工作区《Poker Playground — 项目规划简要说明.md》（不入库底稿）
