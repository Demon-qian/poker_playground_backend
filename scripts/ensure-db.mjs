// 建库（scripts/ensure-db.mjs）：若 DB_DATABASE 不存在则创建（utf8mb4）。
// 守卫与 seed-audit 相同：库名必须以 _ci / _test 结尾，防止误操作开发库。
// 用法：node scripts/ensure-db.mjs（在 migration:run 之前执行）。
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';

const env = { ...process.env };
try {
  for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].trim();
  }
} catch {
  /* .env 不存在（CI）时静默跳过 */
}

const DB = env.DB_DATABASE;
if (!DB || !/_(ci|test)$/.test(DB)) {
  console.error(
    `拒绝执行：DB_DATABASE 必须以 _ci 或 _test 结尾（当前：${DB ?? '未设置'}），防止误操作开发库`,
  );
  process.exit(1);
}

const conn = await mysql.createConnection({
  host: env.DB_HOST ?? 'localhost',
  port: Number(env.DB_PORT ?? 3306),
  user: env.DB_USERNAME,
  password: env.DB_PASSWORD,
});
await conn.query(
  `CREATE DATABASE IF NOT EXISTS \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
);
await conn.end();
console.info(`数据库已就绪：${DB}`);
