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
      '@typescript-eslint/no-floating-promises': 'error',
      // 摸底显式 any 为 0（四评转正）：src 全程禁 any
      '@typescript-eslint/no-explicit-any': 'error',
      // require-await：src 严格（startGame 同步化修复 1 处）；测试在 override 放宽
      '@typescript-eslint/require-await': 'error',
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
      // 长期豁免（见 docs/lint-rules.md §4）：{} 作为泛型约束场景有用，与第三档无关
      '@typescript-eslint/no-empty-object-type': 'off',
    },
  },
  {
    // 放宽范围已收窄（2026-12-07 五轮收尾）：仅 e2e spec 的 any 链路（HTTP 客户端与
    // app.get() 返回值）；单测 spec 已全部按类型收口，与 src 同严。
    // no-unsafe-return 不在放宽列表（e2e 唯一一处已修）。
    files: ['test/app.e2e-spec.ts', 'test/helpers/**'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    // 运维脚本（scripts/*.mjs）不在 tsconfig project 内：仅关闭类型感知规则，基础 lint 照跑
    // （注意顺序：disableTypeChecked 在前，languageOptions 后置避免被其覆盖）
    files: ['scripts/**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: { globals: { ...globals.node } },
  },
);
