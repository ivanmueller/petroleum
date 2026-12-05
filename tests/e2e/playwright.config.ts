import { defineConfig, devices } from '@playwright/test';

import { AUTH_STATE } from './specs/supabase';

const PORT = 8787;
const CI = Boolean(process.env.CI);
// `pnpm look` (F-421) draws the build it has just made, never a server left running from before.
// It is known by the script's name, which pnpm passes on every system, so the command needs no
// `VAR=value` prefix that the Windows shell cannot run (F-434). `E2E_LOOK=1` still works for a
// direct `playwright test`.
// `pnpm look:map` (F-443) is the same run, refused unless the map is drawn (look.spec.ts).
const LOOK =
  Boolean(process.env.E2E_LOOK) ||
  process.env.npm_lifecycle_event === 'look' ||
  process.env.npm_lifecycle_event === 'look:map';

// Signs a synthetic user in with password + TOTP and saves the session.
const SETUP = { name: 'setup', testMatch: ['auth.setup.ts'] };

// Look and compare (F-421): pictures of each screen, made only by `pnpm look` (the e2e package's `look` script),
// never by CI or `pnpm e2e`, which do not have these projects at all.
const LOOK_PROJECTS = [
  {
    name: 'look-desktop',
    testMatch: ['look.spec.ts'],
    dependencies: ['setup'],
    use: {
      ...devices['Desktop Chrome'],
      viewport: { width: 1440, height: 900 },
      storageState: AUTH_STATE,
    },
  },
  {
    name: 'look-phone',
    testMatch: ['look.spec.ts'],
    dependencies: ['setup'],
    use: { ...devices['Pixel 7'], storageState: AUTH_STATE },
  },
];

export default defineConfig({
  testDir: './specs',
  forbidOnly: CI,
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    trace: 'retain-on-failure',
  },
  projects: LOOK
    ? [SETUP, ...LOOK_PROJECTS]
    : [
        SETUP,
        {
          name: 'desktop',
          testMatch: [
            'desktop.spec.ts',
            'routing.spec.ts',
            'auth.spec.ts',
            'team.spec.ts',
            'console.spec.ts',
          ],
          dependencies: ['setup'],
          use: {
            ...devices['Desktop Chrome'],
            viewport: { width: 1440, height: 900 },
            storageState: AUTH_STATE,
          },
        },
        {
          name: 'phone',
          testMatch: ['phone.spec.ts'],
          dependencies: ['setup'],
          use: { ...devices['Pixel 7'], storageState: AUTH_STATE },
        },
        // The console's sign-out (F-456-4-D1-02): it ends the session the setup saved, everywhere,
        // so it runs after every project that uses that session.
        {
          name: 'console-sign-out',
          testMatch: ['console-sign-out.spec.ts'],
          dependencies: ['desktop', 'phone'],
          use: { ...devices['Pixel 7'], storageState: AUTH_STATE },
        },
      ],
  // The built web app (`pnpm build`) served by the staging Worker config, as deployed.
  // Point both at a local Supabase first: see README "Browser tests".
  webServer: {
    // The staging configuration still names a hosted sign-in project: start only on local values.
    command: `node ../../scripts/require-local-auth.js && pnpm --filter @grain/api exec wrangler dev --env staging --ip 127.0.0.1 --port ${String(PORT)}`,
    url: `http://127.0.0.1:${String(PORT)}/api/v1/health`,
    reuseExistingServer: !CI && !LOOK,
    timeout: 120_000,
  },
});
