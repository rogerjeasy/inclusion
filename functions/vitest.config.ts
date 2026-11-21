import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkg = (p: string) => fileURLToPath(new URL(`../packages/${p}`, import.meta.url));

// Workspace packages are aliased, not installed (see tsconfig.json). Mirrors each package's
// `exports` map.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@inclusion\/trials$/, replacement: pkg('trials/src/index.ts') },
      { find: /^@inclusion\/trials\/gates$/, replacement: pkg('trials/src/gates.ts') },
      { find: /^@inclusion\/trials\/triage$/, replacement: pkg('trials/src/triage.ts') },
      { find: /^@inclusion\/schema$/, replacement: pkg('schema/src/index.ts') },
      { find: /^@inclusion\/schema\/(catalog|validate|pressure)$/, replacement: pkg('schema/src/$1.ts') },
      { find: /^@inclusion\/schema\/((?:generated|schemas)\/.*)$/, replacement: pkg('schema/$1') },
    ],
  },
  test: { environment: 'node' },
});
