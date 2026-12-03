import { expect, test } from '@playwright/test';

test('opens the home page with the menu, and the map at /map beside it (F-426, F-427)', async ({
  page,
}) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Start from' })).toBeVisible();
  await page.getByRole('link', { name: 'Open the map' }).click();
  await expect(page).toHaveURL(/\/map$/);
  await expect(page.getByRole('main')).toBeVisible();
  // In the frame (F-427): the rail stays, the top bar gives way to the map.
  await expect(nav.getByRole('link', { name: 'Map' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('banner')).toBeHidden();
});

test('keeps the menu on the left and only a status dot and profile icon on top', async ({
  page,
}) => {
  await page.goto('/team');

  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
  // A slim rail of icons, each named (F-426), and the map one click away in the top bar.
  await expect(nav.getByRole('link')).toHaveCount(3);
  for (const name of ['Home', 'Map', 'Team'])
    await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  expect((await nav.boundingBox())?.width).toBeLessThan(80);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Open the map' })).toBeVisible();
  const navBox = await nav.boundingBox();
  expect(navBox?.x).toBeLessThan(40);
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();

  // The connection dot speaks to screen readers only while all is well.
  const status = page.getByRole('banner').getByRole('status');
  await expect(status).toHaveText('Connected to the server');
  await expect(status.getByText('Server unreachable')).toHaveCount(0);
  await expect(page.getByText(/Signed in/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();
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
