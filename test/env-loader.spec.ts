import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadEnvFile } from '../src/database/env.js';

// 「从 .env 加载」依赖仓库根目录存在 .env（CI 用环境变量注入、无 .env 文件），缺失时跳过该用例
const envFileExists = existsSync(
  fileURLToPath(new URL('../.env', import.meta.url)),
);

describe('loadEnvFile（.env 加载器）', () => {
  it('不覆盖已存在的环境变量', () => {
    process.env.DB_HOST = 'preset-host';
    loadEnvFile();
    expect(process.env.DB_HOST).toBe('preset-host');
    // 还原，避免影响其他用例（e2e 走独立进程，单测进程内保持环境干净）
    process.env.DB_HOST = 'localhost';
  });

  it.skipIf(!envFileExists)('.env 中的键在未预设时会被加载', () => {
    // 单测进程此前可能已加载 .env；先删除再触发加载，验证值来自 .env
    // 不硬编码具体端口（.env 随环境演进：3306 共享实例 → 3307 专用实例），
    // 加载器职责是「键存在且为字符串」，具体值由部署环境决定
    const original = process.env.DB_PORT;
    delete process.env.DB_PORT;
    loadEnvFile();
    expect(typeof process.env.DB_PORT).toBe('string');
    expect(process.env.DB_PORT!.length).toBeGreaterThan(0);
    process.env.DB_PORT = original;
  });
});
