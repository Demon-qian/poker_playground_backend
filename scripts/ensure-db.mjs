// 建库（scripts/ensure-db.mjs）：若对账库不存在则创建（utf8mb4）。
// 守卫见 ci-env.mjs：库名必须为白名单 poker_playground_audit_ci。
// 用法：node scripts/ensure-db.mjs（在 migration:run 之前执行）。
import mysql from 'mysql2/promise';
import {
  assertAuditDb,
  dbConnectionOptions,
  loadCiEnv,
} from './ci-env.mjs';

const env = loadCiEnv();
const DB = assertAuditDb(env);

const conn = await mysql.createConnection(dbConnectionOptions(env, { withDatabase: false }));
await conn.query(
  `CREATE DATABASE IF NOT EXISTS \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
);
await conn.end();
console.info(`数据库已就绪：${DB}`);
