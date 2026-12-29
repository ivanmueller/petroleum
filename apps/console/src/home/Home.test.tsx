import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Me } from '../api/me';
import { Pages } from '../Pages';
import { ME } from '../test/fakeAuth';
import { Home } from './Home';
import { MADE_UP_HOME } from './madeUp';

const me = ME('a') as Me;

beforeEach(() => {
  window.location.hash = '';
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const show = (records = MADE_UP_HOME) => {
  const onSignOut = vi.fn();
  render(<Home me={me} shown onSignOut={onSignOut} records={records} />);
  return { onSignOut, user: userEvent.setup() };
};
const box = (name: string | RegExp) => within(screen.getByRole('region', { name }));
const rows = () =>
  box('Rankings')
    .getAllByRole('rowheader')
    .map((r) => r.textContent);

describe('the home page (F-539)', () => {
  it('opens on the next sale, all areas and the best parcel, marked as made up and dated', () => {
    show();
    const sales = box('Coming Crown land sales');
    expect(sales.getAllByRole('button')).toHaveLength(3);
    expect(sales.getByRole('button', { name: /Jan\s13, 2027/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(box('What changed').getByText('6 since Monday, Dec 28')).toBeVisible();
    expect(box(/Jan\s13 sale/).getByText('112 in Alberta, 7 in your areas')).toBeVisible();
    expect(box(/Jan\s13 sale/).getByText('DEMO-014, 87 points')).toBeVisible();
    expect(rows()).toHaveLength(6);
    expect(screen.getAllByText('Made-up records').length).toBeGreaterThan(0);
    const menu = within(screen.getByRole('complementary', { name: 'Menu' }));
    expect(menu.getByText('Jan 2, 2027')).toBeVisible();
    expect(menu.getByText('Oct 2026')).toBeVisible();
  });

  it('a missing price is a dash with its reason, never a zero', async () => {
    const { user } = show();
    await user.click(box('Rankings').getByRole('button', { name: 'Placeholder Hills' }));
    const row = box('Rankings').getByRole('row', { name: /DEMO-052/ });
    expect(row).toHaveTextContent('– no sales nearby');
    expect(row).not.toHaveTextContent('C$0');
  });

  it('a sale chosen moves the map and the picked parcel', async () => {
    const { user } = show();
    await user.click(screen.getByRole('button', { name: /Jan\s27, 2027/ }));
    expect(box(/Jan\s27 sale/).getByText('DEMO-022, 80 points')).toBeVisible();
    expect(box(/Jan\s27 sale/).queryByRole('button', { name: /DEMO-014/ })).toBeNull();
  });

  it('a pinned area narrows every section, and lets go when pressed again', async () => {
    const { user } = show();
    const pin = box('Pinned').getByRole('button', { name: /Demo Creek/ });
    await user.click(pin);
    expect(pin).toHaveAttribute('aria-pressed', 'true');
    expect(rows()[0]).toBe('DEMO-022');
    expect(box('What changed').queryByRole('heading', { name: 'Sample Lake' })).toBeNull();
    expect(box(/Jan\s13 sale/).getByText('DEMO-031, 77 points')).toBeVisible();
    await user.click(pin);
    expect(rows()[0]).toBe('DEMO-014');
  });

  it('says so where an area has no parcel in the sale', async () => {
    const { user } = show();
    await user.click(screen.getByRole('button', { name: /Jan\s27, 2027/ }));
    await user.click(box('Rankings').getByRole('button', { name: 'Placeholder Hills' }));
    expect(
      box(/Jan\s27 sale/).getByText('No parcel of this sale in Placeholder Hills'),
    ).toBeVisible();
  });

  it('a parcel opened from the table goes to its sale and to the top of Recent, three kept', async () => {
    const { user } = show();
    await user.click(box('Rankings').getByRole('button', { name: 'DEMO-047' }));
    await user.click(box('Rankings').getByRole('button', { name: 'DEMO-009' }));
    expect(box(/Jan\s13 sale/).getByText('DEMO-009, 72 points')).toBeVisible();
    const recent = box('Recent');
    expect(recent.getAllByRole('button', { name: /DEMO/ }).map((b) => b.textContent)).toEqual([
      'DEMO-009Sample Lake',
      'DEMO-047Placeholder Hills',
      'DEMO-014Sample Lake',
    ]);
    await user.click(recent.getByRole('button', { name: 'Clear recent' }));
    expect(recent.getByText('Nothing opened yet.')).toBeVisible();
  });

  it('saves the view once, opens it, and removes it', async () => {
    const { user } = show();
    const saved = box('Saved views');
    await user.click(saved.getByRole('button', { name: /^Placeholder Hills/ }));
    expect(box(/Feb\s10 sale/).getByText('DEMO-047, 68 points')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Jan\s27, 2027/ }));
    await user.click(saved.getByRole('button', { name: 'Save this view' }));
    await user.click(saved.getByRole('button', { name: 'Save this view' }));
    expect(saved.getAllByRole('button', { name: /^Remove/ })).toHaveLength(2);
    for (const b of saved.getAllByRole('button', { name: /^Remove/ })) await user.click(b);
    expect(saved.getByText('None saved. Press + to save this view.')).toBeVisible();
  });

  it('opens a section to the full page and back', async () => {
    const { user } = show();
    await user.click(screen.getByRole('button', { name: 'Expand what changed' }));
    expect(box('What changed').getByText('10 since Dec 21')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Rankings' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to the page' }));
    await user.click(screen.getByRole('button', { name: 'Expand rankings' }));
    expect(rows()).toHaveLength(15);
    await user.click(screen.getByRole('button', { name: 'Back to the page' }));
    await user.click(screen.getByRole('button', { name: 'Expand the map' }));
    expect(screen.queryByRole('region', { name: 'What changed' })).toBeNull();
    expect(box(/Jan\s13 sale/).getByText('DEMO-014, 87 points')).toBeVisible();
  });

  it('explains points and boe/d', async () => {
    const { user } = show();
    await user.click(screen.getByRole('button', { name: /What they mean/ }));
    expect(screen.getByText(/not a value or a forecast/)).toHaveTextContent('6 mcf of gas');
  });

  it('Ctrl B folds the menu to its icons, but not while typing', async () => {
    const { user } = show();
    await user.click(screen.getByRole('searchbox'));
    await user.keyboard('{Control>}b{/Control}');
    expect(screen.getByRole('region', { name: 'Pinned' })).toBeVisible();
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    await user.keyboard('{Control>}b{/Control}');
    expect(screen.queryByRole('region', { name: 'Pinned' })).toBeNull();
    // The pages keep their names.
    expect(screen.getByRole('link', { name: 'Map' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    expect(screen.getByRole('region', { name: 'Pinned' })).toBeVisible();
  });

  it('the account menu: the menu’s colour, Escape back to its button, and Sign out', async () => {
    const { user, onSignOut } = show();
    const button = screen.getByRole('button', { name: 'Your account' });
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Black' }));
    expect(screen.getByRole('button', { name: 'Black' })).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Black' })).toBeNull();
    expect(button).toHaveFocus();
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('a page not built yet says so', async () => {
    const { user } = show();
    await user.click(screen.getByRole('button', { name: 'Find land' }));
    expect(screen.getByRole('status')).toHaveTextContent('The Find land page is not built yet.');
  });
});

describe('Home and the map', () => {
  it('opens on Home without starting the map or asking for anything, and keeps nothing', () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<Pages me={me} onSignOut={vi.fn()} mapboxToken={null} />);
    expect(screen.getByRole('heading', { name: 'Coming Crown land sales' })).toBeVisible();
    expect(screen.queryByRole('banner')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('each page keeps its state behind the other, out of the keyboard’s reach', async () => {
    const user = userEvent.setup();
    render(<Pages me={me} onSignOut={vi.fn()} mapboxToken={null} />);
    await user.click(screen.getByRole('button', { name: /Jan\s27, 2027/ }));
    await user.click(screen.getByRole('link', { name: 'Map' }));
    await user.click(await screen.findByRole('button', { name: 'New workspace' }));
    const tabs = screen.getAllByRole('tab').length;
    expect(screen.queryByRole('heading', { name: 'Coming Crown land sales' })).toBeNull();
    expect(document.querySelector('.home')?.closest('.page')).toHaveAttribute('inert');

    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    await user.click(screen.getByRole('link', { name: 'Home' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Jan\s27, 2027/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
    expect(document.querySelector('.app')?.closest('.page')).toHaveAttribute('inert');
    expect(document.querySelector('.home')?.closest('.page')).toHaveFocus();

    await user.click(screen.getByRole('link', { name: 'Map' }));
    await screen.findByRole('banner');
    expect(screen.getAllByRole('tab')).toHaveLength(tabs);
  });
});
