import { expect, test } from '@playwright/test';

test('opens the home page in the frame, and the map at /map under the same top bar (F-426, F-444, F-440)', async ({
  page,
}) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Start from' })).toBeVisible();
  await page.getByRole('link', { name: 'Open the map' }).click();
  await expect(page).toHaveURL(/\/map$/);
  await expect(page.getByRole('main')).toBeVisible();
  // The frame stays around the map (F-444), its left menu folded into the top bar (F-440, the
  // map's anchor): the pages open from the name at the bar's left.
  const banner = page.getByRole('banner');
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('toolbar', { name: 'Map tools' })).toBeVisible();
  await banner.getByRole('button', { name: /^Petroleum/ }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Map' })).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByText('Saved areas')).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
});

test('keeps the menu on the left under a top bar with search, the status and the person (F-444)', async ({
  page,
}) => {
  await page.goto('/team');

  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link')).toHaveCount(3);
  for (const name of ['Home', 'Map', 'Team'])
    await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  // The left menu, 220 px, at the left edge under the 44 px bar.
  const navBox = await nav.boundingBox();
  expect(navBox?.x).toBe(0);
  expect(navBox?.width).toBe(220);
  expect(navBox?.y).toBe(44);
  await expect(page.getByRole('heading', { name: 'Saved areas' })).toBeVisible();
  // The page in a panel beside it.
  const mainBox = await page.getByRole('main').boundingBox();
  expect(mainBox?.x).toBe(220);

  const banner = page.getByRole('banner');
  await expect(banner.getByRole('button', { name: 'Search' })).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Keys' })).toBeVisible();

  // The connection dot speaks to screen readers only while all is well.
  const status = banner.getByRole('status');
  await expect(status).toHaveText('Connected to the server');
  await expect(status.getByText('Server unreachable')).toHaveCount(0);
  await expect(page.getByText(/Signed in/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();
});

test('opens search with "/" and Ctrl+K, goes to a page, and lists the keys with "?" (F-444)', async ({
  page,
}) => {
  await page.goto('/team');
  await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();

  await page.keyboard.press('/');
  const box = page.getByRole('combobox', { name: 'Search' });
  await expect(box).toBeFocused();
  await box.fill('home');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await expect(box).toHaveCount(0);

  await page.keyboard.press('Control+k');
  await expect(page.getByRole('combobox', { name: 'Search' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.keyboard.press('Shift+?');
  await expect(page.getByRole('dialog', { name: 'Keys' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.keyboard.press('g');
  await page.keyboard.press('m');
  await expect(page).toHaveURL(/\/map$/);
});

test('switches to the night theme with one switch and keeps it after a reload', async ({
  page,
}) => {
  await page.goto('/team');
  const html = page.locator('html');
  await expect(html).not.toHaveClass(/\bdark\b/);
  const lightBackground = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor,
  );

  await page.getByRole('button', { name: 'Account' }).click();
  const toggle = page.getByRole('menuitemcheckbox', { name: 'Dark mode' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  const darkBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(darkBackground).not.toBe(lightBackground);

  await page.reload();
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Dark mode' }).click();
  await expect(html).not.toHaveClass(/\bdark\b/);
});

test('uses the IBM Plex Sans typeface served with the app', async ({ page }) => {
  await page.goto('/team');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check('16px "IBM Plex Sans Variable"');
  });
  expect(loaded).toBe(true);
});
