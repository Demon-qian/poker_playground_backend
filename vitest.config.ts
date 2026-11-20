import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Windows 挂载盘（/mnt/f）I/O 慢，Nest TestingModule 编译可能超过默认 10s
    hookTimeout: 60_000,
    testTimeout: 60_000,
  },
});
