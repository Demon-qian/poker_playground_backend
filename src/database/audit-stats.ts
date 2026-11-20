import 'reflect-metadata';
import { createDataSource } from './data-source.js';

/**
 * 统计对账脚本：从 game_record 聚合核对 player_game_stats 是否一致。
 *   node dist/database/audit-stats.js   （npm run stats:audit）
 * 不一致行以退出码 1 报告；无对账对象时提示。
 */

interface MismatchRow {
  player_id: number;
  game_type: string;
  record_total: string | number | null;
  record_win: string | number | null;
  record_lose: string | number | null;
  record_draw: string | number | null;
  stats_total: string | number | null;
  stats_win: string | number | null;
  stats_lose: string | number | null;
  stats_draw: string | number | null;
}

const n = (value: string | number | null): number => Number(value ?? 0);

async function main(): Promise<void> {
  const dataSource = createDataSource();
  await dataSource.initialize();
  try {
    // 双向核对：记录侧有而统计侧缺（LEFT JOIN 无匹配列全 NULL）与统计侧有而记录侧缺（UNION 追加）
    const rows = await dataSource.query<MismatchRow[]>(`
      SELECT COALESCE(g.player_id, s.player_id) AS player_id,
             COALESCE(g.game_type, s.game_type) AS game_type,
             g.total AS record_total, g.win AS record_win,
             g.lose AS record_lose, g.draw AS record_draw,
             s.total_games AS stats_total, s.win_count AS stats_win,
             s.lose_count AS stats_lose, s.draw_count AS stats_draw
      FROM (
        SELECT player_id, game_type, COUNT(*) AS total,
               SUM(result = 'win') AS win, SUM(result = 'lose') AS lose,
               SUM(result = 'draw') AS draw
        FROM game_record GROUP BY player_id, game_type
      ) g
      LEFT JOIN player_game_stats s
             ON s.player_id = g.player_id AND s.game_type = g.game_type
      UNION ALL
      SELECT s.player_id, s.game_type,
             NULL, NULL, NULL, NULL,
             s.total_games, s.win_count, s.lose_count, s.draw_count
      FROM player_game_stats s
      LEFT JOIN (SELECT DISTINCT player_id, game_type FROM game_record) g2
             ON g2.player_id = s.player_id AND g2.game_type = s.game_type
      WHERE g2.player_id IS NULL
    `);

    const mismatches = rows.filter(
      (row) =>
        n(row.record_total) !== n(row.stats_total) ||
        n(row.record_win) !== n(row.stats_win) ||
        n(row.record_lose) !== n(row.stats_lose) ||
        n(row.record_draw) !== n(row.stats_draw),
    );

    if (rows.length === 0) {
      console.log('对账通过：暂无对局记录与统计数据');
      return;
    }
    if (mismatches.length === 0) {
      console.log(`对账通过：${rows.length} 组 (player, game) 的统计与记录聚合一致`);
      return;
    }
    console.error(`对账不一致：${mismatches.length} 组（记录侧 ←→ 统计侧）`);
    for (const row of mismatches) {
      console.error(
        `player=${row.player_id} game=${row.game_type}: ` +
          `记录 total/win/lose/draw=${n(row.record_total)}/${n(row.record_win)}/${n(row.record_lose)}/${n(row.record_draw)} ` +
          `←→ 统计 total/win/lose/draw=${n(row.stats_total)}/${n(row.stats_win)}/${n(row.stats_lose)}/${n(row.stats_draw)}`,
      );
    }
    process.exitCode = 1;
  } finally {
    await dataSource.destroy();
  }
}

await main();
