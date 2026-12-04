import { execFileSync } from 'node:child_process';

import { expect, test } from '@playwright/test';

/**
 * Look and compare (F-421): each screen drawn as the person sees it, saved as a picture to be
 * looked at beside the design references (`.claude/skills/frontend/SKILL.md`, "Look and
 * compare"), in the light and the night theme (F-443), each picture named for its theme. It
 * asserts nothing about pixels: it fails only when a screen does not load. Run with
 * `pnpm look`, which builds the current checkout first and starts its own server. The pictures go
 * to `tests/e2e/look/<commit>/` and are never committed; they show only the synthetic records of the local
 * test database (AGENTS.md, rule 2).
 *
 * Without a Mapbox token (as in CI and the documented local setup) the map shows its "not set
 * up" notice in place of the map; a map screen is compared only on a build that has the
 * token, and the picture's name says which (`-no-map`).
 */
/**
 * Each run's pictures in a folder of the commit drawn (F-443-1-D1-02), so that a change of colour
 * values keeps its pictures before (on main) and after (on its branch) side by side; "-changed" when
 * the working tree differs from that commit.
 */
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const RUN = `${git('rev-parse', '--short=7', 'HEAD')}${git('status', '--porcelain', '--untracked-files=no') ? '-changed' : ''}`;
const DIR = `look/${RUN}`;

/** `pnpm look:map` (F-443): a picture of the map's "not set up" notice fails the run. */
const MAP_REQUIRED = process.env.npm_lifecycle_event === 'look:map';

const SCREENS: {
  name: string;
  path: string;
  /** Shown in the light theme whatever the choice (`useLightOnly`, lib/theme.ts). */
  lightOnly?: true;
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
    // The oil and gas map is light only for now (the owner, 2026-11-20).
    lightOnly: true,
    ready: async (page) => {
      const noMap = page.getByText('The map is not set up yet');
      // The Layers panel: open on a desktop, hidden behind its button on a phone (F-427).
      const mapMenu = page
        .getByRole('complementary', { name: 'Layers' })
        .or(page.getByRole('button', { name: 'Show layers' }));
      await expect(noMap.or(mapMenu).first()).toBeVisible({ timeout: 15_000 });
      if ((await noMap.count()) > 0) {
        // A change of colour values is looked at on the drawn map, never its notice (F-443).
        expect(MAP_REQUIRED, 'pnpm look:map needs a build with a Mapbox token').toBe(false);
        return;
      }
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

/**
 * What Mapbox answered while a map was drawn (F-443-D1-02): a canvas and a quiet network are not
 * enough, since a style that failed leaves both. A drawn map has its style and some tiles, and
 * no request to Mapbox that failed.
 */
function watchMapbox(page: import('@playwright/test').Page) {
  const seen = { style: 0, tiles: 0, pending: 0, failed: [] as string[] };
  const mapbox = (request: import('@playwright/test').Request) =>
    new URL(request.url()).hostname === 'api.mapbox.com';
  page.on('request', (request) => {
    if (mapbox(request)) seen.pending += 1;
  });
  // Counted once the whole body has arrived, not at its headers (F-443-1-R1-02).
  page.on('requestfinished', (request) => {
    if (!mapbox(request)) return;
    seen.pending -= 1;
    void request.response().then((response) => {
      const path = new URL(request.url()).pathname;
      if (!response?.ok()) seen.failed.push(`${String(response?.status())} ${path}`);
      else if (path.startsWith('/styles/')) seen.style += 1;
      else if (/\.(?:mvt|pbf|png|jpg|webp)$/.test(path)) seen.tiles += 1;
    });
  });
  page.on('requestfailed', (request) => {
    if (!mapbox(request)) return;
    seen.pending -= 1;
    seen.failed.push(`failed ${new URL(request.url()).pathname}`);
  });
  return seen;
}

/**
 * A drawn map (F-443-1-R1-02): its canvas; Mapbox's style and some tiles arrived whole, nothing
 * failed and nothing still on its way for half a second; then two frames, so that what arrived
 * is painted.
 */
async function mapDrawn(
  page: import('@playwright/test').Page,
  mapbox: ReturnType<typeof watchMapbox>,
): Promise<void> {
  await expect(page.locator('canvas.mapboxgl-canvas')).toBeVisible({ timeout: 15_000 });
  let quietSince = 0;
  await expect
    .poll(
      () => {
        const ready = mapbox.style > 0 && mapbox.tiles > 0 && mapbox.pending === 0;
        if (!ready) quietSince = 0;
        else quietSince ||= Date.now();
        return mapbox.failed.length > 0 || (ready && Date.now() - quietSince >= 500);
      },
      { message: "the base map's style and tiles", timeout: 30_000, intervals: [100] },
    )
    .toBe(true);
  expect(mapbox.failed, 'requests to Mapbox that failed').toEqual([]);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

/**
 * Both themes (F-443). The theme is chosen as the profile menu's Dark mode switch saves it, in
 * this browser's storage before the page's own scripts run, so the page paints in it from the
 * first frame; the device's setting is set to match, for anything that reads that.
 */
const THEMES = ['light', 'dark'] as const;
type ThemeName = (typeof THEMES)[number];

async function useTheme(page: import('@playwright/test').Page, theme: ThemeName): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
  await page.addInitScript((saved) => {
    window.localStorage.setItem('gss.theme', saved);
  }, theme);
}

const picture = (name: string, viewport: string, theme: ThemeName) =>
  `${DIR}/${name}-${viewport}-${theme === 'dark' ? 'night' : 'light'}.png`;

for (const theme of THEMES) {
  for (const screen of SCREENS) {
    test(`draws ${screen.name}, ${theme === 'dark' ? 'night' : 'light'} theme`, async ({
      page,
    }, testInfo) => {
      test.skip(
        theme === 'dark' && screen.lightOnly === true,
        'light only: its night picture would be its light one',
      );
      await useTheme(page, theme);
      const mapbox = watchMapbox(page);
      await page.goto(screen.path);
      await screen.ready(page);
      await expect(page.locator('html')).toHaveClass(
        theme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/,
      );
      await page.evaluate(() => document.fonts.ready);
      const noMap = (await page.getByText('The map is not set up yet').count()) > 0;
      if (screen.path === '/map' && !noMap) await mapDrawn(page, mapbox);
      const viewport = testInfo.project.name.replace(/^look-/, '');
      await page.screenshot({
        path: picture(
          `${screen.name}${noMap && screen.path === '/map' ? '-no-map' : ''}`,
          viewport,
          theme,
        ),
        fullPage: true,
        animations: 'disabled',
        caret: 'hide',
      });
    });
  }

  // F-443: a status, a selection and the keyboard focus ring, in one picture of each theme. The
  // team page shows a member's status in a tag, the menu marks the page that is open, and the
  // focus ring is brought by the keyboard, as a person who uses one sees it.
  test(`draws a status, a selection and keyboard focus, ${theme === 'dark' ? 'night' : 'light'} theme`, async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'look-desktop',
      "the left menu, and its selection, are a wide screen's",
    );
    await useTheme(page, theme);
    await page.goto('/team');
    const table = page.getByRole('table', { name: 'Team members' });
    await expect(table).toBeVisible({ timeout: 15_000 });
    await expect(table.getByText('Active').first()).toBeVisible();
    await expect(page.locator('[aria-current="page"]:visible').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // Tab from the start of the page to the first control in the page's own content.
    let inMain = false;
    for (let step = 0; step < 40 && !inMain; step += 1) {
      await page.keyboard.press('Tab');
      inMain = await page.evaluate(
        () =>
          (document.activeElement?.closest('main') ?? null) !== null &&
          document.activeElement !== document.body,
      );
    }
    expect(inMain, 'the keyboard reaches a control in the page').toBe(true);
    await expect(page.locator(':focus-visible')).toHaveCount(1);
    const viewport = testInfo.project.name.replace(/^look-/, '');
    await page.screenshot({
      path: picture('states', viewport, theme),
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
    });
  });
}

// F-444: what the frame opens, in each theme: the person's menu with its switches (F-444-D1-01:
// the switch's knob has no shadow), the search box, and the list of keys.
for (const theme of THEMES) {
  test(`draws the frame's menu, search and keys, ${theme === 'dark' ? 'night' : 'light'} theme`, async ({
    page,
  }, testInfo) => {
    const viewport = testInfo.project.name.replace(/^look-/, '');
    await useTheme(page, theme);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Start from' })).toBeVisible({
      timeout: 15_000,
    });
    await page.evaluate(() => document.fonts.ready);

    await page.getByRole('button', { name: /^Account/ }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    // One switch on and one off in each picture: Demo data on, Dark mode as the theme has it.
    await menu.getByRole('menuitemcheckbox', { name: 'Demo data' }).click();
    await expect(menu.getByRole('menuitemcheckbox', { name: 'Demo data' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.screenshot({
      path: picture('frame-menu', viewport, theme),
      animations: 'disabled',
      caret: 'hide',
    });
    await menu.getByRole('menuitemcheckbox', { name: 'Demo data' }).click();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    await page.getByRole('banner').getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('combobox', { name: 'Search' })).toBeFocused();
    await page.screenshot({
      path: picture('frame-search', viewport, theme),
      animations: 'disabled',
      caret: 'hide',
    });
    await page.keyboard.press('Escape');

    if (viewport === 'desktop') {
      await page.keyboard.press('Shift+?');
      await expect(page.getByRole('dialog', { name: 'Keys' })).toBeVisible();
      await page.screenshot({
        path: picture('frame-keys', viewport, theme),
        animations: 'disabled',
        caret: 'hide',
      });
    }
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
  const mapbox = watchMapbox(page);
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
  await mapDrawn(page, mapbox);
  await page.screenshot({ path: `${DIR}/map-768.png`, animations: 'disabled', caret: 'hide' });
});

// F-427-R1-01, R1-02: on the narrowest phone the map's tools wrap rather than run off the
// screen, and the Ask panel leaves the base map's logo and credit uncovered.
test('fits the map tools at 320 px and keeps the map credit clear of Ask (F-427)', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'look-desktop', 'one width is enough');
  await page.setViewportSize({ width: 320, height: 640 });
  const mapbox = watchMapbox(page);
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
  await mapDrawn(page, mapbox);
  await page.screenshot({ path: `${DIR}/map-320-ask.png`, animations: 'disabled', caret: 'hide' });
  await page.locator('.mapboxgl-ctrl-attrib-button').click({ trial: true, timeout: 5_000 });
});
