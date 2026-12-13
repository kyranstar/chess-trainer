import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };
import { APP_DESCRIPTION, socialTags } from './src/app/socialTags';

export default defineConfig({
  base: './',
  // A published build carries its commit ("0.1.0+11f04bb"), so the admin page can tell builds apart.
  define: { __APP_VERSION__: JSON.stringify(process.env.VITE_BUILD ? `${pkg.version}+${process.env.VITE_BUILD}` : pkg.version) },
  // One eagerly loaded bundle is deliberate: the whole app must be precached for offline use.
  build: { chunkSizeWarningLimit: 800 },
  plugins: [
    react(),
    // A published build says what a shared link shows (ADR-066); a local build has no address to name.
    { name: 'social-tags', transformIndexHtml: () => socialTags(process.env.VITE_PUBLIC_URL) },
    // Browser tests only (ADR-094): `vite preview` serves a next version of the service worker
    // to a browser that carries the cookie next-version=1. A published build has no such server.
    {
      name: 'next-version-for-tests',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (!(req.url ?? '').replace(/\?.*/, '').endsWith('/sw.js') || !/(?:^|;\s*)next-version=1(?:;|$)/.test(req.headers.cookie ?? '')) return next();
          const sw = readFileSync(resolve(server.config.root, server.config.build.outDir, 'sw.js'), 'utf8');
          res.setHeader('Content-Type', 'text/javascript');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(`${sw}\n// next version\n`);
        });
      },
    },
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Chess Trainer',
        short_name: 'Trainer',
        description: APP_DESCRIPTION,
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        background_color: '#eef1ec',
        theme_color: '#1f3b2c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell + rights-cleared packs only. Never caches third-party course pages.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json,wasm}'],
        globIgnores: ['engine/package.json'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tools/**/*.test.ts'],
    setupFiles: ['src/test-setup.ts'],
  },
});
