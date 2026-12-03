import { expect, test } from '@playwright/test';

/**
 * Look and compare (F-421): each screen drawn as the person sees it, saved as a picture to be
 * looked at beside the design references (`.claude/skills/frontend/SKILL.md`, "Look and
 * compare"). It asserts nothing about pixels: it fails only when a screen does not load. Run with
 * `pnpm look`, which builds the current checkout first and starts its own server. The pictures go
 * to `tests/e2e/look/` and are never committed; they show only the synthetic records of the local
 * test database (AGENTS.md, rule 2).
 *
 * Without a Mapbox token (as in CI and the documented local setup) the map shows its "not set
 * up" notice in place of the map; a map screen is compared only on a build that has the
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
      await expect(page.getByRole('heading', { name: 'Start from' })).toBeVisible({
        timeout: 15_000,
      });
    },
  },
  {
    name: 'map',
    path: '/map',
    ready: async (page) => {
      const noMap = page.getByText('The map is not set up yet');
      // The Layers panel: open on a desktop, hidden behind its button on a phone (F-427).
      const mapMenu = page
        .getByRole('complementary', { name: 'Layers' })
        .or(page.getByRole('button', { name: 'Show layers' }));
      await expect(noMap.or(mapMenu).first()).toBeVisible({ timeout: 15_000 });
      if ((await noMap.count()) > 0) return;
      // With a token: the map's canvas, then no request for half a second, so the style and the
      // first tiles have arrived before the picture is taken (F-421-R1-02).
      await expect(page.locator('canvas.mapboxgl-canvas')).toBeVisible({ timeout: 15_000 });
      await page.waitForLoadState('networkidle', { timeout: 30_000 });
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
      path: `look/${screen.name}-${viewport}${noMap && screen.path === '/map' ? '-no-map' : ''}.png`,
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
    });
  });
}

// F-427-D2-02: at 768 px, the narrowest width with the Layers panel beside the map, the map's
// tools sit clear of the panel, and both they and About the data can be reached. Only with a
// Mapbox token, as the map's other pictures.
test('keeps the map tools and About the data in reach at 768 px (F-427)', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'look-desktop', 'one width is enough');
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto('/map');
  const noMap = page.getByText('The map is not set up yet');
  const layers = page.getByRole('complementary', { name: 'Layers' });
  await expect(noMap.or(layers).first()).toBeVisible({ timeout: 15_000 });
  test.skip((await noMap.count()) > 0, 'needs a Mapbox token');
  const tools = page.getByRole('toolbar', { name: 'Map tools' });
  await expect(tools).toBeVisible();
  const panel = await layers.boundingBox();
  const bar = await tools.boundingBox();
  if (!panel || !bar) throw new Error('not drawn');
  expect(bar.x).toBeGreaterThanOrEqual(panel.x + panel.width);
  expect(bar.x + bar.width).toBeLessThanOrEqual(768);
  await layers.getByRole('button', { name: /About the data/ }).click({ trial: true });
  for (const name of ['Map', 'Satellite', 'Ask the map'])
    await tools.getByRole('button', { name, exact: true }).click({ trial: true });
  await tools.getByRole('button', { name: /^More layers/ }).click({ trial: true });
  await page.locator('.mapboxgl-ctrl-attrib-button').click({ trial: true, timeout: 5_000 });
  await page.screenshot({ path: 'look/map-768.png', animations: 'disabled', caret: 'hide' });
});

// F-427-R1-01, R1-02: on the narrowest phone the map's tools wrap rather than run off the
// screen, and the Ask panel leaves the base map's logo and credit uncovered.
test('fits the map tools at 320 px and keeps the map credit clear of Ask (F-427)', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'look-desktop', 'one width is enough');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/map');
  const noMap = page.getByText('The map is not set up yet');
  const show = page.getByRole('button', { name: 'Show layers' });
  await expect(noMap.or(show).first()).toBeVisible({ timeout: 15_000 });
  test.skip((await noMap.count()) > 0, 'needs a Mapbox token');
  const tools = page.getByRole('toolbar', { name: 'Map tools' });
  for (const button of await tools.getByRole('button').all()) {
    const box = await button.boundingBox();
    if (!box) throw new Error('not drawn');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await button.click({ trial: true });
  }
  await tools.getByRole('button', { name: 'Ask the map' }).click();
  const ask = page.getByRole('region', { name: 'Ask the map panel' });
  await expect(ask).toBeVisible();
  const panel = await ask.boundingBox();
  for (const control of ['.mapboxgl-ctrl-logo', '.mapboxgl-ctrl-attrib-button']) {
    const credit = await page.locator(control).boundingBox();
    if (!panel || !credit) throw new Error('not drawn');
    expect(panel.y + panel.height).toBeLessThanOrEqual(credit.y);
  }
  await page.screenshot({ path: 'look/map-320-ask.png', animations: 'disabled', caret: 'hide' });
  await page.locator('.mapboxgl-ctrl-attrib-button').click({ trial: true, timeout: 5_000 });
});
