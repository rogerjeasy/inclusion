import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import webLayerRules from './apps/web/eslint-layer-rules.mjs';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      // Local agent worktrees (git-ignored checkouts of other branches).
      '.claude/**',
      '**/dist/**',
      '**/lib/**',
      '**/build/**',
      '**/.gradle/**',
      '**/.build/**',
      'packages/schema/generated/**',
      'apps/web/src/records/geo/zipCentroids.data.ts',
      'apps/android/**',
      'apps/ios/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  // Layer rules for the web app (architecture §6.2)
  ...webLayerRules.map((c) => ({ ...c, files: c.files.map((f) => `apps/web/${f}`) })),
);
