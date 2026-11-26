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

  // After two-factor setup the home page is the full-page map, with no menu around it. It is drawn
  // only for a confirmed member: the API's /me answered after reading Postgres as app_api, so the
  // Supabase session at aal2 reached the Worker and the database. Without a Mapbox token (this
  // suite has none) the page says so in place of the map. Isolation is tested in supabase/tests
  // and the API database tests.
  const enrol = page.getByRole('heading', { name: 'Set up your authenticator app' });
  await expect(enrol).toHaveCount(0, { timeout: 15_000 });
  const home = page
    .getByRole('heading', { name: 'Alberta oil and gas', level: 1 })
    .or(page.getByText('The map is not set up yet'));
  await expect(home.first()).toBeVisible({ timeout: 15_000 });
  // The signed-in home page, as this suite draws it, shows neither the person's email nor the
  // organization. The map and its own menu are not drawn here (no Mapbox token: T-03, see
  // routing.spec.ts), so this does not cover them: carried as F-314-R2-01 in
  // docs/reviews/CARRIED.md.
  await expect(page.getByText(E2E_USER.email)).toHaveCount(0);
  await expect(page.getByText(E2E_ORG_NAME)).toHaveCount(0);

  // The frame around every other page (the menu on the left, the top bar, the profile menu) is
  // checked on the Team page. The profile menu shows the first name and last initial.
  await page.goto('/team');
  const roster = page.getByRole('table', { name: 'Team members' });
  await expect(roster.getByText(E2E_USER.email)).toHaveCount(1, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Account' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByText('Synthetic T.')).toBeVisible();
  await expect(menu).toContainText('Signed in as Synthetic T.');
  // The Team page itself names the organization and lists members with their email, by design;
  // nothing outside its own content (#main) does, the open profile menu included. The email is
  // on the page once only, in the roster.
  const outsideThePage = page.locator(':not(#main, #main *)');
  await expect(page.getByText(E2E_USER.email).and(outsideThePage)).toHaveCount(0);
  await expect(page.getByText(E2E_ORG_NAME).and(outsideThePage)).toHaveCount(0);
  await expect(page.getByText(E2E_USER.email)).toHaveCount(1);
  await expect(page.locator('#main').getByText(E2E_ORG_NAME).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await page.context().storageState({ path: AUTH_STATE });
});
