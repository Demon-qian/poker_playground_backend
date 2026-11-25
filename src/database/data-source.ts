import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { loadEnvFile } from './env.js';
import { PlayerEntity } from '../player/player.entity.js';
import { GameRecordEntity } from '../game-record/game-record.entity.js';
import { BlackjackRoundEntity } from '../blackjack/blackjack-round.entity.js';
import { RunningFastRoundEntity } from '../running-fast/running-fast-round.entity.js';
import { PlayerGameStatsEntity } from '../stats/player-game-stats.entity.js';
import { Baseline1760000000000 } from '../migrations/1760000000000-baseline.js';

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
