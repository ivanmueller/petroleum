import { expect, test } from '@playwright/test';

test('moves between pages with the tabs along the bottom, under a header with search (F-444)', async ({
  page,
}) => {
  // The home page: Team's table is wider than a phone today, which widens the whole page.
  await page.goto('/');
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('status')).toHaveText('Connected to the server');
  await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Search' })).toBeVisible();

  const tabs = page.getByRole('navigation', { name: 'Main' });
  await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  // Along the bottom of the screen.
  const viewport = page.viewportSize();
  const box = await tabs.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(viewport?.height ?? 0, 0);

  await tabs.getByRole('link', { name: 'Map' }).click();
  await expect(page).toHaveURL(/\/map$/);
  await expect(tabs.getByRole('link', { name: 'Map' })).toHaveAttribute('aria-current', 'page');

  await banner.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('combobox', { name: 'Search' })).toBeVisible();
});
