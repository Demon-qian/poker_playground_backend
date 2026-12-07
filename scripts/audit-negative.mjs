// 对账负向用例（scripts/audit-negative.mjs）：证明 stats:audit「不一致会被抓到」。
// 流程：改脏记录侧 → 断言对账退出码非 0 → **finally 无条件恢复** → 断言对账退出码 0。
// 守卫见 ci-env.mjs：库名必须为白名单 poker_playground_audit_ci。
import { execSync } from 'node:child_process';
import mysql from 'mysql2/promise';
import {
  assertAuditDb,
  dbConnectionOptions,
  loadCiEnv,
} from './ci-env.mjs';

const env = loadCiEnv();
assertAuditDb(env);

const SEED_SESSION = 'audit-seed-bj-win';
// 一律参数化（八评 P2-8），与项目其他 SQL 风格一致
const CORRUPT = 'UPDATE game_record SET result = ? WHERE session_id = ?';
const CORRUPT_ARGS = ['lose', SEED_SESSION];
const RESTORE = 'UPDATE game_record SET result = ? WHERE session_id = ?';
const RESTORE_ARGS = ['win', SEED_SESSION];

const conn = await mysql.createConnection(dbConnectionOptions(env));

/** 跑一次对账：返回 true = 通过（退出码 0） */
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

let exitCode = 0;
try {
  // 负向：改脏记录侧（统计侧 win_count+1 会被 CHECK 约束 chk_stats_sum_equals_total 拦下）
  await conn.query(CORRUPT, CORRUPT_ARGS);
  if (runAudit('负向：记录 result 改脏后')) {
    console.error('负向用例失败：记录被改脏但对账仍通过——audit 的不一致检测失效！');
    exitCode = 1;
  }
} catch (error) {
  console.error('负向步骤异常：', error);
  exitCode = 1;
} finally {
  // 无条件恢复：任何失败路径（对账异常 / DB 抖动 / 进程中断前的异常）都不留脏数据
  try {
    await conn.query(RESTORE, RESTORE_ARGS);
  } catch (error) {
    console.error('恢复失败，对账库可能残留不一致数据：', error);
    exitCode = 1;
  }
  await conn.end();
}

if (exitCode === 0 && !runAudit('正向：恢复后')) {
  console.error('正向用例失败：恢复后对账仍失败');
  exitCode = 1;
}

if (exitCode === 0) {
  console.info('对账负向/正向用例全部通过');
}
process.exit(exitCode);
