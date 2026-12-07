// CI 对账种子（scripts/seed-audit.mjs）：向对账库注入与统计一致的固定对局数据，
// 供 stats:audit 产生有意义的对账（空库直接 audit 会「暂无记录快速通过」）。
// 守卫：DB_DATABASE 必须以 _ci / _test 结尾，防止误写开发库（CI 用 poker_playground_audit_ci）。
// 用法：node scripts/seed-audit.mjs（前置：库已建 + npm run migration:run 已跑）。
// 幂等：按种子 player（id 999001 / username ci_audit_seed）在事务内先删后插。
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';

// 环境变量优先（CI 注入），本地回退读 backend/.env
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
    `拒绝执行：DB_DATABASE 必须以 _ci 或 _test 结尾（当前：${DB ?? '未设置'}），防止误写开发库`,
  );
  process.exit(1);
}

const conn = await mysql.createConnection({
  host: env.DB_HOST ?? 'localhost',
  port: Number(env.DB_PORT ?? 3306),
  user: env.DB_USERNAME,
  password: env.DB_PASSWORD,
  database: DB,
});

const PLAYER_ID = 999001;
await conn.beginTransaction();
try {
  await conn.query('DELETE FROM player_game_stats WHERE player_id = ?', [PLAYER_ID]);
  await conn.query('DELETE FROM game_record WHERE player_id = ?', [PLAYER_ID]);
  await conn.query('DELETE FROM player WHERE id = ?', [PLAYER_ID]);

  await conn.query(
    `INSERT INTO player (id, username, password_hash, nickname, created_at, updated_at)
     VALUES (?, 'ci_audit_seed', 'seed-not-a-real-hash', 'CI 对账种子', NOW(3), NOW(3))`,
    [PLAYER_ID],
  );

  const records = [
    ['audit-seed-bj-win', 'blackjack', 'win'],
    ['audit-seed-bj-lose', 'blackjack', 'lose'],
    ['audit-seed-bj-draw', 'blackjack', 'draw'],
    ['audit-seed-rf-lose', 'running-fast', 'lose'],
  ];
  for (const [sessionId, gameType, result] of records) {
    await conn.query(
      `INSERT INTO game_record (session_id, game_type, player_id, result, started_at, ended_at, created_at)
       VALUES (?, ?, ?, ?, '2026-12-07 12:00:00.000', '2026-12-07 12:01:00.000', '2026-12-07 12:01:00.000')`,
      [sessionId, gameType, PLAYER_ID, result],
    );
  }

  await conn.query(
    `INSERT INTO player_game_stats (player_id, game_type, total_games, win_count, lose_count, draw_count, updated_at)
     VALUES (?, 'blackjack', 3, 1, 1, 1, NOW(3)), (?, 'running-fast', 1, 0, 1, 0, NOW(3))`,
    [PLAYER_ID, PLAYER_ID],
  );
  await conn.commit();
  console.info(`审计种子已写入 ${DB}：player 999001（blackjack 3 / running-fast 1）`);
} catch (error) {
  await conn.rollback();
  console.error('种子写入失败，已回滚');
  throw error;
} finally {
  await conn.end();
}
