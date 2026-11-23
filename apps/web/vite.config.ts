/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { assertReleaseKeys } from './src/infra/bundle/signingKeys.ts';
import { deHearthPush } from './src/application/i18n/catalogs/deHearthPush.ts';
import { enHearthPush } from './src/application/i18n/catalogs/enHearthPush.ts';
import { esHearthPush } from './src/application/i18n/catalogs/esHearthPush.ts';
import { frHearthPush } from './src/application/i18n/catalogs/frHearthPush.ts';
import { itHearthPush } from './src/application/i18n/catalogs/itHearthPush.ts';
import { hearthPushWorkerSource } from './src/infra/push/serviceWorker.ts';
import { PATHS } from './src/ui/routing/paths.ts';

const SIGNING_KEYS = fileURLToPath(
  new URL('../../packages/conformance/signing/keys.json', import.meta.url),
);

/**
 * Fail closed (TRI-11, contract C1): a production build must embed at least one well-formed
 * bundle signing key, so a build that would accept an unsigned trial list can never ship.
 */
function requireSigningKeys(): Plugin {
  return {
    name: 'inclusion:require-signing-keys',
    apply: (_config, env) => env.command === 'build' && env.mode === 'production',
    buildStart() {
      try {
        assertReleaseKeys(JSON.parse(readFileSync(SIGNING_KEYS, 'utf8')));
      } catch (e) {
        this.error(`Bundle signing keys: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}

/**
 * Hearth push: the small service worker that shows the generic notice, generated with the notice
 * in the five languages from the web catalogs (served in dev, emitted at build).
 */
function hearthPushWorker(): Plugin {
  const FILE = 'hearth-push-sw.js';
  const text = (c: { hearthPush: { title: string; body: string } }) => ({
    title: c.hearthPush.title,
    body: c.hearthPush.body,
  });
  const source = () =>
    hearthPushWorkerSource(
      {
        en: text(enHearthPush),
        fr: text(frHearthPush),
        es: text(esHearthPush),
        de: text(deHearthPush),
        it: text(itHearthPush),
      },
      PATHS.circle,
    );
  return {
    name: 'inclusion:hearth-push-worker',
    configureServer(server) {
      server.middlewares.use(`/${FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript');
        res.end(source());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: FILE, source: source() });
    },
  };
}

const APP_VERSION = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;

export default defineConfig({
  // Compared with Remote Config min_app_version_web (OPS-05).
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Local dev: the trial bundle comes from the deployed app site (served by serveBundle there).
  server: {
    proxy: { '/bundles': { target: 'https://inclusion-2fd28-app.web.app', changeOrigin: true } },
  },
  plugins: [
    requireSigningKeys(),
    hearthPushWorker(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      // Offline app shell (UX-08). The current trial bundle is cached by the bundle manager.
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Link-preview image for crawlers only; the app never shows it. The Hearth push worker is
        // its own service worker (its own scope), never part of the app shell cache.
        // Vietnamese font subsets still load on demand (unicode-range); none of our five languages need them.
        globIgnores: ['og-image.png', '**/*-vietnamese-*.woff2', 'hearth-push-sw.js'],
        navigateFallback: '/index.html',
        // Server paths (bundles, OpenCriteria files and API) must reach the network, not the app shell.
        navigateFallbackDenylist: [/^\/bundles\//, /^\/open\//, /^\/api\//],
        // The app must work offline (Airplane Challenge), so the main chunk has to be precached:
        // a chunk over this limit fails the build instead of silently dropping out of the cache.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      manifest: {
        name: 'Inclusion',
        short_name: 'Inclusion',
        description: 'Private clinical-trial screening, on your device.',
        theme_color: '#0b2b25',
        background_color: '#f6f2ea',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icon-maskable-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    passWithNoTests: true,
    // UI tests render whole pages; under a loaded CI machine 5 s is too tight and flakes.
    testTimeout: 20_000,
  },
});
