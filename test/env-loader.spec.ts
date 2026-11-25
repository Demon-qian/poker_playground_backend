import { describe, expect, it } from 'vitest';
import { loadEnvFile } from '../src/database/env.js';

describe('loadEnvFile（.env 加载器）', () => {
  it('不覆盖已存在的环境变量', () => {
    process.env.DB_HOST = 'preset-host';
    loadEnvFile();
    expect(process.env.DB_HOST).toBe('preset-host');
    // 还原，避免影响其他用例（e2e 走独立进程，单测进程内保持环境干净）
    process.env.DB_HOST = 'localhost';
  });

  it('.env 中的键在未预设时会被加载', () => {
    // 单测进程此前可能已加载 .env；先删除再触发加载，验证值来自 .env
    const original = process.env.DB_PORT;
    delete process.env.DB_PORT;
    loadEnvFile();
    expect(process.env.DB_PORT).toBe('3306');
    process.env.DB_PORT = original;
  });
});
