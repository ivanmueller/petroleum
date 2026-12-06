import { createReadStream, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig, type Plugin } from 'vitest/config';

// The console (F-456-4) is served by the same Worker as the real app, at the same address, under
// /console/: its build goes into the real app's build folder, which the Worker serves
// (apps/api/wrangler.jsonc). It empties only its own folder there, and the root `build` script
// builds it after the real app, whose build empties the whole folder (build-order.test.ts).
// The formations' outline files live in the real app's public folder (F-475-5c, G7), which the
// built app already serves at /outlines/. In development the console's own server serves the same
// files, a known file name only (lower-case letters and hyphens, `.geojson`), nothing else.
function outlines(): Plugin {
  const dir = resolve(__dirname, '../web/public/outlines');
  return {
    name: 'console-outlines',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/outlines', (req, res, next) => {
        const name = /^\/([a-z-]+\.geojson)(?:\?.*)?$/.exec(req.url ?? '')?.[1];
        const file = name ? resolve(dir, name) : null;
        if (!file || !existsSync(file)) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/geo+json');
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Everything prefixed VITE_ is built into the public bundle. A Mapbox secret token (sk.) must
  // never be, so the build stops instead (docs/DECISIONS.md, map decision).
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (env.VITE_MAPBOX_TOKEN?.trim().startsWith('sk.')) {
    throw new Error(
      'VITE_MAPBOX_TOKEN is a Mapbox secret token (sk.); use a public token (pk.) instead.',
    );
  }
  return {
    base: '/console/',
    plugins: [react(), outlines()],
    build: { outDir: '../web/dist/console', emptyOutDir: true },
    server: {
      // `pnpm --filter @grain/api dev` serves the API on 8787; the browser stays same-origin.
      proxy: { '/api': 'http://127.0.0.1:8787' },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
    },
  };
});
