# Poker Playground 后端

基于 NestJS 12 + TypeScript + TypeORM + MySQL 的扑克游戏集合后端。首期实现 21 点和跑得快。

## 文档索引

| 文档 | 内容 |
|---|---|
| [docs/architecture.md](docs/architecture.md) | 架构与模块划分 |
| [docs/database.md](docs/database.md) | 数据库设计 |
| [docs/api.md](docs/api.md) | REST API 契约（前后端交界，本仓库为权威方） |
| [docs/rules.md](docs/rules.md) | 游戏规则细则（**单一事实源**，前端仓库引用此处） |
| [docs/lint-rules.md](docs/lint-rules.md) | ESLint 规则基线与演进路线（规则治理单一事实源） |
| [plans/](plans/) | 阶段计划 |

## 快速开始

### 1. 配置环境变量

编辑 `.env`，填写数据库用户名和密码：

```ini
DB_USERNAME=你的MySQL用户名
DB_PASSWORD=你的MySQL密码
```

### 2. 启动 MySQL 并建库

```bash
sudo service mysql start
sudo mysql -e "CREATE DATABASE poker_playground DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

### 3. 安装依赖并启动

```bash
npm install
npm run start:dev   # 开发模式，http://localhost:3000/api
```

## 常用命令

```bash
npm run build       # 构建
npm run lint        # ESLint 静态检查（typescript-eslint 类型感知，--max-warnings 0 强制零警告）
npm run lint:fix    # ESLint 自动修复
npm run format:check # Prettier 风格检查
npm run test        # 单元测试（Vitest）
npm run test:e2e    # E2E 测试（连独立测试库 poker_playground_test，
                    # 需本机 MySQL 可用；自动建库 + 跑迁移，测试后销毁，不影响开发库）
npm run stats:audit # 统计对账（game_record 聚合核对 player_game_stats，不一致退出码 1）
npm run check:contract # 契约联动：跑 frontend 的 lint + test（需同级目录且已装依赖）
```

## CI

GitHub Actions（`.github/workflows/ci.yml`）：push main / 目标为 main 的 PR 触发，Node 24，
依次跑 `npm ci → lint（--max-warnings 0）→ format:check → 单测 → build → e2e`。e2e 使用
GitHub 托管的 MySQL 8 服务容器（root 全权限，自动建/销 `poker_playground_test`）；
`JWT_SECRET` 为 CI 专用占位值，仅流水线内有效。

- 本地提交前建议跑全链：`npm run lint && npm test && npm run build && npm run test:e2e`
  （本地无 MySQL 时至少 lint + test + build）。注意 CI 无 `.env` 文件、统一走环境变量注入，
  与本地 `.env` 的环境差异可能暴露环境相关用例。
- 涉及前后端契约（`docs/api.md`、牌型 kind 等）的改动，跑 `npm run check:contract`
  （本地脚本，一键执行 frontend lint + test；两仓库 CI 目前互不联动，自动触发需
  对侧 PAT，已在 ci.yml 注释预埋）。
- `stats:audit` 对账已入 CI（独立 `audit` job：迁移建表 → `scripts/seed-audit.mjs` 注入
  与统计一致的种子数据 → 对账 → `scripts/audit-negative.mjs` 负向用例）。空库直接 audit 会
  「暂无记录快速通过」，故必须先播种；三脚本共用 `scripts/ci-env.mjs`，**库名白名单
  `poker_playground_audit_ci`**（开发库与 e2e 测试库 `*_test` 一律拒绝写入），
  负向用例改脏后 `finally` 无条件恢复，本地跑也不留脏数据。

## AI 协作约定

见 [AGENTS.md](AGENTS.md)。
