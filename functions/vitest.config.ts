import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkg = (p: string) => fileURLToPath(new URL(`../packages/${p}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@inclusion\/trials$/, replacement: pkg('trials/src/index.ts') },
      { find: /^@inclusion\/schema$/, replacement: pkg('schema/src/index.ts') },
      { find: /^@inclusion\/schema\/(.*)$/, replacement: pkg('schema/$1') },
    ],
  },
  test: { environment: 'node' },
});
