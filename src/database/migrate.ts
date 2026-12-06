import 'reflect-metadata';
import { createDataSource } from './data-source.js';

/**
 * 自研迁移 runner（ESM 原生，不依赖 typeorm CLI）：
 *   node dist/database/migrate.js run     执行迁移
 *   node dist/database/migrate.js revert  回滚最近一次迁移
 *   node dist/database/migrate.js status  查看迁移状态
 */
async function main(): Promise<void> {
  const command = process.argv[2] ?? 'run';
  const dataSource = createDataSource();
  await dataSource.initialize();
  try {
    if (command === 'run') {
      await dataSource.runMigrations({ transaction: 'each' });
    } else if (command === 'revert') {
      await dataSource.undoLastMigration();
    } else if (command === 'status') {
      const executed = await dataSource.query<Array<{ name: string }>>(
        'SELECT name FROM migrations ORDER BY id',
      );
      console.info(
        executed.length > 0
          ? `已执行迁移：${executed.map((r) => r.name).join(', ')}`
          : '尚未执行任何迁移',
      );
    } else {
      console.error(`未知命令：${command}（支持 run / revert / status）`);
      process.exitCode = 1;
    }
  } finally {
    await dataSource.destroy();
  }
}

await main();
