# ESLint 规则基线与演进路线

> 创建时间：2026-12-06；2026-12-06 第二次评审修订。本文件是 lint 规则的**单一事实源（权威版）**：
> 改规则先改本文档，再改 `eslint.config.mjs`，顺序不能反。前端仓库的 `docs/lint-rules.md`
> 只记录与本文档的差异，通用内容以本文档为准。
> 配套：游戏规则见 `rules.md`，API 契约见 `api.md`。

## 1. 目的

规范收束：让「代码怎么写」有唯一、可追溯、可演进的依据，支撑长期可持续维护。

## 2. 治理原则

1. **规则来源基于 npm 依赖引用**：所有规则均来自 `package.json` 声明的依赖包（`eslint`、`@eslint/js`、`typescript-eslint`），通过 flat config `import` 引用。
   - 不手写 AST 级自定义 rule；
   - 未来新增规则优先选社区成熟插件（`eslint-plugin-*`），作为 devDependencies 安装、lock 文件锁版本；
   - 依赖升级 = `package.json` + `package-lock.json` 变更，可评审、可回滚。
2. **配置即文档的镜像**：`eslint.config.mjs` 中每条覆盖规则必须有注释说明理由，且与本文件一致。
3. **变更流程**：改本文件 → 改配置 → 全量验证通过 → 单独 commit（不与功能改动混合）。
   规则落地类改动（文档 + 配置 + 存量修复）**允许同一 commit**，但提交内顺序必须是文档 → 配置 → 修复，且 commit message 按此顺序标注（2026-12-06 评审定案：单人项目 + AI 协作场景，拆双 commit 的流程成本大于收益，以 message 标注保证可追溯）。
4. **基线只收紧不放松**：放开任何规则需在本文件记录理由与豁免口径。

## 3. 三层结构（现状）

| 层 | 来源（npm 依赖） | 内容 |
|---|---|---|
| 1 通用正确性 | `@eslint/js` → `js.configs.recommended` | 官方推荐集（~60 条）：`no-debugger`、`no-dupe-keys`、`no-unreachable`、`use-isnan` 等 |
| 2 类型感知 | `typescript-eslint` → `recommendedTypeChecked` | 基于 TS 类型信息的深度检查：`await-thenable`、`no-floating-promises`、`no-misused-promises`、`no-unnecessary-type-assertion` 等 |
| 3 项目覆盖 | 本仓库 `eslint.config.mjs` | 见下两节 |

第 2 层另有 `linterOptions.reportUnusedDisableDirectives: 'error'`（失效的 eslint-disable 注释直接报错）。

## 4. 豁免规则（保持关闭，含理由）

| 规则 | 理由 |
|---|---|
| `@typescript-eslint/no-explicit-any` off | 与原 oxlint 口径对齐；DTO 边界与第三方无类型场景需要 |
| `@typescript-eslint/require-await` off | 测试中 async mock（`vi.fn().mockResolvedValue`）合法地没有 await |
| `@typescript-eslint/no-unused-vars` | 放宽为 `^_` 前缀豁免（装饰器元数据 / DI 场景） |
| `@typescript-eslint/no-empty-object-type` off | `{}` 作为约束类型在泛型场景有用 |

**类型安全豁免（第三档过渡，见 §第三档）**：

| 规则 | 过渡理由 |
|---|---|
| `@typescript-eslint/no-unsafe-argument` off | DTO 边界仍有 `any` 流入，先收窄类型再逐条放开 |
| `@typescript-eslint/no-unsafe-assignment` off | 同上 |
| `@typescript-eslint/no-unsafe-return` off | 同上 |
| `@typescript-eslint/no-unsafe-member-access` off | 同上 |
| `@typescript-eslint/no-unsafe-call` off | 同上（最大头，最后收） |

（共 5 条 `no-unsafe-*`；连同 `no-explicit-any` 即六处类型安全敞口，逐条放开计划见 §第三档。）

## 5. 第一档（2026-12-06 开启）

| 规则 | 配置 | 理由 |
|---|---|---|
| `no-var` | error | 杜绝 `var`，统一 `const`/`let` |
| `prefer-const` | error | 不会被重赋值的绑定一律 `const`（auto-fixable） |
| `eqeqeq` | `['error', 'smart']` | 禁 `==`/`!=`（`null == undefined` 等智能豁免） |
| `no-console` | `['error', { allow: ['info', 'warn', 'error'] }]` | 业务代码禁止裸 `console.log`；CLI 运维脚本（migrate / audit-stats）用 `console.info` 输出。前后端口径统一为 info/warn/error（2026-12-06 评审修订，消除无理由差异） |
| `@typescript-eslint/only-throw-error` | error | 只允许 throw `Error` 子类（Nest `HttpException` 均满足；catch 后重抛 unknown 默认放行） |
| `@typescript-eslint/no-misused-promises` | error | Promise 误用作同步值 / void 位置。后端无 JSX，`checksVoidReturn` 全开（2026-12-06 评审修订：移除复制自前端的 `attributes: false`） |

存量违规已全部修复（后端 4 处 CLI `console.log` → `console.info`，其余零改动）。

## 6. 第二档：`no-unnecessary-condition`（✅ 2026-12-06 与第一档同批开启）

- 规则：`@typescript-eslint/no-unnecessary-condition`（error）。
- 价值：揪出恒真/恒假判断、对非可空值判空等「看起来防御、实则死代码」。
- 修复口径（后端 11 处，行为全部保持不变）：
  - **运行时信任边界**（客户端入参 / DB 还原快照）：静态类型是合法字面量联合，但运行时来自不可信来源——按 wire 形状或 `unknown` 重新校验（blackjack / running-fast service 的动作校验、两个 round.writer 的快照结构校验、parseCards 元素判空）
  - **死防御清理**：e2e `app?.close()` 去掉多余可选链
- 验收口径（后端）：`npm run lint` + `npm test` + `npm run build` + `npm run test:e2e` 全绿；涉及统计口径时加 `npm run stats:audit`。（本次为纯 lint 配置落地，e2e 未随批运行，下批规则变更时补跑。）

## 7. 第三档（P2 规划，未实施）：逐步放开类型安全豁免

当前类型安全敞口见 §4 过渡子表。按「扰动从小到大」逐条放开，**每条一个 commit**，src 先行、test 保持宽松：

| 批次 | 规则 | 预期 |
|---|---|---|
| P2-1 | `no-unsafe-argument` | 违规最少，先试水 |
| P2-2 | `no-unsafe-return` | 收口 api/service 返回值 |
| P2-3 | `no-unsafe-assignment` | 常伴随 `any` DTO，配合收窄类型 |
| P2-4 | `no-unsafe-member-access` | 违规开始增多 |
| P2-5 | `no-unsafe-call` | 最大头，最后收 |

实施要点：

1. **开工前先量规模**（不改配置）：`npx eslint . --rule '@typescript-eslint/no-unsafe-argument: error' --no-cache`，单条 >30 处先收窄类型再开规则；
2. **与 DTO 边界类型收口配对推进**：`no-explicit-any` off 的敞口不收，`no-unsafe-assignment` 必然卡住——每批放开前先清对应边界的 `any`；
3. **测试放宽机制**：后端当前**无**测试 override 块，实施本档时在 `eslint.config.mjs` 新建 `files: ['test/**']` override，如需宽松在此局部放宽并记录理由，**不改全局**；前端已有 override 块，在其中新增 `rules` 段即可；
4. 修类型而非加 `eslint-disable`（`reportUnusedDisableDirectives` 已兜底）；
5. 每批验收：lint / test / build / test:e2e 全绿。

## 8. 命令速查

```bash
npm run lint        # 全仓检查（--max-warnings 0，警告即失败）
npm run lint:fix    # 自动修复（含 prefer-const 等可修复项）
npm run format:check # Prettier 风格检查
npm run test:e2e    # 第三档每批验收必跑（需 3307 MySQL 专用实例）
```
