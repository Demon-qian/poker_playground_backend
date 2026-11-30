# 数据库设计

> 随开发过程持续更新。未经确认不得擅自更改数据库结构。

## 基本信息

- 数据库：MySQL 8
- 库名：`poker_playground`
- 字符集 / 排序规则：`utf8mb4` / `utf8mb4_unicode_ci`
  - 维持 `unicode_ci`（建库语句与现库一致，重建为 `0900_ai_ci` 收益有限）；用户名大小写不敏感由 ci 排序规则保证，首尾空格在应用层 trim 归一化
- ORM：TypeORM（mysql2 driver）
  - typeorm 1.x 已移除 `SnakeNamingStrategy`：**snake_case 列名由各实体 `@Column({ name })` 显式声明**
  - **实体层不声明 relation**：避免 join column 与 FK 列重复定义的兼容风险；**外键约束（RESTRICT / CASCADE）由迁移 DDL 保证**，语义与本节要求等效
- 通用约定：
  - **所有整型主键 / 外键统一 `INT UNSIGNED`**（对局表增长最快），外键两侧类型必须完全一致
  - 时间列统一 `datetime(3)`（毫秒精度），应用与 MySQL 会话时区统一 UTC
- 连接配置：见 `.env`（`DB_HOST` / `DB_PORT` / `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE`）

### 专用实例（2026-11-30 起）

本项目的库运行在**专用 MySQL 实例**上，与同机其他项目（Library Management System 等，3306 共享实例）隔离：

| 项 | 值 |
|---|---|
| 端口 | `3307`（`.env` 的 `DB_PORT`，其余连接参数不变） |
| 数据目录 | `D:\MySQL\poker-instance\data`（NTFS，`lower_case_table_names=2`，与 3306 实例口径一致） |
| 二进制 | 复用 `/mnt/d/MySQL/mysql-8.0.45`（WSL 内运行，免 root 独立实例，同 3306 模式） |
| 启停 | `bash /mnt/d/MySQL/poker-instance/poker-mysql.sh start\|stop\|status`（WSL 内；手动 daemonize，常驻运行，**不随 3306 实例的 watchdog 启停**） |
| root / 应用账号 | 与 3306 实例同凭据；应用账号 `qianxiayanyu` 授权 `poker_playground%`（e2e 测试库自动建销仍可用） |
| 迁移备份 | 迁移前旧库已导出 `D:\MySQL\poker-instance\seed.sql`；3306 旧实例中的 `poker_playground` 库保留作回滚备份，确认新实例稳定后可删除 |

注意：新实例为手动 daemonize 常驻，**电脑重启后需先执行 `poker-mysql.sh start` 再启动后端**（如需开机自启可 systemd 化，参照 `/etc/systemd/system/mysql-wsl.service`）。

## 已确认决策（2026-11-18，含评审采纳项）

1. **对局细节拆表**：每款游戏独立明细表，公共实体零改动（新增游戏不改公共表 / 公共实体）
2. **统计建表**：`player_game_stats`，与对局写入同事务维护
3. **玩家身份**：注册登录（用户名 + 密码，JWT）
4. **对局细节只记结果快照**，不记操作流水；需要回放再加 `game_action` 表
5. **结算权威在服务端**：对局状态由后端维护（首期进程内会话存储），前端只提交操作，不提交结果；服务端依据权威状态计算结果并落库
6. **结算幂等**：`game_record.session_id` 唯一索引作幂等键，重复结算请求返回首次结果
7. **记录不可变**：`game_record` 及明细表写入后不更新、不删除；账号注销走匿名化（方案 2026-11-20 定稿，见「账号注销方案」，接口未实现）
8. **三表写入收敛为唯一入口** `GameRecordService.recordRound()`（内部 `DataSource.transaction`），其他模块禁止直接写这三张表
9. **首期限制（显式接受）**：会话存内存，服务重启丢局；不支持断线续局；单实例部署，多实例需引入 Redis / 共享会话存储

## 对局状态与结算设计

```text
前端                      后端
 │ POST /blackjack/sessions │  创建会话（内存 GameSessionStore，sessionId=UUID）
 │◄── sessionId + 初始状态 ──│
 │ POST .../actions         │  提交操作（hit / stand 等，不含结果）
 │◄── 操作后状态 ───────────│
 │        （回合结束时）      │  服务端在同一事务内：
 │                          │   recordRound() → game_record + 明细 + stats upsert
 │◄── 终局状态 + result ────│
```

- 快照字段（`player_final_hand` 等）由服务端从会话权威状态生成，前端无从伪造结果
- `session_id` 同时是落库幂等键：唯一索引兜底，任何路径的重复写入被数据库拒绝，应用层捕获后返回首次结果
- 明细表不设 `bet_amount` / 得分列：`rules.md` 首期无投注系统；跑得快得分规则未定稿，定稿后再加列（配合迁移）

## ER 关系

```
player 1 ──── N game_record 1 ──── 1 blackjack_round
                    │
                    └──── 1 ──── 1 running_fast_round
player 1 ──── N player_game_stats（PK = (player_id, game_type)）
```

## 表结构

### `player` 玩家

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `int unsigned` | PK, AUTO_INCREMENT | |
| `username` | `varchar(50)` | NOT NULL, UNIQUE | 登录名；注册时 trim，大小写不敏感（ci 排序规则） |
| `password_hash` | `varchar(255)` | NOT NULL | bcrypt（10 rounds）；实体列 `select: false`，登录时 `addSelect` 显式取 |
| `nickname` | `varchar(50)` | NOT NULL | 展示昵称 |
| `created_at` | `datetime(3)` | NOT NULL | TypeORM `CreateDateColumn` |
| `updated_at` | `datetime(3)` | NOT NULL | TypeORM `UpdateDateColumn` |

### `game_record` 对局公共记录（不可变，只增不改不删）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `int unsigned` | PK, AUTO_INCREMENT | 游标分页锚点 |
| `session_id` | `varchar(36)` | NOT NULL, UNIQUE | 对局会话 ID（UUID），结算幂等键 |
| `game_type` | `varchar(20)` | NOT NULL | `'blackjack'` / `'running-fast'`，枚举校验放应用层 |
| `player_id` | `int unsigned` | NOT NULL, FK → player.id | |
| `result` | `varchar(20)` | NOT NULL | `win` / `lose` / `draw`；21 点 push 记为 `draw`（与 rules.md 对齐） |
| `started_at` | `datetime(3)` | NOT NULL | 对局开始 |
| `ended_at` | `datetime(3)` | NOT NULL | 对局结束 |
| `created_at` | `datetime(3)` | NOT NULL | 历史列表排序 / 分页字段 |

索引：

| 索引 | 字段 | 用途 |
|---|---|---|
| `uk_record_session` | `UNIQUE (session_id)` | 幂等 |
| `idx_record_player_type_time` | `(player_id, game_type, created_at)` | 分游戏历史查询 |
| `idx_record_player_time` | `(player_id, created_at)` | 跨游戏混合历史（大厅入口） |

外键：`player_id` → `player.id`（RESTRICT）

### `blackjack_round` 21 点明细（1:1 → game_record）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `game_record_id` | `int unsigned` | PK, FK → game_record.id ON DELETE CASCADE | 直接作主键，无冗余自增 id |
| `player_final_hand` | `json` | NOT NULL | 玩家最终手牌快照 |
| `dealer_final_hand` | `json` | NOT NULL | 庄家最终手牌快照 |
| `player_final_score` | `smallint` | NOT NULL | 玩家最终点数 |
| `dealer_final_score` | `smallint` | NOT NULL | 庄家最终点数 |

### `running_fast_round` 跑得快明细（1:1 → game_record）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `game_record_id` | `int unsigned` | PK, FK → game_record.id ON DELETE CASCADE | 直接作主键 |
| `final_hand` | `json` | NOT NULL | 真人玩家最终手牌快照 |
| `opponents` | `json` | NOT NULL | 对手快照 `[{"botId":"bot-1","rank":2,"remaining":3}]`；存 bot 标识与名次，不存昵称 |

> **建模假设（显式声明）**：一局 = 一个真人玩家一条记录（对手均为电脑）。将来若支持真人对战 / 排行榜，需引入 `game_id`（一局共享）+ 参与者行模型，属于大改，届时再议。

### `player_game_stats` 玩家游戏统计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `player_id` | `int unsigned` | PK（复合）, FK → player.id | |
| `game_type` | `varchar(20)` | PK（复合） | |
| `total_games` | `int unsigned` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `win_count` | `int unsigned` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `lose_count` | `int unsigned` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `draw_count` | `int unsigned` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `updated_at` | `datetime(3)` | NOT NULL | |

约束：

- 复合主键 `(player_id, game_type)`，每玩家每游戏一行，规避自增代理键
- `CHECK (win_count + lose_count + draw_count = total_games)`（MySQL 8.0.16+ 强制）
- 胜率不落库，应用层 `win_count / total_games` 计算

**维护策略**：仅 `GameRecordService.recordRound()` 在同一事务内完成「插入 `game_record` + 明细 + 统计自增」。统计自增采用两段式 `INSERT IGNORE` 建行 + `UPDATE` 增量（不使用 `ON DUPLICATE KEY UPDATE`：MySQL 8 行别名语法下旧行列引用有歧义）。记录不可变 ⇒ 不存在删除 / 更正回滚统计的问题；对账脚本已实现：`npm run stats:audit`（双向核对聚合差异，不一致退出码 1）。

## JSON 快照约定

- 每个快照对象首字段 `"v": 1`（schema_version），手牌 / 对手表示法变更时递增，历史数据按版本解析
- 快照类型与生成函数为 `common/cards/snapshot.ts` 的 `CardSnapshot` / `toSnapshot()`（各游戏共用一份，不各自复写）
- JSON 列 NOT NULL 无默认值，插入必须显式给值，DTO 校验覆盖到快照结构

## TypeORM 实体与模块规划（已实现）

```
src/
├── player/                       # PlayerEntity + 模块
├── auth/                         # 注册/登录、JWT 签发、自研 JwtAuthGuard、@CurrentUser
├── game-record/
│   ├── game-record.entity.ts     # GameRecordEntity（不含任何明细关系）
│   ├── game-record.service.ts    # recordRound()：唯一写入入口（事务 + 三层幂等）
│   ├── round-detail-writer.ts    # 接口 + RoundDetailWriterRegistry 注册器
│   └── game-record.controller.ts # GET /api/game-records 游标分页
├── blackjack/
│   ├── blackjack-round.entity.ts # game_record_id 作主键
│   ├── blackjack-round.writer.ts # 明细写入器（含快照结构校验）
│   └── blackjack.module.ts       # onModuleInit 注册 writer
├── running-fast/                 # 同上模式
└── stats/                        # PlayerGameStatsEntity + GET /api/stats
```

要点：

- **扩展方式**：公共模块只依赖 `RoundDetailWriter` 接口；游戏模块实现 writer 并在 `onModuleInit` 时向 `RoundDetailWriterRegistry` 注册，新增游戏不改公共实体与公共模块
- `recordRound()` 内按 `game_type` 取 writer，写入前强校验明细快照结构（`v` 版本字段 + 卡牌数组）
- 对局接口挂 `JwtAuthGuard`（自研，无 passport），`player_id` 从 JWT 取，不信任前端传入身份
- `game_record.session_id` 与内存 `GameSessionStore` 的会话 ID 一一对应（会话存储随游戏逻辑阶段实现）

## 认证方案

- 注册：username trim 归一化 → 唯一校验 → bcrypt 加密（10 rounds）→ 入库
- 登录：校验 bcrypt → 签发 JWT（`JWT_EXPIRES_IN`，默认 `7d`）
- **JWT 取舍（显式声明）**：无状态 7 天 token 无法服务端强制下线，首期接受；需要踢人时再引入刷新 token / 黑名单
- `JWT_SECRET` 启动时必填校验（缺失直接 fail-fast），`.env.example` 不给示例默认值
- `password_hash` 列 `select: false`，序列化兜底之外双保险

## 账号注销方案（2026-11-20 定稿；2026-11-30 二期 P1 实现并打补丁，见下）

匿名化方案，**无需变更表结构**（不改 DDL，符合「记录不可变」决策）：

- 注销 = 对 `player` 行做一次匿名化 UPDATE：
- `username` → `deleted_<playerId>`：纯前缀 + 数字 id，恒在 `varchar(50)` 内（原方案 `deleted_<playerId>_<原username>` 最长可达 69 字符会超出列宽）；唯一约束不冲突，同时释放原用户名供他人注册
  - `nickname` → `已注销用户`
  - `password_hash` → 用随机生成的强密码重新 bcrypt，原密码永久失效（bcrypt 哈希固定 60 字符；72 是输入截断字节数，与哈希长度无关）
- `game_record` / 明细表 / `player_game_stats` **全部保留**：记录不可变，统计对账仍可核；历史展示用昵称，注销后随 `nickname` 变为「已注销用户」
- 已签发 JWT 在有效期内仍可用（无状态限制，见认证取舍声明）；需要注销后即时踢人时，与刷新 token / 黑名单方案一并实现
- 实现时机：有真实需求时新增 `DELETE /api/auth/account`（挂 `JwtAuthGuard`），同步更新 `docs/api.md`

### 二期 P1 实现补丁（2026-11-30，开工前评审收口）

- **唯一性漏洞修正**：`deleted_<playerId>` 改名后唯一约束仍可能与「注册了 `deleted_<id>` 用户名的新用户」冲突——采用**注册侧拒绝保留前缀**方案：注册用户名匹配 `/^deleted_/i` 一律 409「该用户名为保留前缀，不可注册」（大小写不敏感由 ci 排序规则 + 正则 i 双重保证）；未采用随机后缀方案（可预测名便于测试与排查）
- **幂等语义**：`username === deleted_<自身 id>` 视为已注销，重复注销直接返回 `{ deleted: true }`，**不重新生成 bcrypt 哈希**（避免每次重复注销无意义重写）
- **D1 决策（2026-11-30 拍板）**：注销后进行中对局**允许打完并正常结算**——匿名化只影响身份展示，内存会话与落库不受影响；测试口径：注销后旧 token 继续 act 至终局并落库
- **测试口径**：匿名化字段断言 / 重复注销幂等（不重写哈希） / 原密码登录 401 / 注册拒绝保留前缀（含大小写变体） / 原用户名重新注册成功且新旧 player_id 历史·统计互不串台 / `stats:audit` 通过

## 建表与迁移策略（已落地）

- `synchronize` 固定 `false`（配置层检测到 `DB_SYNCHRONIZE=true` 直接启动失败），不使用自动同步建表
- 基线迁移 `1760000000000-baseline` 已入库，含全部表 / 索引 / 外键 / CHECK 约束
  - 注：TypeORM 的 MySQL driver 不会为 `createTable` 生成 CHECK 约束，迁移中以 `ALTER TABLE ... ADD CONSTRAINT` 显式补齐
- 迁移命令（自研 runner，ESM 原生）：
  - `npm run migration:run` 执行迁移
  - `npm run migration:revert` 回滚最近一次
  - `npm run migration:status` 查看已执行迁移
- 新增游戏的固定动作：新明细表实体 + 新迁移（`ALTER TABLE` / `CREATE TABLE`）+ 实现 writer 并注册 + `game_type` 枚举登记
- 分页：历史记录用游标分页（`WHERE id < ? ORDER BY id DESC`），不用 OFFSET
