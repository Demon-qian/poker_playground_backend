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
- **首期限制**：会话存内存 ⇒ 服务重启丢局、不支持断线续局、单实例部署；多实例需引入 Redis 等共享会话存储
- **扩展方式**：公共 game-record 模块只依赖 `RoundDetailWriter` 接口，各游戏模块注册自己的 writer，新增游戏不改公共实体与公共模块

## 模块划分

| 模块 | 职责 | 状态 |
|---|---|---|
| `player/` | 玩家实体 | 已建 |
| `auth/` | 注册 / 登录、JWT 签发与校验（自研 guard，无 passport） | 已建 |
| `blackjack/` | 21 点规则、会话状态、回合管理 | 数据层已建（实体 + 明细 writer），对局逻辑待实现 |
| `running-fast/` | 跑得快规则、会话状态、回合管理 | 数据层已建，对局逻辑待实现（依赖 rules.md 定稿） |
| `game-record/` | 对局记录唯一写入入口、游标分页历史查询 | 已建 |
| `stats/` | 玩家游戏统计查询 | 已建 |

不同游戏业务规则相互独立，共享能力通过明确的模块接口提供。

## 基础设施现状

- NestJS 12（ESM：相对导入以 `.js` 结尾，测试用 Vitest）
- `ConfigModule` 全局启用，配置项从 `.env` 读取
- TypeORM + mysql2，`autoLoadEntities` 开启，`synchronize` 固定 `false`（检测到 `DB_SYNCHRONIZE=true` 启动失败），**建表一律走迁移**：基线迁移已入库，`npm run migration:run / revert / status`（自研 runner，ESM 原生）
- 列名 snake_case 由实体 `@Column({ name })` 显式声明（typeorm 1.x 已移除 `SnakeNamingStrategy`）
- API 统一前缀 `/api`，已开启 CORS；`GET /api/health` 已实现
- Lint 使用 oxlint（`npm run lint`）
- 独立 Git 仓库已初始化（`main` 分支，仓库级身份配置）

## 文档索引

- [database.md](database.md)：数据库设计
- [api.md](api.md)：REST API 契约
- [rules.md](rules.md)：游戏规则细则（**单一事实源**，前端仓库引用此处）

## 相关文档

- 后端阶段计划：[plans/](../plans/)
- 前端仓库：`../frontend`（结构见其 `docs/architecture.md`）
- 项目总体规划：总工作区《Poker Playground — 项目规划简要说明.md》（不入库底稿）
