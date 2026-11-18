import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';
import { PlayerEntity } from '../player/player.entity.js';
import { GameRecordEntity } from '../game-record/game-record.entity.js';
import { BlackjackRoundEntity } from '../blackjack/blackjack-round.entity.js';
import { RunningFastRoundEntity } from '../running-fast/running-fast-round.entity.js';
import { PlayerGameStatsEntity } from '../stats/player-game-stats.entity.js';
import { Baseline1760000000000 } from '../migrations/1760000000000-baseline.js';

/** 供迁移 CLI 使用的极简 .env 加载器（不覆盖已存在的环境变量） */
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
loadEnvFile();

/** 迁移场景使用显式实体列表（非 autoLoadEntities），与运行时配置保持一致 */
export function createDataSource(): DataSource {
  return new DataSource({
    type: 'mysql',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE ?? 'poker_playground',
    entities: [
      PlayerEntity,
      GameRecordEntity,
      BlackjackRoundEntity,
      RunningFastRoundEntity,
      PlayerGameStatsEntity,
    ],
    migrations: [Baseline1760000000000],
    timezone: 'Z',
    synchronize: false,
  });
}
