import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', '*.tsbuildinfo', 'eslint.config.mjs', '.eslintcache'],
  },
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
      globals: {
        ...globals.node,
      },
    },
    rules: {
      // 第一档（见 docs/lint-rules.md §第一档）
      'no-var': 'error',
      'prefer-const': 'error',
      'eqeqeq': ['error', 'smart'],
      // CLI 运维脚本（migrate / audit-stats）用 console.info 输出，业务代码禁止裸 log
      'no-console': ['error', { allow: ['info', 'warn', 'error'] }],
      '@typescript-eslint/only-throw-error': 'error',
      // 第二档：恒真/恒假与冗余判空检查（见 docs/lint-rules.md §第二档）
      '@typescript-eslint/no-unnecessary-condition': 'error',
      // Promise 误用检查（checksVoidReturn 全开：后端无 JSX，无需 attributes 豁免）
      '@typescript-eslint/no-misused-promises': 'error',
      // 与原 .oxlintrc.json 对齐
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'error',
      // 测试中的 async mock（vi.fn().mockResolvedValue 等）合法地没有 await
      '@typescript-eslint/require-await': 'off',
      // 装饰器元数据 / DI 场景下的常见放宽
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // 第三档 P2-1/P2-2：src 零违规，直接开启（原豁免见 docs/lint-rules.md §第三档）
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      // 第三档 P2-3：auth 请求对象与 migrate query 泛型收口后开启（docs/lint-rules.md §第三档）
      '@typescript-eslint/no-unsafe-assignment': 'error',
      // 第三档 P2-4/P2-5：P2-3 的类型收口已清零 src 违规，直接开启
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      // 类型安全豁免（第三档过渡，见 docs/lint-rules.md §第三档）
      '@typescript-eslint/no-empty-object-type': 'off',
    },
  },
  {
    // 测试文件：vi.fn() 等 mock 链路天然是 any，类型安全规则局部放宽（docs/lint-rules.md §第三档）
    files: ['test/**'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
);
