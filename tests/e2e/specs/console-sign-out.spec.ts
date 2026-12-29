import { expect, test } from '@playwright/test';

// Sign out from the console at a phone's width, where the top bar carries the account button
// (F-456-4-D1-03; at every width since F-491) and the side menu is closed behind its button (F-490); the map page, as the console opens on Home (F-539). One sign-in serves the console and the real app,
// so this ends the session the setup saved: its project runs after all the others
// (playwright.config.ts, F-456-4-D1-02).

test('signing out of the console signs out of the real app too', async ({ page }) => {
  await page.goto('/console/#map');
  await expect(page.getByText('Made-up records')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeHidden();
  await page.getByRole('banner').getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in first' })).toBeVisible();
  await expect(page.getByText('Made-up records')).toHaveCount(0);

  await page.goto('/');
  await expect(page.getByLabel('Email')).toBeVisible({ timeout: 15_000 });
});
