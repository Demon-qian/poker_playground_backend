# ESLint 规则基线与演进路线

> 创建时间：2026-12-06；2026-12-06 第三次评审修订。本文件是 lint 规则的**单一事实源（权威版）**：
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
| `@typescript-eslint/no-unused-vars` | 放宽为 `^_` 前缀豁免（装饰器元数据 / DI 场景） |
| `@typescript-eslint/no-empty-object-type` off | **长期豁免**（与第三档无关，勿混淆为待放开项）：`{}` 作为约束类型在泛型场景有用 |

**类型安全收口总览（✅ 2026-12-06 第三档 + 四评收尾完成）**：

- 5 条 `no-unsafe-*`：src 全量 error；**放宽范围已收窄**（五轮收尾，2026-12-07）：仅
  `test/app.e2e-spec.ts` + `test/helpers/**` 关闭 4 条（86 处大头在 e2e spec 的 HTTP 客户端与
  `app.get()` any 链路），`no-unsafe-return` 不放宽；**单测 spec 已全部类型收口，与 src 同严**
  （vi.fn mock 显式 `Mock<T>` 类型、mock 实现去无谓 async）；前端 test 层实测 0 违规，
  override 已不含任何 rules
- `no-explicit-any`：四评摸底两仓库显式 any 均为 **0**，已转正为 error（原「DTO 边界 off」豁免取消）
- `require-await`：src 全量 error，仅 test override 放宽（原全局 off 的理由只针对测试，按四评口径收回 src）
- 残余放宽仅两处：`no-empty-object-type` off（长期豁免）+ 测试 override 块
- 运维脚本：`scripts/*.mjs` 不在 tsconfig project 内，走 `disableTypeChecked` 块（基础 lint
  照跑）；**`languageOptions` 必须写在 `...disableTypeChecked` 展开之后**——否则 globals
  被 tseslint 的默认语言配置覆盖，`process`/`console` 会冒 no-undef（2026-12-07 踩坑留痕）。
  **新增 `scripts/*.mjs` 文件后必须跑一次 `npm run lint` 确认基础 lint 能通过**（该块只关类型
  感知规则，`m[2].trim()` 这类对 `RegExpMatchArray` 的操作不受类型检查，是有意取舍）。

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
- 验收口径（后端）：lint + test + build + e2e 全绿；涉及统计口径时加 `stats:audit`。
  e2e 口径统一（三评修订）：**本地可选、CI 必跑**（GitHub Actions MySQL 8 服务容器）。

## 7. 第三档（✅ 2026-12-06 完成；四评收尾补分类与数据留痕）

开工前摸底（`npx eslint . --rule '...' --no-cache` 临时评估，不改配置）：
src 12 处 / test 102 处。四评补充分类：test 违规中 **86 处集中在 `app.e2e-spec.ts`**
（HTTP 客户端与 `app.get()` 的 any 链路），16 处在单测 spec 的 mock 赋值/成员访问。

| 批次 | 规则 | src 违规处理（原始摸底明细） |
|---|---|---|
| P2-1 | `no-unsafe-argument` | src 0（test 38 全在 app.e2e-spec.ts），直接开启；新建 `test/**` override 块 |
| P2-2 | `no-unsafe-return` | src 0（test 1），直接开启 |
| P2-3 | `no-unsafe-assignment` | **auth/db 边界类型收口**：新增 `AuthenticatedRequest` 共享类型（`getRequest<T>()` 泛型替代隐式 any，decorator/guard 共用）、`migrate status` 走 `query<T>` 泛型，src 4 处清零（decorator 1 / guard 2 / migrate 1） |
| P2-4 | `no-unsafe-member-access` | **P2-3 前摸底 6 处**（decorator 1 / guard 2 / migrate 3），P2-3 收口顺带清零后配置开启 |
| P2-5 | `no-unsafe-call` | **P2-3 前摸底 2 处**（均在 migrate `.map` 回调），随 P2-3 清零后配置开启 |

四评收尾（同日）：

- **test 分类落地**：`no-unsafe-return` 从 override 捞回——全 test 仅 1 处，修 `app.e2e-spec.ts`
  的 `RANK_VALUES[c.rank]`（`isRank` 守卫收窄）；其余 4 条维持 override（e2e spec 的 any 链路
  是主要构成，单测 16 处留待后续收窄 override 范围时处理）
- **`require-await` src 严格化**：原全局 off 的理由只针对测试；src 1 处修复
  （`running-fast startGame` 无 await，同步化，controller/单测同步调整）；test override 放宽
- **`no-explicit-any` 转正**：摸底两仓库显式 any 均为 0，直接开启为 error
- 测试放宽机制：`files: ['test/**']` override；全程未使用任何 eslint-disable
- 验收：lint / test / build 全绿；e2e 由 CI 必跑收口

## 8. 命令速查

```bash
npm run lint        # 全仓检查（--max-warnings 0，警告即失败）
npm run lint:fix    # 自动修复（含 prefer-const 等可修复项）
npm run format:check # Prettier 风格检查
npm run test:e2e    # 本地可选（需 3307 MySQL 专用实例）；CI 必跑
```
