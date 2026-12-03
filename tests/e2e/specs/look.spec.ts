import { expect, test } from '@playwright/test';

/**
 * Look and compare (F-421): each screen drawn as the person sees it, saved as a picture to be
 * looked at beside the design references (`.claude/skills/frontend/SKILL.md`, "Look and
 * compare"). It asserts nothing about pixels: it fails only when a screen does not load. Run with
 * `pnpm look`, which builds the current checkout first and starts its own server. The pictures go
 * to `tests/e2e/look/` and are never committed; they show only the synthetic records of the local
 * test database (AGENTS.md, rule 2).
 *
 * Without a Mapbox token (as in CI and the documented local setup) the home page shows its
 * "not set up" notice in place of the map; a map screen is compared only on a build that has the
 * token, and the picture's name says which (`-no-map`).
 */
const SCREENS: {
  name: string;
  path: string;
  ready: (page: import('@playwright/test').Page) => Promise<void>;
}[] = [
  {
    name: 'home',
    path: '/',
    ready: async (page) => {
      await expect(
        page
          .getByRole('heading', { name: 'Alberta oil and gas', level: 1 })
          .or(page.getByText('The map is not set up yet'))
          .first(),
      ).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: 'team',
    path: '/team',
    ready: async (page) => {
      await expect(page.getByRole('table', { name: 'Team members' })).toBeVisible({
        timeout: 15_000,
      });
    },
  },
];

for (const screen of SCREENS) {
  test(`draws ${screen.name}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(screen.path);
    await screen.ready(page);
    await page.evaluate(() => document.fonts.ready);
    const noMap = (await page.getByText('The map is not set up yet').count()) > 0;
    const viewport = testInfo.project.name.replace(/^look-/, '');
    await page.screenshot({
      path: `look/${screen.name}-${viewport}${noMap && screen.path === '/' ? '-no-map' : ''}.png`,
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
    });
  });
}
