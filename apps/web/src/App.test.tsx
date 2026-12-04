import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { setDemoData } from './lib/demo';
import { setLetterKeys } from './lib/letterKeys';
import { setThemePreference } from './lib/theme';

function mockHealth(response: Response | Error) {
  const fetchMock = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** A wide screen (1024 px and more) with the light theme, as a desktop browser reports it. */
function setWide() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query === '(min-width: 1024px)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

function setViewport(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

// The frame is on every page, the map's too: Team here.
beforeEach(() => {
  window.history.replaceState(null, '', '/team');
  mockHealth(Response.json({ status: 'ok', service: 'api' }));
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'matchMedia');
  setDemoData(false);
  setLetterKeys(true);
});

describe('App shell', () => {
  it('opens on the home page, with the menu, asking a visitor to sign in (F-426)', () => {
    window.history.replaceState(null, '', '/');
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Sign in to see the map.')).toBeInTheDocument();
    // Nothing of the home page's own content without a member's session.
    expect(screen.queryByRole('heading', { name: 'Start from' })).not.toBeInTheDocument();
  });
});

/** The connection indicator in the top bar. */
function connection() {
  return within(screen.getByRole('banner')).getByRole('status');
}

describe('API status', () => {
  it('shows a quiet dot while the API answers', async () => {
    const fetchMock = mockHealth(Response.json({ status: 'ok', service: 'api' }));
    render(<App />);

    await waitFor(() => {
      expect(connection()).toHaveTextContent('Connected to the server');
    });
    // Only the dot is visible; the words are for screen readers.
    expect(within(connection()).queryByText('Server unreachable')).not.toBeInTheDocument();
    expect(screen.queryByText('API reachable')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/health', expect.anything());
  });

  it('turns red and says so when the API is unreachable', async () => {
    mockHealth(new TypeError('Failed to fetch'));
    render(<App />);

    await waitFor(() => {
      expect(within(connection()).getByText('Server unreachable')).toBeVisible();
    });
    expect(connection()).toHaveTextContent('the app cannot load or save data');
  });

  it('treats an error response as unreachable', async () => {
    mockHealth(Response.json({ error: 'nope' }, { status: 500 }));
    render(<App />);

    await waitFor(() => {
      expect(within(connection()).getByText('Server unreachable')).toBeInTheDocument();
    });
  });
});

function mockMe(me: Response) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(url === '/api/v1/me' ? me : Response.json({ status: 'ok', service: 'api' })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ALICE = {
  id: 'user-1',
  email: 'alice@example.test',
  firstName: 'Alice',
  lastName: 'synthetic',
  organizations: [{ id: 'org-a', name: 'Synthetic Org A', role: 'trader' }],
};

describe('signed-in user', () => {
  afterEach(() => {
    // Back to following the device, as for a new visitor.
    setThemePreference('system');
    window.localStorage.clear();
    document.documentElement.className = '';
  });

  it('shows only the picture on a phone until it is opened', async () => {
    const fetchMock = mockMe(Response.json(ALICE));
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );

    expect(await screen.findByRole('button', { name: 'Account' })).toBeInTheDocument();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/v1/me', {
        headers: { Authorization: 'Bearer token-1' },
        signal: expect.any(AbortSignal) as AbortSignal,
      });
    });
    expect(screen.queryByText(/Signed in/)).not.toBeInTheDocument();
    expect(screen.queryByText('Alice S.')).not.toBeInTheDocument();
    // Her initials stand in for a picture.
    expect(screen.getByRole('button', { name: 'Account' })).toHaveTextContent('AS');
  });

  it('shows the person and the company beside the picture on a wide screen (F-444)', async () => {
    setWide();
    mockMe(Response.json(ALICE));
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );

    const button = await screen.findByRole('button', {
      name: 'Account, Alice S., Synthetic Org A',
    });
    expect(button).toHaveTextContent('ASAlice S.Synthetic Org A');
    // Nowhere else in the frame or the page.
    expect(screen.getAllByText('Synthetic Org A')).toHaveLength(1);
  });

  it('hides the company while a new session is being checked, and after it fails (F-444-3-D1-01)', async () => {
    setWide();
    let answer: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url !== '/api/v1/me') return Promise.resolve(Response.json({ status: 'ok' }));
      const auth = new Headers(init?.headers).get('Authorization');
      if (auth === 'Bearer token-1') return Promise.resolve(Response.json(ALICE));
      return new Promise<Response>((resolve) => {
        answer = resolve;
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const signOut = vi.fn();
    const { rerender } = render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut }} />,
    );
    expect(await screen.findByText('Synthetic Org A')).toBeInTheDocument();

    // The session's token is refreshed; its check has not answered yet.
    rerender(<App account={{ email: 'session@example.test', accessToken: 'token-2', signOut }} />);
    expect(screen.queryByText('Synthetic Org A')).not.toBeInTheDocument();
    // It fails: still no company.
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    answer(Response.json({ error: { code: 'MFA_REQUIRED' } }, { status: 403 }));
    await waitFor(() => {
      expect(screen.getByText(/could not confirm your session/)).toBeInTheDocument();
    });
    expect(screen.queryByText('Synthetic Org A')).not.toBeInTheDocument();
  });

  it('opens to the name confirmed by the API, never the email, and signs out', async () => {
    mockMe(Response.json(ALICE));
    const signOut = vi.fn();
    const user = userEvent.setup();
    render(<App account={{ email: 'session@example.test', accessToken: 'token-1', signOut }} />);

    await user.click(await screen.findByRole('button', { name: 'Account' }));
    const menu = await screen.findByRole('menu');
    expect(await within(menu).findByText('Alice S.')).toBeInTheDocument();
    // The person and their company (F-444), never the email.
    expect(within(menu).getByText(/^Signed in as/).parentElement).toHaveTextContent(
      /^Signed in as Alice S\.Synthetic Org A$/,
    );
    expect(screen.queryByText(/example\.test/)).not.toBeInTheDocument();
    // On a phone the company is in the menu only, not beside the picture.
    expect(screen.getAllByText('Synthetic Org A')).toHaveLength(1);

    await user.click(within(menu).getByRole('menuitem', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('says "Signed in" when the user has no name set', async () => {
    mockMe(Response.json({ id: 'user-1', email: 'alice@example.test', organizations: [] }));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'alice@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );

    // The page's notice appears once the API has answered /me.
    expect(await screen.findByText(/You don’t have access yet/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(within(screen.getByRole('menu')).getByText('Signed in')).toBeInTheDocument();
    expect(screen.queryByText(/example\.test/)).not.toBeInTheDocument();
  });

  it('warns on the page, not only in the menu, when the API rejects the session', async () => {
    mockMe(Response.json({ error: { code: 'MFA_REQUIRED' } }, { status: 403 }));
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );

    // Visible without opening anything (Codex review): the menu stays on screen.
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The server could not confirm your session.');
    expect(alert).toBeVisible();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    // The profile icon is marked too.
    expect(
      screen.getByRole('button', { name: 'Account: session not confirmed' }),
    ).toBeInTheDocument();
  });

  it('shows no session warning when the API accepts the session', async () => {
    // A page with no notice of its own (Team warns a non-admin that only admins manage it).
    window.history.replaceState(null, '', '/nowhere');
    mockMe(Response.json(ALICE));
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );

    expect(await screen.findByRole('button', { name: 'Account' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('switches between the light and night themes with one switch', async () => {
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );

    await user.click(await screen.findByRole('button', { name: 'Account' }));
    const toggle = screen.getByRole('menuitemcheckbox', { name: 'Dark mode' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    // One switch, not a list of theme choices.
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();

    await user.click(toggle);
    expect(document.documentElement).toHaveClass('dark');
    expect(window.localStorage.getItem('gss.theme')).toBe('dark');
    // The menu stays open, showing the switch on.
    expect(screen.getByRole('menuitemcheckbox', { name: 'Dark mode' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Dark mode' }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(window.localStorage.getItem('gss.theme')).toBe('light');
  });

  it('turns demo data on and off with a switch above Dark mode, showing Demo beside Petroleum', async () => {
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );
    expect(screen.queryByText('Demo')).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Account' }));
    expect(screen.getAllByRole('menuitemcheckbox').map((item) => item.textContent)).toEqual([
      'Demo data',
      'Dark mode',
      'Single-key shortcuts',
    ]);
    const toggle = screen.getByRole('menuitemcheckbox', { name: 'Demo data' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(toggle);
    expect(window.localStorage.getItem('gss.demo')).toBe('on');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Demo data' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.keyboard('{Escape}');

    // Beside the Petroleum name (in the menu and, on small screens, the top bar), outside its link.
    const [tag] = screen.getAllByText('Demo');
    expect(tag).toHaveAttribute('title', expect.stringMatching(/^Demo data is on/));
    expect(tag?.closest('a')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Petroleum' }).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Account' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Demo data' }));
    await user.keyboard('{Escape}');
    expect(window.localStorage.getItem('gss.demo')).toBeNull();
    expect(screen.queryByText('Demo')).not.toBeInTheDocument();
  });

  it('shows the switch on when the device is in dark mode and nothing is chosen yet', async () => {
    setViewport(true);
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );

    await user.click(await screen.findByRole('button', { name: 'Account' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Dark mode' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

describe('navigation', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('marks the current page and opens the map from the tabs along the bottom (F-444)', async () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
    // Home, the map and Team (F-426): the other platform's pages are gone.
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Home', 'Map', 'Team']);

    await userEvent.click(within(nav).getByRole('link', { name: 'Map' }));
    expect(window.location.pathname).toBe('/map');
    expect(screen.getByText('Sign in to see the map.')).toBeInTheDocument();
  });

  it('puts the left menu under the top bar on a wide screen, and the tabs away (F-444)', () => {
    setWide();
    render(<App />);
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
    expect(within(screen.getByRole('banner')).getByText('Team')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Saved areas' })).toBeInTheDocument();
  });

  // F-444: the map sits in the frame's panel, with the menu and the top bar.
  it('shows the full-page map at /map, in the frame, for signed-in members only (F-238)', () => {
    window.history.replaceState(null, '', '/map');
    render(<App />);
    expect(window.location.pathname).toBe('/map');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Map' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByText('Sign in to see the map.')).toBeInTheDocument();
  });

  // F-440, the map's frame drawn again beside its anchor (the owner, 2026-12-04): on a wide screen
  // the map page has no left menu; the pages and the saved areas open from the name in the bar.
  it('folds the left menu into the top bar on the map page of a wide screen (F-440)', async () => {
    setWide();
    window.history.replaceState(null, '', '/map');
    render(<App />);
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(screen.getByRole('banner')).toContainElement(nav);
    expect(within(nav).queryByRole('link')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Saved areas' })).toBeNull();

    await userEvent.click(
      within(nav).getByRole('button', { name: 'Petroleum: pages and saved areas' }),
    );
    const menu = screen.getByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Home', 'Map', 'Team']);
    expect(within(menu).getByRole('menuitem', { name: 'Map' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(menu).getByText('Saved areas')).toBeInTheDocument();
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Team' }));
    expect(window.location.pathname).toBe('/team');
    // Every other page keeps its left menu.
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Team' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('names the platform and links home from the logo', () => {
    render(<App />);
    expect(screen.getAllByRole('link', { name: 'Petroleum' })[0]).toHaveAttribute('href', '/');
  });

  it('opens search with "/" and with Ctrl+K, and goes to the page chosen (F-444)', async () => {
    setWide();
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );
    await screen.findByRole('button', { name: /^Account/ });

    await user.keyboard('/');
    const box = screen.getByRole('combobox', { name: 'Search' });
    expect(box).toHaveFocus();
    expect(box).toHaveValue('');
    await user.type(box, 'ho');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Home']);
    await user.keyboard('{Enter}');
    expect(window.location.pathname).toBe('/');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Ctrl+K opens it afresh; the arrow keys move down the list: Home, Map, Team.
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('combobox', { name: 'Search' })).toHaveValue('');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(window.location.pathname).toBe('/team');
    await user.keyboard('{Control>}k{/Control}{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lists the keys with "?", and goes home with G then H (F-444)', async () => {
    setWide();
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );
    await screen.findByRole('button', { name: /^Account/ });

    await user.keyboard('?');
    const keys = screen.getByRole('dialog', { name: 'Keys' });
    expect(within(keys).getByText('Go to the home page')).toBeInTheDocument();
    // Keys pressed while the list is open are not the frame's.
    await user.keyboard('gh');
    expect(window.location.pathname).toBe('/team');
    await user.keyboard('{Escape}');

    await user.keyboard('gh');
    expect(window.location.pathname).toBe('/');
  });

  it('gives the keyboard back where it was when search or the keys close (F-444-R1-01)', async () => {
    setWide();
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );
    const account = await screen.findByRole('button', { name: /^Account/ });

    // Opened by its key: back to the control that had the focus.
    account.focus();
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('combobox', { name: 'Search' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(account).toHaveFocus();
    });

    // Opened by its button: back to the button.
    const keys = screen.getByRole('button', { name: 'Keys' });
    await user.click(keys);
    expect(screen.getByRole('dialog', { name: 'Keys' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(keys).toHaveFocus();
    });

    // A page chosen in search: the new page's content.
    await user.click(screen.getByRole('button', { name: /^Search/ }));
    await user.type(screen.getByRole('combobox', { name: 'Search' }), 'home{Enter}');
    expect(window.location.pathname).toBe('/');
    await waitFor(() => {
      expect(document.getElementById('main')).toHaveFocus();
    });
  });

  it('turns the single-key shortcuts off, keeping Ctrl+K (F-444-R1-02)', async () => {
    setWide();
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );
    await user.click(await screen.findByRole('button', { name: /^Account/ }));
    const toggle = screen.getByRole('menuitemcheckbox', { name: 'Single-key shortcuts' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(toggle);
    expect(window.localStorage.getItem('gss.letter-keys')).toBe('off');
    await user.keyboard('{Escape}');

    document.body.focus();
    await user.keyboard('/?gh');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/team');
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('combobox', { name: 'Search' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // The frame shows only the keys that work (F-444-R2-01).
    const search = screen.getByRole('button', { name: 'Search' });
    expect(search).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
    expect(search).toHaveTextContent('Ctrl K');
    expect(screen.getByRole('button', { name: 'Keys' })).not.toHaveAttribute('aria-keyshortcuts');

    await user.click(screen.getByRole('button', { name: 'Keys' }));
    expect(screen.getByText(/Single-key shortcuts are off/)).toBeInTheDocument();
  });

  it('leaves typing alone: "/" and G in a text box are only text (F-444)', async () => {
    setWide();
    mockMe(Response.json(ALICE));
    const user = userEvent.setup();
    const { container } = render(
      <App account={{ email: 'session@example.test', accessToken: 'token-1', signOut: vi.fn() }} />,
    );
    await screen.findByRole('button', { name: /^Account/ });
    const field = document.createElement('input');
    container.append(field);
    field.focus();

    await user.keyboard('/gh');
    expect(field).toHaveValue('/gh');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/team');
  });

  it('has no search box or keys for a visitor who is not signed in', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole('button', { name: /^Search/ })).not.toBeInTheDocument();
    await user.keyboard('/');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says when a page does not exist', () => {
    window.history.replaceState(null, '', '/nowhere');
    render(<App />);
    expect(screen.getByText(/This page does not exist/)).toBeInTheDocument();
  });
});
