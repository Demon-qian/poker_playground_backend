import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { createDataSource } from '../../src/database/data-source.js';

/** e2e 专用独立测试库（与开发库 poker_playground 隔离，测试后销毁） */
export const E2E_DB_NAME = 'poker_playground_test';

const TABLES = ['blackjack_round', 'running_fast_round', 'game_record', 'player_game_stats', 'player'];

/** 极简 .env 加载器（不覆盖已有环境变量，与 data-source.ts 行为一致） */
function loadEnvFile(): void {
  const envPath = fileURLToPath(new URL('../../.env', import.meta.url));
  let content: string;
  try {
    content = readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && !(match[1] in process.env)) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
}

async function createAdminConnection(): Promise<mysql.Connection> {
  loadEnvFile();
  return mysql.createConnection({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  });
}

/**
 * 准备独立测试库：DROP → CREATE → 跑基线迁移。
 * 调用方须在此之前设置 process.env.DB_DATABASE = E2E_DB_NAME（须早于 AppModule 导入）。
 */
export async function prepareTestDatabase(): Promise<void> {
  const admin = await createAdminConnection();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${E2E_DB_NAME}`);
    await admin.query(
      `CREATE DATABASE ${E2E_DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await admin.end();
  }
  const dataSource = createDataSource();
  await dataSource.initialize();
  try {
    await dataSource.runMigrations({ transaction: 'each' });
  } finally {
    await dataSource.destroy();
  }
}

/** 清空业务表（保留 migrations），保证用例之间互不串扰 */
export async function truncateTables(): Promise<void> {
  const admin = await createAdminConnection();
  try {
    await admin.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of TABLES) {
      await admin.query(`TRUNCATE TABLE ${E2E_DB_NAME}.${table}`);
    }
    await admin.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await admin.end();
  }
}

/** 测试结束后销毁测试库 */
export async function dropTestDatabase(): Promise<void> {
  const admin = await createAdminConnection();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${E2E_DB_NAME}`);
  } finally {
    await admin.end();
  }
}

/** 直连测试库执行 SQL（用于 DB 级断言，如唯一索引兜底验证） */
export async function queryTestDb<T = unknown>(sql: string, params: unknown[] = []): Promise<T[]> {
  loadEnvFile();
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: E2E_DB_NAME,
  });
  try {
    const [rows] = await connection.query(sql, params);
    return rows as T[];
  } finally {
    await connection.end();
  }
}
