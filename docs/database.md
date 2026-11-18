# 数据库设计

> 随开发过程持续更新。未经确认不得擅自更改数据库结构。

## 基本信息

- 数据库：MySQL 8
- 库名：`poker_playground`（utf8mb4 / utf8mb4_unicode_ci）
- 连接配置：见 `.env`（`DB_HOST` / `DB_PORT` / `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE`）

## 实体规划（讨论稿，待确认）

| 表 | 用途 | 状态 |
|---|---|---|
| `player` | 玩家信息 | 讨论稿 |
| `game_record` | 对局记录 | 讨论稿 |
| 统计相关 | 历史胜负统计 | 不建表，由 `game_record` 聚合查询得出 |

### 讨论稿要点

**`player`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `int` AUTO_INCREMENT PK | |
| `nickname` | `varchar(50)` UNIQUE | 首期无登录系统，昵称即身份 |
| `created_at` / `updated_at` | `datetime` | TypeORM `CreateDateColumn` 自动管理 |

**`game_record`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `int` AUTO_INCREMENT PK | |
| `game_type` | `varchar(20)` | `'blackjack'` / `'running-fast'`，枚举校验放应用层 |
| `player_id` | `int` FK → player | |
| `result` | `varchar(10)` | `win` / `lose` / `draw` |
| `detail` | `json` | 各游戏模块独立写入自己的对局细节 |
| `started_at` / `ended_at` | `datetime` | 对局起止 |
| 索引 | `(player_id, game_type, created_at)` | 统计查询主路径 |

**设计决策（待确认）**

1. `detail` 采用 JSON 列而非分游戏明细表：游戏模块各自维护细节结构，新增游戏零迁移；待出现按内容查询的需求再拆表
2. 统计不建表：数据量小，直接从 `game_record` 聚合查询，避免冗余一致性问题
3. `DB_SYNCHRONIZE=true` 仅限开发期自动建表；正式启用前改为 `false` 并引入迁移机制
4. 待确认问题：玩家身份如何建立（昵称注册 vs 固定默认玩家）、`detail` 是否记录操作流水
