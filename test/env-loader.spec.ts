import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnvFile } from '../src/database/env.js';

describe('loadEnvFile（.env 加载器）', () => {
  it('不覆盖已存在的环境变量', () => {
    const original = process.env.DB_HOST;
    process.env.DB_HOST = 'preset-host';
    loadEnvFile();
    expect(process.env.DB_HOST).toBe('preset-host');
    // 还原为原值（可能原本不存在），避免污染同进程的后续用例
    if (original === undefined) {
      delete process.env.DB_HOST;
    } else {
      process.env.DB_HOST = original;
    }
  });

  it('指定路径的 .env 中的键在未预设时会被加载（临时文件，环境无关）', () => {
    // 临时 .env 注入：CI（无仓库 .env、纯环境变量）与本地行为一致，均为真跑
    const dir = mkdtempSync(join(tmpdir(), 'env-loader-'));
    const envFile = join(dir, '.env');
    writeFileSync(envFile, 'DB_PORT=3399\n');
    const original = process.env.DB_PORT;
    delete process.env.DB_PORT;
    try {
      loadEnvFile(envFile);
      expect(process.env.DB_PORT).toBe('3399');
    } finally {
      if (original === undefined) {
        delete process.env.DB_PORT;
      } else {
        process.env.DB_PORT = original;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
