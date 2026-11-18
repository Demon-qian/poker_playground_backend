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

## 模块划分

| 模块 | 职责 | 状态 |
|---|---|---|
| `common/` | 通用工具、共享能力 | 待建 |
| `blackjack/` | 21 点规则、回合管理 | 待建 |
| `running-fast/` | 跑得快规则、回合管理 | 待建 |
| `game-record/` | 对局记录、统计 | 待建 |

不同游戏业务规则相互独立，共享能力通过明确的模块接口提供。

## 基础设施现状

- NestJS 12（ESM：相对导入以 `.js` 结尾，测试用 Vitest）
- `ConfigModule` 全局启用，配置项从 `.env` 读取
- TypeORM + mysql2，`autoLoadEntities` 开启，`synchronize` 由 `DB_SYNCHRONIZE` 控制
- API 统一前缀 `/api`，已开启 CORS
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
