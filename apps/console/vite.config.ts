import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// The console (F-456-4) is served by the same Worker as the real app, at the same address, under
// /console/: its build goes into the real app's build folder, which the Worker serves
// (apps/api/wrangler.jsonc). It empties only its own folder there, and the root `build` script
// builds it after the real app, whose build empties the whole folder (build-order.test.ts).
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
    plugins: [react()],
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
