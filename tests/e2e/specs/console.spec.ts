import { expect, test } from '@playwright/test';

// The console (F-456-4), served by the same Worker under /console/, behind the real app's sign-in.
// These run signed in with the session the setup saved; signing out is console-sign-out.spec.ts,
// which runs after every other project, since a sign-out ends that session everywhere.

test('a signed-in member sees the console on made-up records', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) asked.push(url.pathname);
  });
  await page.goto('/console/');
  // The home page first (F-539), its menu beside it.
  await expect(page.getByRole('heading', { name: 'Coming Crown land sales' })).toBeVisible({
    timeout: 15_000,
  });
  // In the menu; the page's foot holds it too, shown when the menu is folded or on a phone.
  await expect(
    page.getByRole('complementary', { name: 'Menu' }).getByText('Made-up records'),
  ).toBeVisible();
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Map' }).click();
  await expect(page.getByRole('banner')).toBeVisible();
  // The side menu is behind the menu button (F-490).
  await expect(page.getByRole('navigation', { name: 'Pages' })).toHaveCount(0);
  // This suite has no Mapbox token.
  await expect(page.getByText('The map cannot be shown: no map token.')).toBeVisible();
  // The layers column at the left, the legend closed behind its button (F-491).
  await expect(page.getByRole('complementary', { name: 'Layers' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Legend' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  // The account button is in the top bar, beside All workspaces (F-491).
  await page.getByRole('banner').getByRole('button', { name: 'Your account' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  // The console asks the Worker who is signed in, and nothing else.
  expect(asked).toEqual(['/api/v1/me']);
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the console shows nothing but the way to sign in', async ({ page }) => {
    await page.goto('/console/');
    await expect(page.getByRole('heading', { name: 'Sign in first' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to sign-in' })).toHaveAttribute('href', '/');
    await expect(page.getByText('Made-up records')).toHaveCount(0);
  });
});
