import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AskLandSales } from '../api/landSales';
import type { Me } from '../api/me';
import { Pages } from '../Pages';
import { ME } from '../test/fakeAuth';
import { answering, madeUpLandSales } from '../test/landSales';
import { Home } from './Home';

const me = ME('a') as Me;

vi.mock('../wells/useToday', () => ({ useToday: () => '2027-01-04' }));

beforeEach(() => {
  window.location.hash = '';
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const start = (askSales: AskLandSales) => {
  const onSignOut = vi.fn();
  const view = render(
    <Home me={me} shown askSales={askSales} onSignOut={onSignOut} mapboxToken={null} />,
  );
  return { onSignOut, user: userEvent.setup(), ...view };
};
const show = async () => {
  const started = start(answering());
  await screen.findByRole('region', { name: /Largest parcels/ });
  return started;
};
const box = (name: string | RegExp) => within(screen.getByRole('region', { name }));
const table = () => box(/Largest parcels/);
const rows = () =>
  table()
    .getAllByRole('rowheader')
    .map((r) => r.textContent);

describe('the home page on the sale notices (F-540)', () => {
  it('opens on the next sale and its largest parcel, with the notices’ dates', async () => {
    await show();
    const sales = box('Coming Crown land sales').getAllByRole('button');
    expect(sales.map((s) => s.textContent)).toEqual([
      'Sale of Jan\u00a013, 20279 days left7 parcels',
      'Sale of Jan\u00a027, 202723 days left2 parcels',
    ]);
    expect(sales[0]).toHaveAttribute('aria-pressed', 'true');
    expect(box('Parcel X0005').getByText('8,192 ha')).toBeVisible();
    expect(rows()).toEqual(['X0005', 'X0002', 'X0007', 'X0001', 'X0004', 'X0006']);
    expect(table().getByText('Top 6 of 7 parcels')).toBeVisible();
    const menu = within(screen.getByRole('complementary', { name: 'Menu' }));
    expect(menu.getByText(/^Jan\s27, 2027$/)).toBeVisible();
    expect(menu.getByText(/^Jan\s1, 2027$/)).toBeVisible();
    expect(screen.getByText('The map cannot be shown: no map token.')).toBeVisible();
  });

  it('shows a parcel as its notice gives it, its warning and the notice’s link', async () => {
    const { user } = await show();
    await user.click(table().getByRole('button', { name: 'X0002' }));
    const parcel = box('Parcel X0002');
    expect(parcel.getByText('1,024.5 ha')).toBeVisible();
    expect(parcel.getByText('MADE-UP TRACT TWO')).toBeVisible();
    expect(parcel.getByText('AB CD')).toBeVisible();
    expect(parcel.getByText(/The shape on the map is approximate/)).toBeVisible();
    expect(parcel.getByRole('link')).toHaveAttribute(
      'href',
      'https://content2.energy.alberta.ca/made-up/notice.pdf',
    );
  });

  it('a missing size is a dash with its reason, never a zero', async () => {
    const { user } = await show();
    await user.click(screen.getByRole('button', { name: 'Expand the parcels' }));
    expect(rows()).toHaveLength(7);
    expect(table().getByRole('row', { name: /X0003/ })).toHaveTextContent('– not given');
  });

  it('a region narrows every section, and lets go when pressed again', async () => {
    const { user } = await show();
    const plains = box('Regions').getByRole('button', { name: /Plains/ });
    await user.click(plains);
    expect(rows()).toEqual(['X0002', 'X0006']);
    expect(screen.getByRole('region', { name: 'Parcel X0002' })).toBeVisible();
    expect(box(/^Parcels in the/).getByText('2 parcels in Plains')).toBeVisible();
    expect(screen.getByRole('button', { name: /Sale of Jan\s13/ })).toHaveTextContent(
      '2 parcels in Plains',
    );
    await user.click(plains);
    expect(rows()).toHaveLength(6);
  });

  it('says so where a region has no parcel in the sale', async () => {
    const { user } = await show();
    await user.click(table().getByRole('button', { name: 'Foothills' }));
    await user.click(screen.getByRole('button', { name: /Sale of Jan\s27/ }));
    expect(table().getByText('No parcel of this sale is here.')).toBeVisible();
  });

  it('keeps the last three opened, saves a view once and opens it again', async () => {
    const { user } = await show();
    const saved = box('Saved views');
    await user.click(saved.getByRole('button', { name: 'Save this view' }));
    await user.click(saved.getByRole('button', { name: 'Save this view' }));
    await user.click(screen.getByRole('button', { name: /Sale of Jan\s27/ }));
    for (const name of ['X0009', 'X0008']) await user.click(table().getByRole('button', { name }));
    const recent = box('Recent');
    expect(recent.getAllByRole('button', { name: /X000/ }).map((b) => b.textContent)).toEqual([
      'X0008Jan\u00a027, Plains',
      'X0009Jan\u00a027, Plains',
    ]);
    await user.click(saved.getByRole('button', { name: /^All regions/ }));
    expect(rows()[0]).toBe('X0005');
    await user.click(saved.getByRole('button', { name: /^Remove/ }));
    expect(saved.getByText('None saved. Press + to save this view.')).toBeVisible();
    // A parcel of another sale brings its sale with it.
    await user.click(recent.getByRole('button', { name: /X0008/ }));
    expect(screen.getByRole('region', { name: 'Parcel X0008' })).toBeVisible();
    await user.click(recent.getByRole('button', { name: 'Clear recent' }));
    expect(recent.getByText('Nothing opened yet.')).toBeVisible();
  });

  it('a failure says so and shows no parcel; Try again asks again', async () => {
    const ask = vi
      .fn<AskLandSales>()
      .mockResolvedValueOnce({ kind: 'failed' })
      .mockImplementation(answering());
    const { user } = start(ask);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(screen.queryByRole('region', { name: /Largest parcels/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: /Largest parcels/ })).toBeVisible();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('tells no access, nothing loaded and no coming sale apart', async () => {
    const refused = start(() => Promise.resolve({ kind: 'no-access' }));
    expect(await screen.findByText('Your account cannot see the land sales.')).toBeVisible();
    refused.unmount();
    const empty = start(
      answering(madeUpLandSales({ loadedAt: null, lastSale: null, parcels: [] })),
    );
    expect(await screen.findByText('No sale notices have been loaded yet.')).toBeVisible();
    empty.unmount();
    start(answering(madeUpLandSales({ parcels: [] })));
    expect(await screen.findByText(/^No coming sale is loaded/)).toBeVisible();
  });

  it('stops its request when it is taken away, as at sign-out', () => {
    let given: AbortSignal | undefined;
    const { unmount } = start((_, signal) => {
      given = signal;
      return new Promise(() => undefined);
    });
    expect(screen.getByText('Loading the coming sales…')).toBeVisible();
    unmount();
    expect(given?.aborted).toBe(true);
  });

  it('Ctrl B folds the menu to its icons, but not while typing', async () => {
    const { user } = await show();
    await user.click(screen.getByRole('searchbox'));
    await user.keyboard('{Control>}b{/Control}');
    expect(screen.getByRole('region', { name: 'Regions' })).toBeVisible();
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    await user.keyboard('{Control>}b{/Control}');
    expect(screen.queryByRole('region', { name: 'Regions' })).toBeNull();
    // The pages keep their names.
    expect(screen.getByRole('link', { name: 'Map' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    expect(screen.getByRole('region', { name: 'Regions' })).toBeVisible();
  });

  it('the account menu: the menu’s colour, Escape back to its button, and Sign out', async () => {
    const { user, onSignOut } = await show();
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
    const { user } = await show();
    await user.click(screen.getByRole('button', { name: 'Find land' }));
    expect(screen.getByRole('status')).toHaveTextContent('The Find land page is not built yet.');
  });
});

describe('Home and the map', () => {
  it('opens on Home without starting the map page, and keeps nothing', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<Pages me={me} askSales={answering()} onSignOut={vi.fn()} mapboxToken={null} />);
    expect(await screen.findByRole('region', { name: /Largest parcels/ })).toBeVisible();
    expect(screen.queryByRole('banner')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('each page keeps its state behind the other, out of the keyboard’s reach', async () => {
    const user = userEvent.setup();
    render(<Pages me={me} askSales={answering()} onSignOut={vi.fn()} mapboxToken={null} />);
    await user.click(await screen.findByRole('button', { name: /Jan\s27, 2027/ }));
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
