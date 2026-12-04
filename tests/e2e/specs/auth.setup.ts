import { expect, test as setup } from '@playwright/test';
import { generate } from 'otplib';

import { AUTH_STATE, E2E_ORG_NAME, E2E_USER, recreateE2eUser } from './supabase';

setup('signs in with password and sets up the authenticator', async ({ page, request }) => {
  await recreateE2eUser(request);

  await page.goto('/');
  await page.getByLabel('Email').fill(E2E_USER.email);
  await page.getByLabel('Password').fill(E2E_USER.password);
  const signIn = page.waitForResponse((res) => res.url().includes('/auth/v1/token'));
  await page.getByRole('button', { name: 'Sign in' }).click();

  // The page shows one generic error by design, so report Supabase's own answer.
  const signInResponse = await signIn;
  if (!signInResponse.ok()) {
    throw new Error(
      `Password sign-in returned ${String(signInResponse.status())}: ${await signInResponse.text()}`,
    );
  }
  await expect(page.getByRole('heading', { name: 'Set up your authenticator app' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  // A computer scans with a phone, so it gets no setup link (phones: MfaEnroll.test.tsx).
  await expect(page.getByRole('link', { name: /authenticator|Apple Passwords/ })).toHaveCount(0);
  const secret = (await page.getByTestId('totp-secret').textContent())?.trim() ?? '';
  expect(secret).not.toBe('');

  await page.getByLabel(/6-digit code/).fill(await generate({ secret }));
  await page.getByRole('button', { name: 'Confirm and continue' }).click();

  // After two-factor setup the home page (F-426). Its "Start from" list is drawn only for a
  // confirmed member: the API's /me answered after reading Postgres as app_api, so the Supabase
  // session at aal2 reached the Worker and the database. Isolation is tested in supabase/tests
  // and the API database tests.
  const enrol = page.getByRole('heading', { name: 'Set up your authenticator app' });
  await expect(enrol).toHaveCount(0, { timeout: 15_000 });
  const home = page.getByRole('heading', { name: 'Start from', level: 2 });
  await expect(home).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('link', { name: 'Open the map' })).toHaveAttribute('href', '/map');
  // The signed-in home page, as this suite draws it, never shows the person's email, and shows
  // the organization only beside the person in the top bar (the owner's choice, F-444, the
  // frame's design record, question 5). The map and its own menu are not drawn here (no Mapbox
  // token: T-03, see routing.spec.ts), so this does not cover them: carried as F-314-R2-01 in
  // docs/reviews/CARRIED.md.
  // The person's menu button in the top bar, found by markup: while a menu or dialog is open,
  // the rest of the page is hidden from the accessibility tree.
  const person = page.locator('header button[aria-haspopup="menu"]');
  await expect(page.getByText(E2E_USER.email)).toHaveCount(0);
  await expect(person.getByText(E2E_ORG_NAME)).toHaveCount(1);
  await expect(page.getByText(E2E_ORG_NAME)).toHaveCount(1);

  // The frame around every other page (the menu on the left, the top bar, the profile menu) is
  // checked on the Team page. The profile menu shows the first name and last initial.
  await page.goto('/team');
  const roster = page.getByRole('table', { name: 'Team members' });
  await expect(roster.getByText(E2E_USER.email)).toHaveCount(1, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Account' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByText('Synthetic T.')).toBeVisible();
  await expect(menu).toContainText('Signed in as Synthetic T.');
  // The Team page itself names the organization and lists members with their email, by design.
  // Outside its own content (#main), the email is nowhere, and the organization only beside the
  // person in the top bar and in the open profile menu (F-444, question 5): once in each, and in
  // nothing else of the frame (F-444-3-D1-02), with the menu, search or the list of keys open.
  // The email is on the page once only, in the roster.
  const outsideThePage = page.locator(':not(#main, #main *)');
  const orgOutside = page.getByText(E2E_ORG_NAME).and(outsideThePage);
  await expect(page.getByText(E2E_USER.email).and(outsideThePage)).toHaveCount(0);
  await expect(menu.getByText(E2E_ORG_NAME)).toHaveCount(1);
  await expect(person.getByText(E2E_ORG_NAME)).toHaveCount(1);
  await expect(orgOutside).toHaveCount(2);
  await expect(page.getByText(E2E_USER.email)).toHaveCount(1);
  await expect(page.locator('#main').getByText(E2E_ORG_NAME).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  for (const [open, name] of [
    ['/', 'Search'],
    ['Shift+?', 'Keys'],
  ] as const) {
    await page.keyboard.press(open);
    await expect(page.getByRole('dialog', { name })).toBeVisible();
    await expect(page.getByText(E2E_USER.email).and(outsideThePage)).toHaveCount(0);
    await expect(person.getByText(E2E_ORG_NAME)).toHaveCount(1);
    await expect(orgOutside).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }

  await page.context().storageState({ path: AUTH_STATE });
});
