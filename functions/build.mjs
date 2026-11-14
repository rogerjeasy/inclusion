// Bundles the functions into lib/index.js. Workspace packages (@inclusion/trials, @inclusion/schema
// and their dependencies such as Ajv) are inlined; the Firebase SDKs stay external so the CLI can
// discover triggers and Cloud Build installs them from package.json.
import { rmSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('lib', { recursive: true, force: true });
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'lib/index.js',
  sourcemap: true,
  external: ['firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*'],
  // Bundled CommonJS dependencies (Ajv) call require(); give the ESM bundle one.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'warning',
});
