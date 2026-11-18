# 数据库设计

> 随开发过程持续更新。未经确认不得擅自更改数据库结构。

## 基本信息

- 数据库：MySQL 8
- 库名：`poker_playground`（utf8mb4 / utf8mb4_unicode_ci）
- ORM：TypeORM
- 连接配置：见 `.env`（`DB_HOST` / `DB_PORT` / `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE`）

## 已确认决策（2026-11-18）

1. **对局细节拆表**：每款游戏独立明细表（而非公共 JSON 列），因后续会持续新增游戏。代价：每新增一个游戏 = 新表 + 新实体 + 迁移
2. **统计建表**：`player_game_stats` 冗余统计表，与 `game_record` 写入同事务维护
3. **玩家身份**：注册登录功能（用户名 + 密码，JWT）
4. **对局细节只记结果快照**（手牌、下注等），不记操作流水；将来需要回放再加 `game_action` 表

## ER 关系

```
player 1 ──── N game_record 1 ──── 1 blackjack_round
                    │
                    └──── 1 ──── 1 running_fast_round
player 1 ──── N player_game_stats（UNIQUE(player_id, game_type)）
```

## 表结构

### `player` 玩家

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `int` | PK, AUTO_INCREMENT | |
| `username` | `varchar(50)` | NOT NULL, UNIQUE | 登录名 |
| `password_hash` | `varchar(255)` | NOT NULL | bcrypt 哈希，绝不存明文 |
| `nickname` | `varchar(50)` | NOT NULL | 展示昵称 |
| `created_at` | `datetime` | NOT NULL | TypeORM `CreateDateColumn` |
| `updated_at` | `datetime` | NOT NULL | TypeORM `UpdateDateColumn` |

### `game_record` 对局公共记录

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `int` | PK, AUTO_INCREMENT | |
| `game_type` | `varchar(20)` | NOT NULL | `'blackjack'` / `'running-fast'`，枚举校验放应用层 |
| `player_id` | `int` | NOT NULL, FK → player.id | |
| `result` | `varchar(10)` | NOT NULL | `win` / `lose` / `draw` |
| `started_at` | `datetime` | NOT NULL | 对局开始 |
| `ended_at` | `datetime` | NOT NULL | 对局结束 |
| `created_at` / `updated_at` | `datetime` | NOT NULL | TypeORM 自动管理 |

索引：

| 索引 | 字段 | 用途 |
|---|---|---|
| `idx_record_player_type_time` | `(player_id, game_type, created_at)` | 历史查询 / 统计核对主路径 |

外键：`player_id` → `player.id`（RESTRICT）

### `blackjack_round` 21 点明细（1:1 → game_record）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `int` | PK, AUTO_INCREMENT | |
| `game_record_id` | `int` | NOT NULL, UNIQUE, FK → game_record.id | 1:1 关联，级联删除 |
| `bet_amount` | `int` | NOT NULL, DEFAULT 0 | 下注额 |
| `player_final_hand` | `json` | NOT NULL | 玩家最终手牌快照，如 `[{"rank":"A","suit":"S"}]` |
| `dealer_final_hand` | `json` | NOT NULL | 庄家最终手牌快照 |
| `player_final_score` | `smallint` | NOT NULL | 玩家最终点数 |
| `dealer_final_score` | `smallint` | NOT NULL | 庄家最终点数 |

### `running_fast_round` 跑得快明细（1:1 → game_record）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `int` | PK, AUTO_INCREMENT | |
| `game_record_id` | `int` | NOT NULL, UNIQUE, FK → game_record.id | 1:1 关联，级联删除 |
| `my_score` | `int` | NOT NULL | 本局自己得分 |
| `final_hand` | `json` | NOT NULL | 自己最终手牌快照 |
| `opponents` | `json` | NOT NULL | 对手快照，如 `[{"nickname":"x","remaining":3}]` |

> `result` 统一放 `game_record`，跑得快首名出完即 `win`，其余 `lose`。

### `player_game_stats` 玩家游戏统计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `int` | PK, AUTO_INCREMENT | |
| `player_id` | `int` | NOT NULL, FK → player.id | |
| `game_type` | `varchar(20)` | NOT NULL | |
| `total_games` | `int` | NOT NULL, DEFAULT 0 | |
| `win_count` | `int` | NOT NULL, DEFAULT 0 | |
| `lose_count` | `int` | NOT NULL, DEFAULT 0 | |
| `draw_count` | `int` | NOT NULL, DEFAULT 0 | |
| `updated_at` | `datetime` | NOT NULL | TypeORM 自动管理 |

约束与索引：

- `UNIQUE (player_id, game_type)`：每玩家每游戏一行
- 胜率不落库，应用层 `win_count / total_games` 计算

**维护策略**：对局结束写库时在同一事务内完成「插入 `game_record` + 对应明细表 + `INSERT ... ON DUPLICATE KEY UPDATE` 更新统计」，保证 `game_record` 与统计一致。

## TypeORM 实体与模块规划

```
src/
├── player/
│   ├── player.entity.ts          # PlayerEntity
│   ├── player.service.ts
│   └── player.module.ts
├── auth/
│   ├── auth.module.ts
│   ├── auth.service.ts           # register / login / 签发 JWT
│   ├── auth.controller.ts        # POST /api/auth/register, /api/auth/login
│   ├── jwt.strategy.ts           # passport-jwt 校验
│   ├── jwt-auth.guard.ts
│   └── dto/
├── game-record/
│   ├── game-record.entity.ts     # GameRecordEntity
│   ├── blackjack/
│   │   └── blackjack-round.entity.ts
│   ├── running-fast/
│   │   └── running-fast-round.entity.ts
│   └── game-record.module.ts
└── stats/
    ├── player-game-stats.entity.ts
    └── stats.service.ts          # 事务内 upsert 统计
```

要点：

- `game_record` 与各明细表用 TypeORM `@OneToOne(() => BlackjackRoundEntity, { cascade: true })` 关联，明细以 `game_record_id` UNIQUE 保证 1:1
- 游戏对局接口挂 `JwtAuthGuard`，从 JWT 取 `player_id`，不信任前端传入身份
- 手牌 JSON 快照在实体中以 `json` 列 + 应用层 DTO 校验（`class-validator`）

## 认证方案

- 注册：用户名唯一校验 → bcrypt 加密（10 rounds）→ 入库
- 登录：校验 bcrypt → 签发 JWT（有效期建议 7 天）
- `.env` 新增：`JWT_SECRET`（必填）、`JWT_EXPIRES_IN`（默认 `7d`）
- 密码哈希永不返回给前端（实体序列化时剔除 `password_hash`）

## 建表与迁移策略

- 开发期：`DB_SYNCHRONIZE=true` 自动同步建表
- 正式启用前：改为 `false`，引入 TypeORM migration（`npm run typeorm migration:generate`）
- 新增游戏时的固定动作：新明细表实体 + 迁移 + 注册到 `game_type` 枚举校验
