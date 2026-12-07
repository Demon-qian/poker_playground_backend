// 对账负向用例（scripts/audit-negative.mjs）：证明 stats:audit「不一致会被抓到」。
// 流程：故意改脏一条统计 → 断言对账退出码非 0 → 恢复 → 断言对账退出码 0。
// 守卫与 seed-audit 相同：库名必须以 _ci / _test 结尾。
import { execSync } from 'node:child_process';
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
  console.error(`拒绝执行：DB_DATABASE 必须以 _ci 或 _test 结尾（当前：${DB ?? '未设置'}）`);
  process.exit(1);
}

const conn = await mysql.createConnection({
  host: env.DB_HOST ?? 'localhost',
  port: Number(env.DB_PORT ?? 3306),
  user: env.DB_USERNAME,
  password: env.DB_PASSWORD,
  database: DB,
});

function runAudit(label) {
  try {
    execSync('npm run stats:audit', { stdio: 'pipe' });
    console.info(`[${label}] 对账通过（退出码 0）`);
    return true;
  } catch {
    console.info(`[${label}] 对账失败（退出码非 0）——不一致被正确捕获`);
    return false;
  }
}

// 负向：改脏记录侧（seed 天胡局的 result win→lose → 与统计聚合不一致）。
// 注：统计侧的 win_count+1 会被 CHECK 约束 chk_stats_sum_equals_total 拦下，
// 因此改 game_record 的 result——同样制造「记录聚合 vs 统计」不一致。
await conn.query("UPDATE game_record SET result = 'lose' WHERE session_id = 'audit-seed-bj-win'");
if (runAudit('负向：记录 result 改脏后')) {
  console.error('负向用例失败：记录被改脏但对账仍通过——audit 的不一致检测失效！');
  await conn.end();
  process.exit(1);
}

// 正向：恢复 → 对账必须重新通过
await conn.query("UPDATE game_record SET result = 'win' WHERE session_id = 'audit-seed-bj-win'");
if (!runAudit('正向：恢复后')) {
  console.error('正向用例失败：恢复后对账仍失败');
  await conn.end();
  process.exit(1);
}

await conn.end();
console.info('对账负向/正向用例全部通过');
