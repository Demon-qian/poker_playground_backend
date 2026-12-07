// CI 运维脚本共用模块（scripts/ci-env.mjs）：env 读取 + 对账库守卫 + 连接参数。
// 三个对账脚本（ensure-db / seed-audit / audit-negative）统一引用，避免重复与漂移。
import { readFileSync } from 'node:fs';

/** 对账库白名单：仅允许专用对账库。开发库与 e2e 测试库（poker_playground_test）一律禁止 */
export const AUDIT_DB = 'poker_playground_audit_ci';

/** 环境变量优先（CI 注入），本地回退读 backend/.env；.env 缺失静默跳过 */
export function loadCiEnv() {
  const env = { ...process.env };
  try {
    for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      // 空值跳过（八评 P0-3）：否则 `DB_PORT=` 会写成空串 → Number('') = 0 连到端口 0
      if (m && env[m[1]] === undefined && m[2].trim() !== '') {
        env[m[1]] = m[2].trim();
      }
    }
  } catch {
    /* CI 环境无 .env */
  }
  return env;
}

/** 守卫：DB_DATABASE 必须是白名单库名，否则拒绝执行（防止误写开发库 / 破坏 e2e 隔离） */
export function assertAuditDb(env) {
  const db = env.DB_DATABASE;
  if (db !== AUDIT_DB) {
    console.error(
      `拒绝执行：DB_DATABASE 必须为 ${AUDIT_DB}（当前：${db ?? '未设置'}）；` +
        '开发库与 e2e 测试库（*_test）一律禁止写入种子/对账数据',
    );
    process.exit(1);
  }
  return db;
}

/** 统一连接参数（默认端口与 src/database/data-source.ts 口径一致；非法端口直接拒绝） */
export function dbConnectionOptions(env, { withDatabase = true } = {}) {
  const port = Number(env.DB_PORT ?? 3306);
  if (!Number.isInteger(port) || port <= 0) {
    console.error(`拒绝执行：DB_PORT 非法（${env.DB_PORT ?? '未设置'}）`);
    process.exit(1);
  }
  return {
    host: env.DB_HOST ?? 'localhost',
    port,
    user: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    ...(withDatabase ? { database: env.DB_DATABASE } : {}),
  };
}
