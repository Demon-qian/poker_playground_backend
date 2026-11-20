import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Windows 挂载盘（/mnt/f）I/O 慢：真库建库迁移与 Nest 启动较耗时
    hookTimeout: 120_000,
    testTimeout: 120_000,
  },
});
