import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AskActivity } from '../api/activity';
import type { AskAround } from '../api/around';
import type { AskLandSales } from '../api/landSales';
import type { Me } from '../api/me';
import type { AskSites } from '../api/sites';
import { Pages } from '../Pages';
import { ME } from '../test/fakeAuth';
import {
  answering,
  answeringActivity,
  answeringSites,
  madeUpActivity,
  madeUpLandSales,
  madeUpLastSale,
  madeUpParcel,
  JAN_13,
} from '../test/landSales';
import { answeringAround } from '../test/around';
import { Home } from './Home';
import { ParcelFacts } from './sections';

const me = ME('a') as Me;

vi.mock('../wells/useToday', () => ({ useToday: () => '2027-01-04' }));

beforeEach(() => {
  window.location.hash = '';
  localStorage.clear();
  sessionStorage.clear();
  // Not in the tests' browser.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const start = (
  askSales: AskLandSales,
  askActivity: AskActivity = answeringActivity(),
  askSites: AskSites = answeringSites(),
  askAround: AskAround = answeringAround(),
) => {
  const onSignOut = vi.fn();
  const view = render(
    <Home
      me={me}
      shown
      askSales={askSales}
      askActivity={askActivity}
      askSites={askSites}
      askAround={askAround}
      onSignOut={onSignOut}
      mapboxToken={null}
    />,
  );
  return { onSignOut, user: userEvent.setup(), ...view };
};
const show = async (askActivity?: AskActivity) => {
  const started = start(answering(), askActivity);
  await screen.findAllByRole('rowheader');
  return started;
};
const box = (name: string | RegExp) => within(screen.getByRole('region', { name }));
const table = () => box('Rankings');
const rows = () =>
  table()
    .getAllByRole('rowheader')
    .map((r) => r.textContent);
const card = (name: RegExp) => box('Coming land sales').getByRole('button', { name });

/** The parcel's own page stands in front (F-550): back from it. */
const backFrom = async (user: ReturnType<typeof userEvent.setup>, contractNo: string) => {
  const page = await screen.findByRole('article', { name: `Parcel ${contractNo}` });
  expect(screen.queryByRole('region', { name: 'Coming land sales' })).toBeNull();
  await user.click(within(page).getByRole('link', { name: /^(?:Rankings|Results)$/ }));
  await screen.findByRole('region', { name: 'Coming land sales' });
};

describe('the home page on the sale notices (F-540, F-541)', () => {
  it('opens on the next sale, what changed near the parcels, and its rankings, all dated', async () => {
    const { user } = await show();
    const sales = box('Coming land sales').getAllByRole('button');
    expect(sales.map((x) => x.textContent)).toEqual([
      'Next sale in 9 days Jan\u00a013 · 7 parcels2 at 50+ points',
      'Jan\u00a027, 2027 in 23 days 2 parcels0 at 50+ points',
      'All sales 2 sales · 9 parcelsto Jan\u00a027',
    ]);
    expect(sales[0]).toHaveAttribute('aria-pressed', 'true');
    // No parcel is chosen for the person.
    expect(table().queryByRole('button', { pressed: true })).toBeNull();
    const changed = box('What changed');
    expect(changed.getByText(/^Since Dec\s5/)).toBeVisible();
    expect(changed.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Rig working: Sample Energy moved 1 rig to DemoJan\u00a03',
      'New licence: Sample Energy licensed 1 well in DemoJan\u00a02',
      'Parcel sold: Parcel Y0101 sold for C$600.00/haDec\u00a030',
      'New licence: Northfield Demo licensed 1 wellDec\u00a010',
    ]);
    expect(rows()).toHaveLength(7);
    expect(rows()[0]).toBe('X0005');
    // Counted once, over the map.
    expect(table().queryByText('7 parcels')).toBeNull();
    const menu = within(screen.getByRole('complementary', { name: 'Menu' }));
    await user.click(menu.getByRole('button', { name: /^Data dates/ }));
    for (const day of [/^Jan\s27, 2027$/, /^Jan\s1, 2027$/, /^Jan\s3, 2027$/])
      expect(menu.getByText(day)).toBeVisible();
    expect(menu.getByText('Under review')).toBeVisible();
    expect(screen.getByText('The map cannot be shown: no map token.')).toBeVisible();
  });

  it('All sales puts every sale’s parcels on the map and in the rankings', async () => {
    const { user } = await show();
    await user.click(card(/All sales/));
    expect(rows()).toHaveLength(9);
    expect(screen.getByRole('region', { name: 'Parcels in the coming sales' })).toBeVisible();
    // A parcel opened from there leaves every sale on show behind it.
    await user.click(table().getByRole('button', { name: 'X0008' }));
    await backFrom(user, 'X0008');
    expect(rows()).toHaveLength(9);
  });

  it('shows each measure, a price to the cent; one not known is a dash, never a zero', async () => {
    const past = answering();
    const { user } = start(async (...given) => {
      const asked = await past(...given);
      if (asked.kind !== 'ok' || given[2] === undefined) return asked;
      const parcels = asked.answer.parcels.map((p) =>
        p.dollarsPerHectare === '600.00' ? { ...p, dollarsPerHectare: '600.51' } : p,
      );
      return { kind: 'ok', answer: { ...asked.answer, parcels } };
    });
    await screen.findAllByRole('rowheader');
    // The middle of C$600.51 and C$200.00, two sold, two licences in the 30 days.
    expect(table().getByRole('row', { name: /X0005/ })).toHaveTextContent(/400\.25522Jan/);
    expect(box('What changed').getByText(/C\$600\.51\/ha/)).toBeVisible();
    expect(table().getByRole('row', { name: /X0003/ })).toHaveTextContent('– no price');
    const info = table().getByRole('button', { name: 'What the points mean' });
    await user.hover(info);
    expect(screen.getByRole('tooltip')).toHaveTextContent(/not a value or a forecast/);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
    info.focus();
    expect(await screen.findByRole('tooltip')).toBeVisible();
    await user.tab();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('says beside What changed and the rankings when the lists are not complete', async () => {
    await show(answeringActivity(madeUpActivity({ truncated: true })));
    expect(box('What changed').getByText(/This list is not complete/)).toBeVisible();
    expect(table().getByText(/This list is not complete/)).toBeVisible();
  });

  it('says so in an empty What changed too', async () => {
    const { user } = await show(answeringActivity(madeUpActivity({ truncated: true })));
    await user.click(box('Regions').getByRole('button', { name: /^Plains/ }));
    const changed = box('What changed');
    expect(changed.getByText(/^Nothing in the list within 10 km/)).toBeVisible();
    expect(changed.getByText(/This list is not complete/)).toBeVisible();
  });

  it('shows a parcel as its notice gives it, and opens its page or goes back', async () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const [, given] = madeUpLandSales().parcels;
    if (!given) throw new Error('no parcel');
    const notice = 'https://content2.energy.alberta.ca/made-up/notice.pdf';
    render(<ParcelFacts parcel={given} notice={notice} onOpen={onOpen} onClose={onClose} />);
    const user = userEvent.setup();
    const parcel = box('Parcel X0002');
    expect(parcel.getByText('1,024.5 ha')).toBeVisible();
    expect(parcel.getByText('MADE-UP TRACT TWO')).toBeVisible();
    expect(parcel.getByText('AB CD')).toBeVisible();
    expect(parcel.getByText(/The shape on the map is approximate/)).toBeVisible();
    expect(parcel.getByRole('link')).toHaveAttribute('href', notice);
    await user.click(parcel.getByRole('button', { name: 'Open the parcel’s page' }));
    expect(onOpen).toHaveBeenCalledOnce();
    await user.click(parcel.getByRole('button', { name: 'Back to what changed' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('a change opens its parcel’s notice in place of What changed, and from it the page', async () => {
    const { user } = await show();
    await user.click(box('What changed').getByRole('button', { name: /Rig working/ }));
    expect(screen.queryByRole('region', { name: 'What changed' })).toBeNull();
    await user.click(box('Parcel X0005').getByRole('button', { name: 'Open the parcel’s page' }));
    await backFrom(user, 'X0005');
    expect(screen.getByRole('region', { name: 'What changed' })).toBeVisible();
  });

  it('all changes fill the page beside the map, by kind; one picked is marked, and opens its parcel', async () => {
    const { user } = await show();
    const page = () => screen.getByRole('main').classList;
    await user.click(screen.getByRole('button', { name: 'View all changes' }));
    expect(page().contains('home-page-changes')).toBe(true);
    expect(screen.getByRole('button', { name: 'Back to the page' })).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Where it changed' })).toBeVisible();
    const list = box('What changed');
    expect(list.getByText(/^Since Dec\s5, lists to Jan\s3$/)).toBeVisible();
    expect(list.getAllByRole('listitem')).toHaveLength(4);
    await user.click(list.getByRole('button', { name: 'Licences 2' }));
    expect(list.getAllByRole('listitem')).toHaveLength(2);
    const line = list.getByRole('button', { name: /Northfield Demo/ });
    await user.click(line);
    expect(line).toHaveAttribute('aria-pressed', 'true');
    // Its card on the map says the rest, and opens the parcel where the list was.
    await user.click(
      box('Where it changed').getByRole('button', { name: /^Open parcel X0005, .* away$/ }),
    );
    expect(screen.getByRole('region', { name: 'Parcel X0005' })).toBeVisible();
    expect(page().contains('home-page-changes')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Back to what changed' }));
    // Another kind lets go of it.
    await user.click(box('What changed').getByRole('button', { name: 'Rigs 1' }));
    expect(screen.queryByRole('button', { name: /^Open parcel/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to the page' }));
    expect(page().contains('home-page-whole')).toBe(false);
    expect(screen.getByRole('button', { name: 'View all changes' })).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Parcels in the Jan\u00a013 sale' })).toBeVisible();
  });

  it('the map fills the page and goes back, by its button or Escape', async () => {
    const { user } = await show();
    const whole = () => screen.getByRole('main').classList.contains('home-page-map');
    await user.click(screen.getByRole('button', { name: 'Fill the page with the map' }));
    expect(whole()).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Make the map smaller' }));
    expect(whole()).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Fill the page with the map' }));
    await user.keyboard('{Escape}');
    expect(whole()).toBe(false);
  });

  it('the last sale opens its results, the dearest first, those not sold last', async () => {
    const parcels = [...madeUpLandSales().parcels, ...madeUpLastSale()];
    const { user } = start(answering(madeUpLandSales({ parcels })));
    await screen.findAllByRole('rowheader');
    const last = card(/^Last sale/);
    expect(last).toHaveTextContent(/Dec\s30 · 2 sold/);
    await user.click(last);
    expect(screen.queryByRole('region', { name: 'Rankings' })).toBeNull();
    const results = box(/^Results of the Dec\s30 sale/);
    expect(results.getByText('2 of 3 parcels sold')).toBeVisible();
    expect(
      results
        .getAllByRole('row')
        .map((x) => x.textContent)
        .slice(1),
    ).toEqual([
      expect.stringMatching(/^X0022Placeholder Land.*900\.0057,600\.00$/),
      expect.stringMatching(/^X0021Sample Land.*300\.2576,864\.00$/),
      expect.stringMatching(/^X0023–.*– no offers–$/),
    ]);
    expect(box(/^Parcels in the Dec\s30 sale/).getByText('2 sold, in blue')).toBeVisible();
    await user.click(results.getByRole('button', { name: 'X0021' }));
    const parcel = within(await screen.findByRole('article', { name: 'Parcel X0021' }));
    expect(parcel.getByText('Sold')).toBeVisible();
    expect(parcel.getByText('Sample Land')).toBeVisible();
    expect(parcel.getByText('C$300.25/ha')).toBeVisible();
    expect(parcel.getByText('C$76,864.00 paid')).toBeVisible();
    await backFrom(user, 'X0021');
    expect(box('Recent').getByRole('button', { name: /^X0021/ })).toBeVisible();
    // A coming parcel brings its own sale back.
    await user.click(card(/^Next sale/));
    expect(rows()).toHaveLength(7);
  });

  it('filters by what is produced nearby, and offers only what some parcel has', async () => {
    const { user } = await show();
    await user.click(table().getByRole('button', { name: 'Filter by producing' }));
    expect(table().queryByRole('button', { name: 'Bitumen' })).toBeNull();
    await user.click(table().getByRole('button', { name: 'Gas' }));
    expect(rows()).toEqual(['X0005']);
    await user.click(table().getByRole('button', { name: 'Remove the filter Producing: Gas' }));
    expect(rows()).toHaveLength(7);
  });

  it('ranks nothing when a measure could not be loaded, and Try again asks again', async () => {
    const ask = vi
      .fn<AskActivity>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(madeUpActivity());
    const { user } = start(answering(), ask);
    expect(await screen.findAllByText(/This could not be loaded/)).toHaveLength(2);
    expect(screen.queryAllByRole('rowheader')).toHaveLength(0);
    expect(card(/Jan\s13/)).toBeVisible();
    await user.click(table().getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('rowheader')).toHaveLength(7);
  });

  it('a region narrows every section, from the menu or the filter, and lets go again', async () => {
    const { user } = await show();
    await user.click(box('Regions').getByRole('button', { name: /^Plains/ }));
    expect([...rows()].sort()).toEqual(['X0002', 'X0006']);
    expect(box('What changed').getByText(/^Nothing within 10 km/)).toBeVisible();
    expect(box(/^Parcels in the/).getByText('2 parcels in Plains, 7 in all')).toBeVisible();
    await user.click(table().getByRole('button', { name: 'Remove the filter Region: Plains' }));
    expect(rows()).toHaveLength(7);
    // The keyboard's focus stays on the filter.
    const filter = table().getByRole('button', { name: 'Filter by region' });
    expect(filter).toHaveFocus();
    await user.click(filter);
    await user.click(table().getByRole('button', { name: 'Foothills' }));
    expect(rows()).toEqual(['X0004']);
    expect(box('Regions').getByRole('button', { name: /^Foothills/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('the table orders by a measure both ways, an unknown price last, and filters by type', async () => {
    const { user } = await show();
    const price = table().getByRole('button', { name: /^Past price/ });
    await user.click(price);
    expect(rows().slice(0, 2)).toEqual(['X0002', 'X0005']);
    expect(table().getByRole('columnheader', { name: /^Past price/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await user.click(price);
    expect(rows().slice(0, 2)).toEqual(['X0005', 'X0002']);
    await user.click(table().getByRole('button', { name: 'Filter by type' }));
    await user.click(table().getByRole('button', { name: 'Lease' }));
    expect([...rows()].sort()).toEqual(['X0002', 'X0004', 'X0006']);
  });

  it('says what is produced near a parcel; not known outside the area loaded, never none', async () => {
    const { user } = await show();
    const near = table().getByRole('row', { name: /X0005/ });
    expect(within(near).getByText('Oil, gas')).toHaveAttribute(
      'title',
      '2 active oil sites, 1 active gas site within 10 km',
    );
    expect(table().getByRole('row', { name: /X0002/ })).toHaveTextContent('None');
    const menu = within(screen.getByRole('complementary', { name: 'Menu' }));
    await user.click(menu.getByRole('button', { name: /^Data dates/ }));
    expect(menu.getByText(/^Dec\s2, 2026$/)).toBeVisible();
    await user.click(table().getByRole('button', { name: 'Edit columns' }));
    await user.click(table().getByRole('checkbox', { name: 'Producing nearby' }));
    expect(near).not.toHaveTextContent('Oil, gas');
  });

  it('with no list of sites loaded, none is known; one that fails is a failure', async () => {
    const { unmount } = start(answering(), answeringActivity(), answeringSites('none'));
    await screen.findAllByRole('rowheader');
    expect(table().getAllByText('– not known')).toHaveLength(7);
    unmount();
    start(answering(), answeringActivity(), answeringSites(null));
    const rankings = await screen.findByRole('region', { name: 'Rankings' });
    expect(await within(rankings).findByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('shows the ten best until all are asked for, and goes back to them', async () => {
    const parcels = Array.from({ length: 13 }, (_, i) =>
      madeUpParcel(i + 1, JAN_13, 'PLAINS', '64'),
    );
    const { user } = start(answering(madeUpLandSales({ parcels })));
    await screen.findAllByRole('rowheader');
    expect(rows()).toHaveLength(10);
    const whole = () => screen.getByRole('main').classList.contains('home-page-table');
    const all = { name: 'View all rankings' };
    await user.click(screen.getByRole('button', all));
    expect(whole()).toBe(true);
    expect(rows()).toHaveLength(13);
    expect(table().getByText('13 parcels')).toBeVisible();
    // A small list open in it shuts first on Escape, then the table.
    await user.click(table().getByRole('button', { name: 'Filter by type' }));
    await user.keyboard('{Escape}');
    expect(whole()).toBe(true);
    // A filter set there holds on the page too.
    await user.click(table().getByRole('button', { name: 'Filter by type' }));
    await user.click(table().getByRole('button', { name: 'Lease' }));
    expect(rows()).toHaveLength(6);
    await user.keyboard('{Escape}');
    expect(whole()).toBe(false);
    expect(rows()).toHaveLength(6);
    await user.click(table().getByRole('button', { name: 'Remove the filter Type: Lease' }));
    // Back from a parcel opened there it is still whole; Home puts the page back.
    await user.click(screen.getByRole('button', all));
    await user.click(table().getByRole('button', { name: 'X0013' }));
    await backFrom(user, 'X0013');
    expect(whole()).toBe(true);
    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(whole()).toBe(false);
  });

  it('takes a column off and puts it back', async () => {
    const { user } = await show();
    await user.click(table().getByRole('button', { name: 'Edit columns' }));
    await user.click(table().getByRole('checkbox', { name: 'Zone' }));
    expect(table().queryByRole('columnheader', { name: 'Zone' })).toBeNull();
    await user.click(table().getByRole('checkbox', { name: 'Zone' }));
    expect(table().getByRole('columnheader', { name: 'Zone' })).toBeVisible();
  });

  it('a row’s actions: Escape goes back to the button; Show on the map picks it alone', async () => {
    const { user } = await show();
    const actions = table().getByRole('button', { name: 'Actions for X0004' });
    await user.click(actions);
    await user.keyboard('{Tab}{Escape}');
    expect(table().queryByRole('button', { name: 'Show on the map' })).toBeNull();
    expect(actions).toHaveFocus();
    await user.click(actions);
    await user.click(table().getByRole('button', { name: 'Show on the map' }));
    expect(table().getByRole('button', { name: 'X0004' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: 'What changed' })).toBeVisible();
  });

  it('a parcel picked outside the table leads it, until a press anywhere else (F-549)', async () => {
    const { user } = await show();
    const pressed = () => table().queryByRole('button', { pressed: true });
    // The fewest points first: X0005 has the most.
    await user.click(table().getByRole('button', { name: 'Points' }));
    const order = rows();
    expect(order.at(-1)).toBe('X0005');
    const change = () => box('What changed').getByRole('button', { name: /Rig working/ });
    await user.click(change());
    expect(rows()).toEqual(['X0005', ...order.slice(0, -1)]);
    expect(pressed()).toHaveTextContent('X0005');
    // Reading its notice, or its own row's actions, keeps it.
    const notice = screen.getByRole('region', { name: 'Parcel X0005' });
    await user.click(within(notice).getByText('Region'));
    await user.click(table().getByRole('button', { name: 'Actions for X0005' }));
    await user.keyboard('{Escape}');
    expect(rows()[0]).toBe('X0005');
    await user.click(screen.getByRole('heading', { name: 'Rankings' }));
    expect(rows()).toEqual(order);
    expect(pressed()).toBeNull();
    expect(box('What changed').getByText(/^Since/)).toBeVisible();
    // Opened from the table, a row stays where it is.
    await user.click(table().getByRole('button', { name: 'X0005' }));
    await backFrom(user, 'X0005');
    expect(rows()).toEqual(order);
    expect(pressed()).toHaveTextContent('X0005');
  });

  it('keeps the last opened, saves a view once and opens it again', async () => {
    const { user } = await show();
    const saved = box('Saved views');
    expect(saved.getByText('Keep a sale and region here to come back to.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await user.click(
      within(screen.getByRole('group', { name: 'Create' })).getByRole('button', {
        name: 'Save this view',
      }),
    );
    await user.click(saved.getByRole('button', { name: 'Save this view' }));
    expect(screen.getByRole('status')).toHaveTextContent('This view is already saved.');
    expect(saved.getAllByRole('button', { name: /^Jan/ })).toHaveLength(1);
    await user.click(card(/^Jan\s27/));
    await user.click(table().getByRole('button', { name: 'X0009' }));
    await backFrom(user, 'X0009');
    await user.click(table().getByRole('button', { name: 'X0008' }));
    await screen.findByRole('article', { name: 'Parcel X0008' });
    const recent = box('Recent');
    expect(
      recent.getAllByRole('button', { name: /X000/ }).map((b) => b.textContent.slice(0, 5)),
    ).toEqual(['X0008', 'X0009']);
    // A view chosen in the menu leaves the parcel's page.
    await user.click(saved.getByRole('button', { name: /^Jan\s13, all regions/ }));
    await screen.findByRole('region', { name: 'Coming land sales' });
    expect(card(/Jan\s13/)).toHaveAttribute('aria-pressed', 'true');
    await user.click(saved.getByRole('button', { name: /^Actions for Jan/ }));
    await user.click(saved.getByRole('button', { name: 'Remove' }));
    expect(saved.getByText(/^Keep a sale/)).toBeVisible();
    expect(saved.getByRole('button', { name: 'Saved views' })).toHaveFocus();
    // A parcel of another sale brings its sale with it.
    await user.click(recent.getByRole('button', { name: /^X0008/ }));
    await backFrom(user, 'X0008');
    expect(card(/^Jan\s27/)).toHaveAttribute('aria-pressed', 'true');
    await user.click(recent.getByRole('button', { name: 'Clear recent' }));
    expect(recent.getByText('Parcels you open show here.')).toBeVisible();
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
    expect(screen.queryByRole('region', { name: /^Parcels in/ })).toBeNull();
  });

  it('with no coming sale, the last one is still open to look at', async () => {
    start(answering(madeUpLandSales({ parcels: madeUpLastSale() })));
    expect(await screen.findByText(/^No coming sale is loaded/)).toBeVisible();
    expect(card(/^Last sale/)).toHaveAttribute('aria-pressed', 'true');
    expect(box(/^Results of the Dec\s30 sale/).getByText('2 of 3 parcels sold')).toBeVisible();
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

  it('a saved view goes into a folder, is dragged out, and stays when the folder goes', async () => {
    const { user } = await show();
    const saved = box('Saved views');
    const create = async (what: string) => {
      await user.click(screen.getByRole('button', { name: 'Create' }));
      await user.click(
        within(screen.getByRole('group', { name: 'Create' })).getByRole('button', { name: what }),
      );
    };
    await create('Save this view');
    await create('New folder');
    const name = saved.getByRole('textbox', { name: 'Folder name' });
    expect(name).toHaveFocus();
    await user.keyboard('January{Enter}');
    const folder = saved.getByRole('button', { name: 'January' });
    expect(saved.getByText('Drag a view here, or use its dots.')).toBeVisible();
    await user.click(saved.getByRole('button', { name: /^Actions for Jan\s13/ }));
    await user.click(saved.getByRole('button', { name: 'Move to January' }));
    expect(saved.queryByText('Drag a view here, or use its dots.')).toBeNull();
    // Folded, the folder hides it.
    await user.click(folder);
    expect(saved.queryByRole('button', { name: /^Jan\s13/ })).toBeNull();
    await user.click(folder);
    const row = () => saved.getByRole('button', { name: /^Jan\s13/ });
    const inside = () => row().closest('.home-folder') !== null;
    expect(inside()).toBe(true);
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(row(), { dataTransfer });
    const out = saved.getByText('Drop here to take it out');
    fireEvent.dragOver(out, { dataTransfer });
    fireEvent.drop(out, { dataTransfer });
    expect(inside()).toBe(false);
    expect(saved.queryByText('Drop here to take it out')).toBeNull();
    fireEvent.dragStart(row(), { dataTransfer });
    fireEvent.dragOver(folder, { dataTransfer });
    fireEvent.drop(folder, { dataTransfer });
    expect(inside()).toBe(true);
    // Escape leaves the name as it was.
    await user.click(saved.getByRole('button', { name: 'Actions for the folder January' }));
    await user.click(saved.getByRole('button', { name: 'Rename' }));
    await user.keyboard('Other{Escape}');
    await user.click(saved.getByRole('button', { name: 'Actions for the folder January' }));
    await user.click(saved.getByRole('button', { name: 'Remove, keep its views' }));
    expect(inside()).toBe(false);
    expect(saved.queryByRole('button', { name: 'January' })).toBeNull();
  });

  it('the menu’s parts fold; each region says how many coming parcels it has; the dates open', async () => {
    const { user } = await show();
    expect(box('Regions').getByRole('button', { name: /^Foothills/ })).toHaveTextContent(
      'Foothills1 in the coming sales',
    );
    await user.click(box('Regions').getByRole('button', { name: 'Regions' }));
    expect(box('Regions').queryByRole('button', { name: /^Foothills/ })).toBeNull();
    const menu = within(screen.getByRole('complementary', { name: 'Menu' }));
    expect(menu.getByText('Under review')).toBeVisible();
    expect(menu.queryByText('Newest sale')).toBeNull();
    // From the icons alone, the menu opens with them.
    await user.click(menu.getByRole('button', { name: 'Collapse the menu' }));
    await user.click(menu.getByRole('button', { name: /^Data dates/ }));
    expect(menu.getByText('Newest sale')).toBeVisible();
    expect(menu.getByText(/preliminary daily lists/)).toBeVisible();
  });

  it('Ctrl B folds the menu to its icons, but not while typing; the data stays marked', async () => {
    const { user } = await show();
    await user.click(screen.getByRole('searchbox'));
    await user.keyboard('{Control>}b{/Control}');
    expect(screen.getByRole('region', { name: 'Regions' })).toBeVisible();
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    await user.keyboard('{Control>}b{/Control}');
    expect(screen.queryByRole('region', { name: 'Regions' })).toBeNull();
    // The pages keep their names, and the rankings say that the data is under review.
    expect(screen.getByRole('link', { name: 'Map' })).toBeVisible();
    expect(table().getByText('Under review')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    expect(screen.getByRole('region', { name: 'Regions' })).toBeVisible();
  });

  it('the account: the menu’s colour, Escape back to its button, and Sign out', async () => {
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

  it('what is not built yet says so', async () => {
    const { user } = await show();
    await user.click(screen.getByRole('button', { name: 'Find land' }));
    expect(screen.getByRole('status')).toHaveTextContent('The Find land page is not built yet.');
    await user.click(screen.getByRole('button', { name: 'Export' }));
    expect(screen.getByRole('status')).toHaveTextContent('Export is not built yet.');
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
        askSites={answeringSites()}
        askAround={answeringAround()}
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
        askSites={answeringSites()}
        askAround={answeringAround()}
        onSignOut={vi.fn()}
        mapboxToken={null}
      />,
    );
    await user.click(await screen.findByRole('button', { name: /Jan\s27, 2027/ }));
    await user.click(screen.getByRole('link', { name: 'Map' }));
    await user.click(await screen.findByRole('button', { name: 'New workspace' }));
    const tabs = screen.getAllByRole('tab').length;
    expect(screen.queryByRole('heading', { name: 'Coming land sales' })).toBeNull();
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
