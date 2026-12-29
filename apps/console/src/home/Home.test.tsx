import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AskActivity } from '../api/activity';
import type { AskLandSales } from '../api/landSales';
import type { Me } from '../api/me';
import { Pages } from '../Pages';
import { ME } from '../test/fakeAuth';
import { answering, answeringActivity, madeUpActivity, madeUpLandSales } from '../test/landSales';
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

const start = (askSales: AskLandSales, askActivity: AskActivity = answeringActivity()) => {
  const onSignOut = vi.fn();
  const view = render(
    <Home
      me={me}
      shown
      askSales={askSales}
      askActivity={askActivity}
      onSignOut={onSignOut}
      mapboxToken={null}
    />,
  );
  return { onSignOut, user: userEvent.setup(), ...view };
};
const show = async () => {
  const started = start(answering());
  await screen.findAllByRole('rowheader');
  return started;
};
const box = (name: string | RegExp) => within(screen.getByRole('region', { name }));
const table = () => box('Rankings');
const rows = () =>
  table()
    .getAllByRole('rowheader')
    .map((r) => r.textContent);

describe('the home page on the sale notices (F-540)', () => {
  it('opens on the next sale, what changed near its parcels, and the rankings, all dated', async () => {
    await show();
    const sales = box('Coming Crown land sales').getAllByRole('button');
    expect(sales.map((x) => x.textContent)).toEqual([
      'Sale of Jan\u00a013, 20279 days left7 parcels',
      'Sale of Jan\u00a027, 202723 days left2 parcels',
    ]);
    expect(sales[0]).toHaveAttribute('aria-pressed', 'true');
    const changed = box('What changed');
    expect(changed.getByText(/^3 since Dec\s21/)).toBeVisible();
    expect(changed.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Rig working for Sample Energy2 km from X0005, Placeholder Drilling 900RigJan\u00a03',
      'Sample Energy licensed a well2 km from X0005, DEMO FMNew licenceJan\u00a02',
      'Parcel Y0101 soldUnder 1 km from X0005, C$600/ha, 256 haSale resultDec\u00a030',
    ]);
    expect(rows()[0]).toBe('X0005');
    expect(table().getByText('Top 6 of 9 parcels in the coming sales')).toBeVisible();
    const menu = within(screen.getByRole('complementary', { name: 'Menu' }));
    for (const day of [/^Jan\s27, 2027$/, /^Jan\s1, 2027$/, /^Jan\s3, 2027$/])
      expect(menu.getByText(day)).toBeVisible();
    expect(screen.getByText('The map cannot be shown: no map token.')).toBeVisible();
  });

  it('shows each measure; a price not known is a dash, never a zero', async () => {
    const { user } = await show();
    await user.click(screen.getByRole('button', { name: 'Expand rankings' }));
    expect(rows()).toHaveLength(9);
    // The middle of C$600 and C$200, two sold, two licences in the 30 days.
    expect(table().getByRole('row', { name: /X0005/ })).toHaveTextContent(/C\$400\/ha228,192/);
    const none = table().getByRole('row', { name: /X0003/ });
    expect(none).toHaveTextContent('– no price');
    expect(none).toHaveTextContent('– not given');
    await user.click(table().getByRole('button', { name: /What they mean/ }));
    expect(table().getByText(/not a value or a forecast/)).toBeVisible();
  });

  it('shows a parcel as its notice gives it, in front of What changed until it is closed', async () => {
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
    expect(screen.queryByRole('region', { name: 'What changed' })).toBeNull();
    await user.click(parcel.getByRole('button', { name: 'Close the parcel' }));
    expect(screen.getByRole('region', { name: 'What changed' })).toBeVisible();
  });

  it('a change opens the parcel it is near; opened to the page it goes back 30 days', async () => {
    const { user } = await show();
    await user.click(screen.getByRole('button', { name: 'Expand what changed' }));
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(4);
    await user.click(box('What changed').getByRole('button', { name: /Northfield Demo/ }));
    expect(screen.getByRole('region', { name: 'Parcel X0005' })).toBeVisible();
  });

  it('ranks nothing when a measure could not be loaded, and Try again asks again', async () => {
    const ask = vi
      .fn<AskActivity>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(madeUpActivity());
    const { user } = start(answering(), ask);
    expect(await screen.findAllByText(/This could not be loaded/)).toHaveLength(2);
    expect(screen.queryAllByRole('rowheader')).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Sale of Jan\s13/ })).toBeVisible();
    await user.click(table().getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('rowheader')).toHaveLength(6);
  });

  it('a region narrows every section, and lets go when pressed again', async () => {
    const { user } = await show();
    const plains = box('Regions').getByRole('button', { name: /Plains/ });
    await user.click(plains);
    expect([...rows()].sort()).toEqual(['X0002', 'X0006', 'X0008', 'X0009']);
    expect(box('What changed').getByText(/^Nothing changed since/)).toBeVisible();
    expect(box(/^Parcels in the/).getByText('2 parcels in Plains')).toBeVisible();
    expect(screen.getByRole('button', { name: /Sale of Jan\s13/ })).toHaveTextContent(
      '2 parcels in Plains',
    );
    await user.click(plains);
    expect(rows()).toHaveLength(6);
  });

  it('keeps the last three opened, saves a view once and opens it again', async () => {
    const { user } = await show();
    const saved = box('Saved views');
    await user.click(saved.getByRole('button', { name: 'Save this view' }));
    await user.click(saved.getByRole('button', { name: 'Save this view' }));
    await user.click(screen.getByRole('button', { name: 'Expand rankings' }));
    await user.click(table().getByRole('button', { name: 'X0009' }));
    await user.click(screen.getByRole('button', { name: 'Expand rankings' }));
    await user.click(table().getByRole('button', { name: 'X0008' }));
    const recent = box('Recent');
    expect(recent.getAllByRole('button', { name: /X000/ }).map((b) => b.textContent)).toEqual([
      'X0008Jan\u00a027, Plains',
      'X0009Jan\u00a027, Plains',
    ]);
    await user.click(saved.getByRole('button', { name: /^All regions/ }));
    expect(
      box('Coming Crown land sales').getByRole('button', { name: /Sale of Jan\s13/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await user.click(saved.getByRole('button', { name: /^Remove/ }));
    expect(saved.getByText('None saved. Press + to save this view.')).toBeVisible();
    // A parcel of another sale brings its sale with it.
    await user.click(recent.getByRole('button', { name: /X0008/ }));
    expect(screen.getByRole('region', { name: 'Parcel X0008' })).toBeVisible();
    await user.click(recent.getByRole('button', { name: 'Clear recent' }));
    expect(recent.getByText('Nothing opened yet.')).toBeVisible();
  });

  it('a failure of the sales says so and shows no parcel; Try again asks again', async () => {
    let failing = true;
    const ask: AskLandSales = (...given) =>
      failing ? Promise.resolve({ kind: 'failed' }) : answering()(...given);
    const { user } = start(ask);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(screen.queryByRole('region', { name: 'Rankings' })).toBeNull();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Rankings' })).toBeVisible();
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
    render(
      <Pages
        me={me}
        askSales={answering()}
        askActivity={answeringActivity()}
        onSignOut={vi.fn()}
        mapboxToken={null}
      />,
    );
    expect(await screen.findByRole('region', { name: 'Rankings' })).toBeVisible();
    expect(screen.queryByRole('banner')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('each page keeps its state behind the other, out of the keyboard’s reach', async () => {
    const user = userEvent.setup();
    render(
      <Pages
        me={me}
        askSales={answering()}
        askActivity={answeringActivity()}
        onSignOut={vi.fn()}
        mapboxToken={null}
      />,
    );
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
