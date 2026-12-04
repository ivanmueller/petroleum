import { defineConfig, devices } from '@playwright/test';

// The design loop (F-453): one piece of a screen drawn from the fixture view (F-451), measured and
// set beside its anchor picture. Its own configuration, apart from playwright.config.ts: no
// sign-in, no Worker and no database, since the fixture view answers every request to the API in
// the browser. Run by `pnpm design`, never by CI, `pnpm e2e` or `pnpm look`.
const PORT = 5198;

export default defineConfig({
  testDir: './design',
  testMatch: ['design.spec.ts'],
  outputDir: './design-out/.playwright',
  reporter: 'list',
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    trace: 'off',
  },
  webServer: {
    command: `pnpm --filter @grain/web exec vite --config vite.gallery.config.ts --host 127.0.0.1 --port ${String(PORT)} --strictPort`,
    url: `http://127.0.0.1:${String(PORT)}/gallery.html`,
    // It draws the checkout it was started in, never a server left running from before.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
