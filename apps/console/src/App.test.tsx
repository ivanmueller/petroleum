import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchMe } from './api/me';
import { App } from './App';
import { AccessControl } from './auth/access';
import { ME, fakeAuth, session } from './test/fakeAuth';

let requests: string[];

beforeEach(() => {
  requests = [];
  localStorage.clear();
  sessionStorage.clear();
  // These are the map page's; the home page, which the console opens on, is Home.test.tsx's.
  window.location.hash = '#map';
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      requests.push(url);
      return Promise.resolve(
        url === '/api/v1/me'
          ? new Response(JSON.stringify(ME('a')), { status: 200 })
          : new Response('{}', { status: 404 }),
      );
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function start(initial: Parameters<typeof fakeAuth>[0]) {
  const fake = fakeAuth(initial);
  const control = new AccessControl(fake.auth, (token) => fetchMe(token));
  render(<App control={control} mapboxToken={null} />);
  // Supabase tells every new listener of the session it holds.
  act(() => {
    fake.emit('INITIAL_SESSION');
  });
  return { fake, control };
}

describe('before the workspace', () => {
  it('signed out: a way to the real app’s sign-in, and nothing else', async () => {
    start({ session: null });
    expect(await screen.findByRole('heading', { name: 'Sign in first' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to sign-in' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('Made-up records')).toBeNull();
    expect(requests).toEqual([]);
  });

  it('without the second factor: asked to finish signing in', async () => {
    start({ session: session('a'), level: 'aal1' });
    expect(await screen.findByRole('heading', { name: 'Finish signing in' })).toBeVisible();
    expect(requests).toEqual([]);
  });

  it('the server unreachable: nothing shown, and Try again asks again', async () => {
    const fetcher = vi.mocked(fetch);
    fetcher.mockImplementationOnce((input) => {
      requests.push(input instanceof Request ? input.url : input.toString());
      return Promise.reject(new TypeError('offline'));
    });
    start({ session: session('a') });
    expect(
      await screen.findByRole('heading', { name: 'The server could not be reached' }),
    ).toBeVisible();
    expect(screen.queryByText('Made-up records')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Made-up records')).toBeVisible();
  });
});

describe('the workspace', () => {
  it('is shown to a member, asking the Worker for nothing but who is signed in', async () => {
    start({ session: session('a') });
    expect(await screen.findByText('Made-up records')).toBeVisible();
    expect(requests).toEqual(['/api/v1/me']);
  });

  it('writes nothing to the browser’s storage', async () => {
    start({ session: session('a') });
    await screen.findByText('Made-up records');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('has the side menu behind the menu button, Map in force, the other pages not built yet (F-490)', async () => {
    start({ session: session('a') });
    const button = await screen.findByRole('button', { name: 'Open the menu' });
    expect(screen.getAllByRole('img', { name: 'Petroleum' })).toHaveLength(1);
    expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    // The logo alone heads the menu, with no name beside it.
    expect(within(menu).getByRole('img', { name: 'Petroleum' })).toBeVisible();
    expect(within(menu).queryByText('Petroleum')).toBeNull();
    expect(within(menu).getByRole('button', { name: 'Close the menu' })).toHaveFocus();
    const pages = within(menu).getByRole('navigation', { name: 'Pages' });
    expect(within(pages).getByRole('link', { name: 'Map' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await userEvent.click(within(pages).getByRole('button', { name: 'Wells' }));
    expect(screen.getByRole('status')).toHaveTextContent('The Wells page is not built yet.');
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    expect(button).toHaveFocus();
  });

  it('Map, the page in force, closes the side menu and keeps the workspaces (F-490-R1-01)', async () => {
    start({ session: session('a') });
    const button = await screen.findByRole('button', { name: 'Open the menu' });
    await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
    const tabs = screen.getAllByRole('tab').length;
    await userEvent.click(button);
    const map = within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', {
      name: 'Map',
    });
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      map.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(tabs);
    expect(button).toHaveFocus();
  });

  it('closes the side menu on Escape, the close button or a click outside, the focus back on its button', async () => {
    start({ session: session('a') });
    const button = await screen.findByRole('button', { name: 'Open the menu' });

    await userEvent.click(button);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    expect(button).toHaveFocus();

    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Close the menu' }));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    expect(button).toHaveFocus();

    await userEvent.click(button);
    const scrim = document.querySelector('.scrim');
    if (!scrim) throw new Error('no scrim');
    await userEvent.click(scrim);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    expect(button).toHaveFocus();
  });

  it('keeps the focus in the open side menu, which holds no account button (F-491)', async () => {
    start({ session: session('a') });
    await userEvent.click(await screen.findByRole('button', { name: 'Open the menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    const close = within(menu).getByRole('button', { name: 'Close the menu' });
    expect(close).toHaveFocus();
    // The account is in the top bar, at every width (F-491).
    expect(within(menu).queryByRole('button', { name: 'Your account' })).toBeNull();
    await userEvent.tab({ shift: true });
    expect(menu).toContainElement(document.activeElement as HTMLElement);
    await userEvent.tab();
    expect(close).toHaveFocus();
    // The page behind cannot be reached while the menu is open.
    expect(document.querySelector('.column')).toHaveAttribute('inert');
  });

  it('has the account button in the top bar, beside All workspaces; Escape closes its menu (F-491)', async () => {
    start({ session: session('a') });
    await screen.findByText('Made-up records');
    const account = screen.getByRole('button', { name: 'Your account' });
    expect(account.closest('header')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Your account' })).toHaveLength(1);
    await userEvent.click(account);
    screen.getByRole('button', { name: 'Sign out' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    expect(account).toHaveFocus();
  });

  it('says the map cannot be shown without a token, and keeps the rest', async () => {
    start({ session: session('a') });
    expect(await screen.findByText('The map cannot be shown: no map token.')).toBeVisible();
    expect(screen.getByRole('toolbar', { name: 'Map tools' })).toBeVisible();
  });

  it('the layers column and the legend: the wells wait for the map, and the Wells eye hides them (F-456-5, F-491)', async () => {
    start({ session: session('a') });
    const column = await screen.findByRole('complementary', { name: 'Layers' });
    // The legend starts closed, behind its button (F-491).
    const legendButton = screen.getByRole('button', { name: 'Legend' });
    expect(legendButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Legend' })).toBeNull();
    await userEvent.click(legendButton);
    const legend = screen.getByRole('region', { name: 'Legend' });
    // No layer at start (F-468), and none in the column until added (F-481-1).
    expect(
      within(legend).getByText('No layer is on. Show one in the layers column, or add one.'),
    ).toBeVisible();
    expect(
      within(column).getByText('No layers yet. Add one, or a group, with the plus above.'),
    ).toBeVisible();
    expect(within(column).queryByRole('button', { name: 'Show Wells' })).toBeNull();
    // Added, the Wells layer is on, with its row.
    await userEvent.click(within(column).getByRole('button', { name: 'Add a layer or a group' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Add a layer' }));
    const panel = screen.getByRole('region', { name: 'Add a layer' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Add Wells to your layers' }));
    const wells = within(column).getByRole('button', { name: 'Show Wells' });
    expect(wells).toHaveAttribute('aria-pressed', 'true');
    // The row holds its name alone; the legend says what the layer waits for (F-503).
    expect(within(column).queryByText('Waiting for the map')).toBeNull();
    expect(within(legend).getByText('The wells are drawn once the map has loaded.')).toBeVisible();
    await userEvent.click(wells);
    expect(
      within(legend).getByText('No layer is on. Show one in the layers column, or add one.'),
    ).toBeVisible();
    // Its close button closes it.
    await userEvent.click(within(legend).getByRole('button', { name: 'Close the legend' }));
    expect(screen.queryByRole('region', { name: 'Legend' })).toBeNull();
    expect(requests).toEqual(['/api/v1/me']);
  });

  it('opens Map settings, Light chosen first and the Township grid on (F-468)', async () => {
    start({ session: session('a') });
    await userEvent.click(await screen.findByRole('button', { name: 'Map settings' }));
    const settings = screen.getByRole('group', { name: 'Map settings' });
    expect(within(settings).getByRole('button', { name: 'Light' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // No map without a token: the grid waits for it.
    expect(within(settings).getByRole('switch', { name: 'Township grid' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(settings).getByText('Waiting for the map')).toBeVisible();
    await userEvent.click(within(settings).getByRole('button', { name: 'Satellite' }));
    expect(screen.queryByRole('group', { name: 'Map settings' })).toBeNull();
  });

  it('Sign out empties the screen first, then ends the shared session', async () => {
    const { fake } = start({ session: session('a') });
    await screen.findByText('Made-up records');
    // The account button in the top bar (F-491).
    await userEvent.click(screen.getByRole('button', { name: 'Your account' }));
    expect(screen.getByText('Made Up')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('heading', { name: 'Sign in first' })).toBeVisible();
    expect(screen.queryByText('Made-up records')).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Layers' })).toBeNull();
    expect(fake.raw.signOut).toHaveBeenCalledOnce();
  });

  it('a sign-out the server could not finish says so, keeps the workspace hidden, and can be tried again (F-456-4-R1-01)', async () => {
    const { fake } = start({ session: session('a') });
    await screen.findByText('Made-up records');
    fake.raw.signOut.mockResolvedValueOnce({ error: new Error('unreachable') } as never);
    const [side] = screen.getAllByRole('button', { name: 'Your account' });
    if (!side) throw new Error('no account button');
    await userEvent.click(side);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign-out did not finish' })).toBeVisible();
    expect(screen.queryByText('Made-up records')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Sign in first' })).toBeVisible();
    expect(fake.raw.signOut).toHaveBeenCalledTimes(2);
  });

  it('Show where I am asks nothing while there is no map (F-456-13)', async () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    start({ session: session('a') });
    expect(await screen.findByRole('button', { name: 'Show where I am' })).toBeDisabled();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('a sign-out in another tab empties the screen', async () => {
    const { fake } = start({ session: session('a') });
    await screen.findByText('Made-up records');
    act(() => {
      fake.emit('SIGNED_OUT', null);
    });
    expect(screen.getByRole('heading', { name: 'Sign in first' })).toBeVisible();
    expect(screen.queryByText('Made-up records')).toBeNull();
  });
});
