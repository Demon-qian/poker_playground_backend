# AGENTS.md — Poker Playground 后端

## 项目约定

- 本仓库是 poker_playground 的后端，前端在 `../frontend`（独立仓库）。
- 文档即上下文：**修改功能时同步更新** `docs/`（architecture / database / api / rules）和 `plans/` 中对应条目，支持新会话恢复上下文。
- 游戏规则以 `docs/rules.md` 为单一事实源；修改规则必须先改文档再改代码。
- 未经确认不得擅自更改技术栈和数据库结构。
- AI 任务应明确可修改范围和交付目标；不同游戏模块的业务规则相互独立，不越界修改其他模块。
- `.env` 含数据库密码，禁止提交，模板见 `.env.example`。

## 验收要求

1. `npm run lint` 通过。
2. TypeScript 类型检查通过（`npm run build`）。
3. 构建成功，游戏基本规则及异常操作验证通过。

## NestJS 技术要点

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.
