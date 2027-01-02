import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AskAround } from '../api/around';
import type { ParcelConditions } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import type { Asked } from './useGround';
import type { OnGround } from '../api/onGround';
import type { NearPipes } from '../api/pipelines';
import { HOLDER_COLOURS } from '../styles/tokens';
import { Home } from '../home/Home';
import { ME } from '../test/fakeAuth';
import {
  answeringAround,
  madeUpGround,
  madeUpLayers,
  madeUpLists,
  madeUpMonths,
  madeUpNearSites,
  madeUpPipes,
  madeUpWell,
  madeUpWells,
} from '../test/around';
import {
  answering,
  answeringActivity,
  answeringSites,
  madeUpActivity,
  madeUpLandSales,
  madeUpParcel,
} from '../test/landSales';
import { Conditions, Reach } from './Access';
import { columnOf, rightsOver } from './ground';
import { Offered } from './RightsGeology';

vi.mock('../wells/useToday', () => ({ useToday: () => '2027-01-04' }));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

const ParcelHome = ({
  sales = answering(),
  askAround = answeringAround(),
  activity = madeUpActivity(),
  shown = true,
}) => (
  <Home
    me={ME('a')}
    shown={shown}
    askSales={sales}
    askActivity={answeringActivity(activity)}
    askSites={answeringSites()}
    askAround={askAround}
    onSignOut={vi.fn()}
    mapboxToken={null}
  />
);
const open = async (
  id: string,
  askAround: AskAround = answeringAround(),
  part?: string,
  activity = madeUpActivity(),
) => {
  window.location.hash = `#parcel/${id}`;
  render(<ParcelHome {...{ askAround, activity }} />);
  await screen.findByRole('article');
  const user = userEvent.setup();
  if (part !== undefined) await toTab(user, part);
  return user;
};
const toTab = (user: UserEvent, name: string) =>
  user.click(
    within(screen.getByRole('group', { name: 'What to show' })).getByRole('button', { name }),
  );
const box = (name: string) => within(screen.getByRole('region', { name }));
const rows = (name: string) =>
  box(name)
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.textContent);
/** The closest wells' rows, how far away left out. */
const nearest = (name = /^Nearest/) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.textContent.replace(/\d\.\d km$/, 'KM'));
/** The Overview's lines. */
const lines = (name: string) =>
  box(name)
    .getAllByRole('listitem')
    .map((r) => r.textContent);
/** What opens the notice's words, beside every part but the Overview. */
const NOTICE = 'Notice: Details';
/** Its three figures. */
const facts = () =>
  [...document.querySelectorAll('.parcel-facts > div')].map((d) =>
    [...d.children].map((c) => c.textContent.replace(/\s/g, ' ')),
  );
/** Its dates with plain spaces. */
const plainRows = (name: string) => rows(name).map((r) => r.replace(/\s/g, ' '));

// This browser stand-in moves nothing.
Element.prototype.getAnimations = () => [];

describe('a parcel’s own page (F-550)', () => {
  it('opens at its address, with what the notice says of it at the top', async () => {
    const user = await open('2');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Parcel X0002');
    expect(screen.getByText('On offer')).toBeVisible();
    expect(screen.getByText(/^In \d+ days$/)).toBeVisible();
    expect(screen.getByText('1,024.5 ha')).toBeVisible();
    await waitFor(() => {
      expect(lines('What could stop a bid')[0]).toMatch(/^AB CDThe notice’s codes/);
    });
    expect(box('Details').queryByText('Restrictions')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sale notice' })).toBeVisible();
    expect(screen.queryByText('MADE-UP TRACT TWO')).toBeNull();
    await toTab(user, 'Land');
    await user.click(screen.getByRole('button', { name: NOTICE }));
    expect(screen.getByText('MADE-UP TRACT TWO')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Map' }));
    expect(box('Parcel location').getByText(/shape is approximate/)).toBeVisible();
    // Made only when it is seen: no second map is loaded behind this page.
    expect(screen.getAllByText('The map cannot be shown: no map token.')).toHaveLength(1);
  });

  it('lists the closest producing wells, and never a rate that is not of the newest month', async () => {
    const user = await open('5', undefined, 'Wells');
    await waitFor(() => {
      expect(nearest()).toEqual([
        '01-00-000-00W0Sample EnergySample EnergyOil20.0 m³/dKM',
        '02-00-000-00W0Sample EnergySample EnergyOil10.0 m³/dKM',
        '03-00-000-00W0Sample EnergySample EnergyOil30.0 m³/dKM',
        // Its last month is not the last loaded.
        '04-00-000-00W0Northfield DemoNorthfield DemoOil– last Feb 2022KM',
        '05-00-000-00W0Sample EnergySample EnergyGas100.0 e³m³/dKM',
      ]);
    });
    // One has no settled zone, so the table is not said to be of one zone.
    expect(box('Nearest wells').getByRole('button', { name: 'View all 5 listed' })).toBeVisible();
    // The dates of what this page reads stand in the menu while it is open.
    await user.click(screen.getByRole('button', { name: 'Data dates, under review' }));
    const dates = document.querySelector('.home-dates');
    expect(dates).toHaveTextContent(/WellsNov\s4, 2026ProductionTo Oct 2026/);
    // The sites' date is the one of the list this page read, not of the home page's.
    await waitFor(() => {
      expect(dates).toHaveTextContent(/Oil, gas sitesDec\s20, 2026/);
    });
    expect(dates).toHaveTextContent('preliminary daily lists');
    window.location.hash = '#home';
    await waitFor(() => {
      expect(dates).not.toHaveTextContent('Production');
      expect(dates).not.toHaveTextContent(/Dec\s20, 2026/);
    });
  });

  it('no producing well loaded is never said to be none there, and no chart is drawn', async () => {
    await open(
      '5',
      answeringAround({ wells: () => Promise.resolve(madeUpWells({ wells: [] })) }),
      'Wells',
    );
    expect(await box('Map key').findByText('None loaded')).toBeVisible();
    expect(screen.queryByRole('region', { name: /^Nearest/ })).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('says when the rates did not load, and Try again asks for them again', async () => {
    let failing = true;
    const full = answeringAround();
    const user = await open(
      '5',
      {
        ...full,
        productions: (uwis, signal) =>
          failing ? Promise.resolve(null) : full.productions(uwis, signal),
      },
      'Wells',
    );
    const alert = await box('Nearest wells').findByRole('alert');
    expect(nearest()[1]).toMatch(/Oil– not loadedKM$/);
    failing = false;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(nearest()[1]).toMatch(/10\.0 m³\/dKM$/);
    });
  });

  it('asks for the production of the closest 24 wells and no more', async () => {
    const production = vi.fn<AskAround['production']>(() =>
      Promise.resolve(madeUpMonths('2026-08', [310, 300, 310])),
    );
    const wells = Array.from({ length: 30 }, (_, i) =>
      madeUpWell(i + 1, { surface: madeUpWell(0).surface }),
    );
    await open(
      '5',
      answeringAround({ wells: () => Promise.resolve(madeUpWells({ wells })), production }),
    );
    await waitFor(() => {
      expect(production).toHaveBeenCalledTimes(24);
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(production).toHaveBeenCalledTimes(24);
  });

  it('shows no months of two loads side by side', async () => {
    const full = answeringAround();
    await open(
      '5',
      {
        ...full,
        productions: async (uwis, signal) =>
          new Map(
            [...((await full.productions(uwis, signal)) ?? [])].map(([uwi, answer]) => [
              uwi,
              uwi.startsWith('00/01')
                ? { ...answer, source: { ...answer.source, revision: '6' } }
                : answer,
            ]),
          ),
      },
      'Wells',
    );
    expect(await box('Nearest wells').findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(nearest().every((r) => r.endsWith('– not loadedKM'))).toBe(true);
  });

  it('shows what sold and what changed near this parcel', async () => {
    const user = await open('5');
    // The newest two beside what the parcel is, then all of them.
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(2);
    await user.click(box('What changed').getByRole('button', { name: 'View all 4' }));
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(4);
    await user.click(box('What changed').getByRole('button', { name: 'Show fewer' }));
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(2);
    await user.click(box('What changed').getByRole('button', { name: 'About this list' }));
    expect(box('What changed').getByRole('tooltip')).toHaveTextContent('which are preliminary');
    await toTab(user, 'Land');
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(4);
    await waitFor(() => {
      expect(rows('Sold nearby')).toHaveLength(2);
    });
    expect(rows('Sold nearby')[0]).toMatch(
      /^Y0101– not settledBuyer not given, 256 haDec\s30, 2026600\.00\d\.\d km$/,
    );
  });

  it('lists who holds the land around it, and the same land, each with its source (F-552-4)', async () => {
    const user = await open('5', undefined, 'Land');
    await waitFor(() => {
      expect(rows('Who holds the land around it').map((r) => r.replace(/\s/g, ' '))).toEqual([
        'Mock River ResourcesAll depthsJan 1, 2028 11 monthsTouching',
      ]);
    });
    expect(
      box('Who holds the land around it').getByText(/Which zones are offered is not settled/),
    ).toBeVisible();
    expect(rows('Same land, other depths')).toHaveLength(2);
    await user.click(
      box('Who holds the land around it').getByRole('button', { name: 'Mock River Resources' }),
    );
    expect(box('Parcel location').getByRole('status')).toHaveTextContent(
      'Mock River Resources touching, agreement M0000003',
    );
    await user.click(
      box('Who holds the land around it').getByRole('button', { name: /^How they are found/ }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Who holds the land around it', level: 2 }),
    ).toBeVisible();
  });

  it('says first who holds the most and what was paid, then lists them (F-557-4)', async () => {
    const user = await open('5', undefined, 'Land');
    const figures = (name: string) =>
      [...screen.getByRole('region', { name }).querySelectorAll('.parcel-figures > div')].map((d) =>
        d.textContent.replace(/\s/g, ' '),
      );
    await waitFor(() => {
      expect(figures('Who holds the land around it')).toEqual([
        'Mock River Resources1 of 1 lease',
        'Run out within a year1 lease',
        'Touching the parcel1 lease',
      ]);
    });
    // Its zones are not settled: no price is said to be of the same.
    expect(figures('Sold nearby')).toEqual([
      'Middle price, 2 sales400.00 C$/ha',
      'With your zones, none known– C$/ha',
      'Latest, Dec 30, 2026600.00 C$/ha',
    ]);
    // A company stands behind the colour the map gives it.
    await waitFor(() => {
      expect(document.querySelector('.parcel-around tbody .holder-swatch')).toHaveStyle({
        background: HOLDER_COLOURS[0],
      });
    });
    const follows = (a: string, b: string) =>
      screen
        .getByRole('region', { name: a })
        .compareDocumentPosition(screen.getByRole('region', { name: b }));
    expect(follows('Who holds the land around it', 'Sold nearby')).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(follows('Sold nearby', 'Same land, other depths')).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // A dot does what its row does, and the arrows go between them.
    const chart = within(box('Sold nearby').getByRole('group', { name: /^Prices by the day/ }));
    const newest = chart.getByRole('button', { name: /^Y0101, .*C\$600\.00\/ha/ });
    await user.click(newest);
    expect(newest).toHaveAttribute('aria-pressed', 'true');
    expect(box('Sold nearby').getByRole('button', { name: 'Y0101' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.keyboard('{ArrowLeft}');
    expect(chart.getByRole('button', { name: /^Y0102/ })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(chart.getByRole('button', { name: /^Y0102/ })).toHaveFocus();
  });

  it('says when who holds the land is not known, and asks again', async () => {
    const held = vi.fn<AskAround['held']>(() => Promise.resolve(null));
    const user = await open('5', answeringAround({ held }), 'Land');
    const again = await box('Who holds the land around it').findByRole('button', {
      name: 'Try again',
    });
    await user.click(again);
    expect(held).toHaveBeenCalledTimes(2);
  });

  it('names the producing sites within 10 km, and never says none where none is known', async () => {
    await open('5', undefined, 'Access');
    await waitFor(() => {
      expect(rows('Plants and batteries nearby').map((r) => r.replace(/\d\.\d km$/, 'KM'))).toEqual(
        [
          'Mock Battery 1Sample EnergyOil batteryKM',
          'Mock Gas PlantCompany not givenGas plantKM',
          'Mock Battery 2Company not givenGas batteryKM',
        ],
      );
    });
    expect(box('Plants and batteries nearby').queryByText(/others may be here/)).toBeNull();
  });

  it.each([
    ['none', 'No list of sites has been loaded.'],
    [null, 'This could not be loaded.'],
    [
      madeUpNearSites({
        sites: [],
        plants: [],
        area: { west: -115, south: 54, east: -114.9, north: 54.1 },
      }),
      'The list of sites loaded does not reach all of the 10 km: others may be here.',
    ],
  ] as const)('says when the sites are not known (%#)', async (answer, words) => {
    await open('5', answeringAround({ sites: () => Promise.resolve(answer) }), 'Access');
    expect(
      await box('Plants and batteries nearby').findByText(words, { exact: false }),
    ).toBeVisible();
  });

  it('lists the nearest pipeline in use of each kind, from the edge, and draws them once one is picked (F-552-5)', async () => {
    const user = await open('5', undefined, 'Access');
    await waitFor(() => {
      expect(rows('Nearest pipelines').map((r) => r.replace(/\d\.\d km$/, 'KM'))).toEqual([
        'Gas lineSour natural gas, 219 mm, Northfield DemoOn it',
        'Oil lineNone',
        'Oil-well lineNone',
        'Water lineSalt water, size not given, company not givenOn it',
      ]);
    });
    expect(box('Nearest pipelines').getByText(/^Pipelines of Dec 18, 2026/)).toBeVisible();
    await user.click(box('Nearest pipelines').getByRole('button', { name: 'Gas line' }));
    expect(box('Parcel location').getByRole('status')).toHaveTextContent(
      'Gas line sour natural gas, 219 mm, on the parcel',
    );
    expect(box('Map key').getByRole('checkbox', { name: 'Pipelines' })).toBeChecked();
    await user.click(box('Nearest pipelines').getByRole('button', { name: /^How they are found/ }));
    const source = within(screen.getByRole('region', { name: 'Where this comes from' }));
    expect(source.getByText('X0001-1')).toBeVisible();
    expect(source.getByText(/regulator’s file of Dec 18, 2026/)).toBeVisible();
  });

  it('leads with what is closed, the nearest road and gas line, then the ground and the reserves (F-557-6)', async () => {
    const user = await open('5', undefined, 'Access');
    await waitFor(() => {
      expect(rows('Roads and cleared sites').map((r) => r.replace(/\d+\.\d km$/, 'KM'))).toEqual([
        'Road on Alberta’s mapAll-weather road, or a trail where it is dashedNoneKM',
        expect.stringMatching(
          /^Road, picture onlyNot on Alberta’s map, so it may be newer\d\.\d kmOn it$/,
        ),
        'Cleared site, no well listedA new site, a camp or storage: the picture cannot say1 site, 1.8 haOn it',
        'Cleared site with wells1 site within 5 km, with 3 wellsNoneKM',
      ]);
    });
    expect(box('Roads and cleared sites').getByText('seen on Aug 16, 2026')).toBeVisible();
    const figure = (name: string) => screen.getByText(name, { selector: 'dt' }).parentElement;
    expect(figure('Nearest road')).toHaveTextContent('Nearest roadOn it picture only');
    expect(figure('Nearest gas line')).toHaveTextContent('Nearest gas lineOn it');
    expect(rows('First Nations reserves').map((r) => r.replace(/\d+\.\d km$/, 'KM'))).toEqual([
      'Made-up Reserve 1Made-up First NationKM',
    ]);
    await user.click(box('First Nations reserves').getByRole('button', { name: /Reserve 1/ }));
    expect(box('Parcel location').getByRole('status')).toHaveTextContent('First Nations reserve,');
    await user.click(
      box('Roads and cleared sites').getByRole('button', { name: /^How they are found/ }),
    );
    expect(box('Where this comes from').getByText(/not a survey/)).toBeVisible();
  });

  it.each([
    ['none', /have not been loaded yet/, '– not known'],
    [null, /could not be loaded/, '–'],
    [madeUpGround({ squares: [], roads: [], sites: [] }), /others may be here/, '– not known'],
    [
      madeUpGround({
        squares: madeUpGround().squares.map((s) => ({ ...s, read: 0 })),
        roads: [],
        sites: [],
      }),
      /mostly farmland, or lay under cloud/,
      '– not known',
    ],
  ] satisfies [OnGround | 'none' | null, RegExp, string][])(
    'never says the ground is empty where it was not read (%#)',
    async (answer, words, road) => {
      await open('5', answeringAround({ onGround: () => Promise.resolve(answer) }), 'Access');
      const ground = box('Roads and cleared sites');
      expect(await ground.findByText(words)).toBeVisible();
      const seen = ground.queryAllByRole('row').slice(2);
      for (const row of seen) expect(row).not.toHaveTextContent('None');
      expect(box('Map key').queryByText(/^Cleared site/)).toBeNull();
      expect(screen.getByText('Nearest road').parentElement).toHaveTextContent(road);
    },
  );

  it('says “none” of the surface only when every restriction is explained (F-557-6a)', () => {
    const parcel = {
      ...madeUpParcel(5, '2027-01-13', null, null),
      land: '51806001 51806002',
      restrictions: 'A B',
    };
    const on = { all: false, land: ['51806001'], part: [] };
    const known = { code: 'A', says: 'A MADE-UP PLACE', access: null, ...on };
    const lost = { code: 'B', says: null, access: null, ...on };
    const shut = { ...known, code: 'C', access: 'SURFACE ACCESS IS NOT PERMITTED' };
    const said = (conditions: ParcelConditions['conditions']) => {
      cleanup();
      const none = { phase: 'loading', near: null } as const;
      const answer = { conditions, closed: null };
      render(
        <Reach
          {...{ parcel, ground: none, lines: none }}
          conditions={{ phase: 'ready', answer }}
        />,
      );
      return screen.getByText('No surface access').parentElement?.textContent;
    };
    expect(said([known])).toBe('No surface accessNone listed');
    expect(said([known, lost])).toMatch(/– not known/);
    expect(said([shut, lost])).toMatch(/1 of 2 sections or more$/);
    expect(said([shut])).toMatch(/1 of 2 sections$/);
  });

  it.each([
    [null, 'This could not be loaded.'],
    ['none', 'No pipelines have been loaded.'],
    [{ ...madeUpPipes(), truncated: true, lines: [] }, /a nearer one may be missing/],
    [
      { ...madeUpPipes(), lines: [], area: { west: -115, south: 54, east: -114.9, north: 54.1 } },
      /do not reach all of the 10 km/,
    ],
  ] satisfies [NearPipes | 'none' | null, string | RegExp][])(
    'never says no pipeline is there where that is not known (%#)',
    async (answer, words) => {
      await open('5', answeringAround({ pipes: () => Promise.resolve(answer) }), 'Access');
      const there = box('Nearest pipelines');
      expect(await there.findByText(words, { exact: false })).toBeVisible();
      expect(there.queryByText('None')).toBeNull();
    },
  );

  it('says what each condition means and how much it covers, or that it is not known', () => {
    const restricted = {
      ...madeUpParcel(5, '2027-01-13', 'NORTHERN', '256.0000'),
      land: '51806001 51806002',
      restrictions: 'MCK000101 MCK000201',
    };
    const answer: ParcelConditions = {
      conditions: [
        {
          code: 'MCK000101',
          says: 'ALL LAND(S) IS/ARE WITHIN A MADE-UP HABITAT AREA.',
          access: 'SURFACE ACCESS IS SUBJECT TO SPECIFIC RESTRICTIONS',
          ...{ all: true, land: [], part: [] },
        },
        {
          code: 'MCK000201',
          says: 'ALL LAND(S) IS/ARE WITHIN A MADE-UP PARK',
          access: 'SURFACE ACCESS IS NOT PERMITTED',
          ...{ all: false, land: ['51806002'], part: [] },
        },
      ],
      closed: { shape: restricted.shape, whole: true },
    };
    const page = (state: Asked<ParcelConditions>, parcel: SaleParcel = restricted) => (
      <Conditions parcel={parcel} state={state} source={null} onRetry={vi.fn()} />
    );
    const { rerender } = render(page({ phase: 'ready', answer }));
    const there = box('What the notice says about the surface');
    expect(there.getByRole('heading')).toHaveTextContent('2 conditions');
    expect(
      there
        .getAllByRole('row')
        .slice(1)
        .map((r) => r.textContent),
    ).toEqual([
      'Made-up park No surface access1 of 2 sections',
      'Made-up habitat area Access with limitsAll of it',
    ]);
    // Not loaded yet, or not read: the codes stand, and it says which.
    rerender(page({ phase: 'ready', answer: { conditions: null, closed: null } }));
    expect(there.getByText('MCK000201')).toBeVisible();
    expect(there.getByText(/is not loaded yet/)).toBeVisible();
    rerender(page({ phase: 'failed' }));
    expect(there.getByText('MCK000201')).toBeVisible();
    expect(there.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(there.queryByText(/is not loaded yet/)).toBeNull();
    rerender(page({ phase: 'loading' }, { ...restricted, restrictions: null }));
    expect(there.getByText('The notice lists no condition on this land.')).toBeVisible();
  });

  it('says when what changed is cut short, beside its count and beside an empty list', async () => {
    await open('5', undefined, undefined, madeUpActivity({ truncated: true }));
    expect(box('What changed').getByText(/^This list is not complete/)).toBeVisible();
    expect(box('What changed').getByRole('button', { name: 'View all 4 listed' })).toBeVisible();
    cleanup();
    const none = madeUpActivity({ licences: [], rigs: [], truncated: true });
    await open('2', undefined, undefined, none);
    expect(box('What changed').getByText(/^This list is not complete/)).toBeVisible();
    expect(box('What changed').getByText('Nothing in the list within 10 km.')).toBeVisible();
  });

  it('shows on the map the one row picked, and lets go of it by the row or the cross', async () => {
    const user = await open('5', undefined, 'Access');
    const label = () => box('Parcel location').getByRole('status').textContent;
    const site = await box('Plants and batteries nearby').findByRole('button', {
      name: 'Mock Battery 1',
    });
    expect(label()).toBe('');
    await user.click(site);
    expect(label()).toMatch(/^Mock Battery 1 Oil battery, \d\.\d km away$/);
    // A press anywhere on a row; the one before is let go.
    await toTab(user, 'Wells');
    const [company] = await box('Nearest wells').findAllByText('Northfield Demo');
    await user.click(company as Element);
    expect(label()).toMatch(/^04-00-000-00W0 Oil well/);
    await user.click(box('Nearest wells').getByRole('button', { name: '04-00-000-00W0' }));
    expect(label()).toBe('');
    // Another part, another map: what was picked goes (F-554).
    await toTab(user, 'Land');
    await user.click(box('Sold nearby').getByRole('button', { name: 'Y0101' }));
    expect(label()).toMatch(/^Y0101/);
    await toTab(user, 'Overview');
    expect(label()).toBe('');
    await user.click(box('What changed').getByRole('button', { name: 'View all 4' }));
    await user.click(box('What changed').getByRole('button', { name: /Y0101/ }));
    expect(label()).toMatch(/^Y0101/);
    await user.click(screen.getByRole('button', { name: 'Show the parcel only' }));
    expect(box('What changed').queryByRole('button', { pressed: true })).toBeNull();
    await user.click(box('What changed').getAllByRole('button', { pressed: false })[0] as Element);
    expect(label()).toMatch(/away$/);
  });

  it('says what is known in a line each, and each line opens its part (F-558)', async () => {
    const user = await open('5');
    await waitFor(() => {
      expect(lines('What you would get').map((r) => r.replace(/\d\.\d km/, 'KM'))).toEqual([
        '– not settledThe notice’s words could not be set against the zones here',
        '5 producing wells within 10 km4 oil and 1 gas. The middle oil well makes 20.0 m³/d',
        expect.stringMatching(/^KM to an oil batteryMock Battery 1/),
      ]);
    });
    expect(lines('What could stop a bid')).toEqual([
      'No surface condition is listedIn the sale’s notice',
      '2 agreements over this landHeld by 2 companies. Whether they reach the zones offered is not settled',
    ]);
    // Green only for what is known; the other is not settled.
    expect(
      [...document.querySelectorAll('.over-mark')].map((m) => m.className.split(' ')[1]),
    ).toEqual(['over-good', 'over-flat']);
    expect(lines('What changed')).toHaveLength(2);
    expect(screen.getByText('– needs figures typed under Value')).toBeVisible();
    expect(facts()).toEqual([
      ['Most you could pay', '– needs figures typed under Value'],
      [
        'At the price land nearby sold for',
        'C$3,276,800',
        'C$400.00/ha, the middle of 2 sales in 5 years',
      ],
      ['Bids close', 'Jan 13, 2027', 'In 9 days'],
    ]);
    for (const [name, part] of [
      ['the surface', 'Access'],
      ['who holds it', 'Land'],
      ['the zones', 'Rights and geology'],
      ['the wells nearby', 'Wells'],
      ['getting there', 'Access'],
    ] as const) {
      await user.click(screen.getByRole('button', { name: `More about ${name}, under ${part}` }));
      const chosen = screen.getByRole('button', { name: part });
      expect(chosen).toHaveAttribute('aria-pressed', 'true');
      expect(chosen).toHaveFocus();
      await toTab(user, 'Overview');
    }
  });

  it('has its own short details, and leaves the other parts theirs (F-558)', async () => {
    const user = await open('5');
    const named = () =>
      [...screen.getByRole('region', { name: 'Details' }).querySelectorAll('dt')].map(
        (d) => d.textContent,
      );
    expect(named()).toEqual(['Type', 'Size', 'Region']);
    await toTab(user, 'Land');
    expect(named()).toEqual(expect.arrayContaining(['Sale', 'Land', 'Rights', 'Source']));
    expect(document.querySelector('.parcel-facts')).toBeNull();
  });

  it('a figure has no source to open while it is not known, and is never zero', async () => {
    await open('5', {
      wells: () => Promise.resolve(null),
      production: () => Promise.resolve(null),
      productions: () => Promise.resolve(null),
      playMonths: () => Promise.resolve(null),
      sites: () => Promise.resolve('none'),
      layers: () => Promise.resolve(null),
      held: () => Promise.resolve(null),
      landMap: () => Promise.resolve(null),
      pipes: () => Promise.resolve(null),
      onGround: () => Promise.resolve(null),
      pictures: () => Promise.resolve(null),
      samples: () => Promise.resolve(null),
      conditions: () => Promise.resolve(null),
      lists: () => Promise.resolve(null),
      prices: () => Promise.resolve(null),
    });
    await waitFor(() => {
      expect(lines('What you would get')).toEqual([
        '– could not be loaded',
        '– could not be loaded',
        '– no list of sites has been loaded',
      ]);
    });
    expect(lines('What could stop a bid')[1]).toBe('– could not be loaded');
    expect(document.querySelector('.over-lines .over-flat')).not.toBeNull();
    // The map's key names no well it does not draw, and offers to ask again.
    expect(box('Map key').queryByText('Oil well')).toBeNull();
    expect(box('Map key').getByRole('alert')).toHaveTextContent('could not be loaded');
  });

  it('has its head and its parts across the page, over the map (F-558)', async () => {
    await open('5');
    const map = document.querySelector('.parcel-map');
    const parts = screen.getByRole('group', { name: 'What to show' });
    expect(
      within(parts)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Overview', 'Rights and geology', 'Wells', 'Land', 'Access', 'Value', 'Documents']);
    // Out of the strip that slides, so that they stay while a source is read.
    expect(parts.closest('.parcel-columns')).toBeNull();
    expect(screen.getByRole('link', { name: 'Rankings' })).toHaveAttribute('href', '#home');
    await toTab(userEvent.setup(), 'Land');
    expect(document.querySelector('.parcel-map')).toBe(map);
  });

  it.each([
    [{}, 'On offer', true, ['Bids close', 'Jan 13, 2027', 'In 9 days']],
    [{ saleDate: '2027-01-04' }, 'On offer', true, ['Bids close', 'Jan 4, 2027', 'Today']],
    [
      { saleDate: '2026-12-30' },
      'No result yet',
      false,
      ['Bids closed', 'Dec 30, 2026', 'No result yet'],
    ],
    [
      { saleDate: '2026-12-30', status: 'ACCEPTED', dollarsPerHectare: '300.25' },
      'Sold',
      false,
      ['Bids closed', 'Dec 30, 2026', 'Sold, total not given, C$300.25/ha', 'Buyer not given'],
    ],
    [
      { saleDate: '2026-12-30', status: 'NO OFFERS' },
      'No Offers',
      false,
      ['Bids closed', 'Dec 30, 2026', 'No Offers'],
    ],
  ])(
    'says beside its name how it stands, green only while on offer: %o',
    async (is, words, good, bids) => {
      const answer = madeUpLandSales();
      // Another parcel of the last sale has its result: that sale can be opened.
      const held = { saleDate: '2026-12-30', status: 'ACCEPTED' };
      const parcels = answer.parcels.map((p) =>
        p.id === '5' ? { ...p, ...is } : p.id === '1' ? { ...p, ...held } : p,
      );
      window.location.hash = '#parcel/5';
      render(<ParcelHome sales={answering({ ...answer, parcels })} />);
      const tag = (await screen.findByRole('heading', { level: 1 })).nextElementSibling;
      expect(tag).toHaveTextContent(words);
      expect(tag).toHaveClass(good ? 'tag-good' : 'tag-stop');
      expect(facts()[2]).toEqual(bids);
    },
  );

  it.each([false, true])(
    'a part chosen while a source is open shuts the source and keeps the focus, map across: %s',
    async (across) => {
      const user = await open('5', undefined, 'Land');
      if (across) await user.click(screen.getByRole('button', { name: 'Make the map larger' }));
      await user.click(screen.getByRole('button', { name: NOTICE }));
      await toTab(user, 'Wells');
      await waitFor(() => {
        expect(screen.queryByRole('region', { name: 'Where this comes from' })).toBeNull();
      });
      expect(document.querySelector('.parcel-aside')).toBeNull();
      const wells = screen.getByRole('button', { name: 'Wells' });
      expect(wells).toHaveFocus();
      expect(wells).toHaveAttribute('aria-pressed', 'true');
    },
  );

  it('slides a source in at the right, beside the table it is for, and gives the focus back', async () => {
    const user = await open('5', undefined, 'Land');
    const mark = await box('Sold nearby').findByRole('button', { name: /^How the zones are read/ });
    await user.click(mark);
    const source = box('Where this comes from');
    expect(source.getByRole('heading', { level: 2 })).toHaveFocus();
    // The table stays; the map has slid away, not been taken away.
    const map = document.querySelector('.parcel-map');
    expect(map).not.toBeNull();
    expect(box('Sold nearby').getByRole('button', { name: 'Y0101' })).toBeVisible();
    expect(document.querySelector('.parcel-aside')).not.toBeNull();
    // Another source takes its place.
    const before = source.getByRole('heading', { level: 2 }).textContent;
    await user.click(screen.getByRole('button', { name: NOTICE }));
    expect(source.getByRole('heading', { level: 2 })).not.toHaveTextContent(before);
    await user.click(mark);
    await user.click(screen.getByRole('button', { name: 'Close the source' }));
    const gone = () => {
      expect(document.querySelector('.parcel-aside')).toBeNull();
      expect(screen.queryByRole('region', { name: 'Where this comes from' })).toBeNull();
      // The same map all along.
      expect(document.querySelector('.parcel-map')).toBe(map);
    };
    await waitFor(gone);
    // The focus is on the mark it was opened from.
    expect(mark).toHaveFocus();
    // Escape and the mark itself close it too, and so does a row picked for the map.
    await user.click(mark);
    await user.keyboard('{Escape}');
    await waitFor(gone);
    await user.click(mark);
    await user.click(mark);
    await waitFor(gone);
    await user.click(mark);
    const row = box('Sold nearby').getByRole('button', { name: 'Y0101' });
    await user.click(row);
    await waitFor(gone);
    expect(row).toHaveFocus();
  });

  it('lays the map across the page and puts it back, the same map all along (F-553)', async () => {
    const user = await open('5');
    const map = document.querySelector('.parcel-map');
    const wide = () => screen.getByRole('article').classList.contains('parcel-wide');
    await user.click(screen.getByRole('button', { name: 'Make the map larger' }));
    expect(wide()).toBe(true);
    // The search, the alerts and the account are still over it.
    expect(screen.getByRole('search')).toBeVisible();
    // Its one name is over the map, and every part is still there to choose.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Parcel X0005');
    expect(screen.getByRole('button', { name: 'Make the map smaller' })).toHaveFocus();
    await toTab(user, 'Land');
    expect(box('Details').getByText('Sale')).toBeVisible();
    // Escape shuts a source first, then the map goes back.
    await user.click(screen.getByRole('button', { name: NOTICE }));
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Where this comes from' })).toBeNull();
    });
    expect(wide()).toBe(true);
    await user.keyboard('{Escape}');
    expect(wide()).toBe(false);
    expect(screen.getByRole('button', { name: 'Make the map larger' })).toHaveFocus();
    expect(document.querySelector('.parcel-map')).toBe(map);
    await user.click(screen.getByRole('button', { name: 'Make the map larger' }));
    await user.click(screen.getByRole('button', { name: 'Make the map smaller' }));
    expect(wide()).toBe(false);
  });

  it('keeps a source in sight while it slides out, and lets it come back halfway', async () => {
    const user = await open('5', undefined, 'Land');
    let end: () => void = () => undefined;
    const finished = new Promise<void>((done) => {
      end = done;
    });
    const strip = document.querySelector('.parcel-columns');
    if (strip === null) throw new Error('No strip');
    strip.getAnimations = () => [{ finished } as unknown as Animation];
    const mark = screen.getByRole('button', { name: NOTICE });
    await user.click(mark);
    await user.click(screen.getByRole('button', { name: 'Map' }));
    expect(strip).not.toHaveClass('parcel-aside');
    expect(screen.getByRole('region', { name: 'Where this comes from' })).toBeVisible();
    await user.click(mark);
    end();
    await finished;
    expect(strip).toHaveClass('parcel-aside');
    expect(screen.getByRole('region', { name: 'Where this comes from' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Map' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Where this comes from' })).toBeNull();
    });
  });

  it('has nothing on the Overview that slides a source in (F-558)', async () => {
    const user = await open('5');
    await screen.findByText('5 producing wells within 10 km');
    for (const part of ['What could stop a bid', 'What you would get'])
      for (const button of box(part).getAllByRole('button')) {
        const name = button.getAttribute('aria-label') ?? '';
        expect(name).toMatch(
          /^(More about .+, under|About this list|Read this in the sale notice|See where this comes from)/,
        );
      }
    await user.click(screen.getByRole('button', { name: /^More about the zones/ }));
    expect(screen.getByRole('button', { name: 'Rights and geology' })).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Zones, from the top down' })).toBeVisible();
    expect(document.querySelector('.parcel-aside, .parcel-source')).toBeNull();
  });

  it('shows the notice’s own words, with those used marked and the PDF one press away', async () => {
    const user = await open('2', undefined, 'Access');
    await user.click(
      box('What the notice says about the surface').getByRole('button', { name: /^Notice/ }),
    );
    const source = box('Where this comes from');
    expect([...document.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['AB CD']);
    expect(source.getByRole('link', { name: 'Open the PDF' })).toHaveAttribute(
      'href',
      'https://content2.energy.alberta.ca/made-up/notice.pdf',
    );
    await user.click(screen.getByRole('button', { name: NOTICE }));
    expect([...document.querySelectorAll('mark')].map((m) => m.textContent)).toEqual([
      'MADE-UP TRACT ONE',
      'MADE-UP TRACT TWO',
    ]);
  });

  it('sets the zones beside who holds them, says what it could not read, and opens each source', async () => {
    const user = await open('5', undefined, 'Rights and geology');
    const zones = 'Zones, from the top down';
    // Not settled which are offered: one message, and every zone a press away (F-566).
    expect(await box(zones).findByText('We can’t tell which zones are on offer')).toBeVisible();
    expect(box(zones).getByText(/which we can’t place among the 10 zones here\.$/)).toBeVisible();
    expect(box(zones).queryByRole('table')).toBeNull();
    await user.click(box(zones).getByRole('button', { name: 'Open the notice' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    await user.click(box(zones).getByRole('button', { name: 'Show all 10 zones' }));
    await waitFor(() => {
      expect(rows(zones)[2]).toBe(
        'Cardium300 m thick. Placeholder Petroleum– not settled1,400300Placeholder Petroleum– not known',
      );
    });
    expect(rows(zones)).toHaveLength(10);
    expect(box(zones).getByRole('button', { name: 'Hide the zones' })).toBeVisible();
    expect(facts().map((f) => f.slice(1))).toEqual([
      ['–', 'The notice names a layer we can’t place'],
      ['–', 'Not known until the zones are'],
      ['–', 'At least 5 wells produce within 10 km'],
    ]);
    const more = box('More about these rights');
    await user.click(await more.findByText('Rock samples, Duvernay'));
    expect(more.getByText('2.8% carbon, 1.0% Ro')).toBeVisible();
    expect(more.getByText('2.8%, in the middle half of all samples')).toBeVisible();
    expect(more.getByText('1.0% Ro, in the lowest quarter of all samples')).toBeVisible();
    await user.click(more.getByText('How depths were found'));
    const opened = async (name: string) => {
      await user.click(screen.getByRole('button', { name: `See where this comes from: ${name}` }));
      const dialog = screen.getByRole('dialog');
      const text = dialog.textContent;
      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      return text;
    };
    expect(await opened('the rock samples')).toMatch(/middle of 8 samples from 4 places/);
    expect(await opened('the depths')).toMatch(/Leduc3,040/);
    expect(await opened('who holds those zones')).toMatch(/M0000002/);
    // Nothing slides in on this page, and its left side is the map alone.
    expect(document.querySelector('.source-mark, .parcel-source')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Details' })).toBeNull();
    expect(document.querySelector('.parcel-main')).not.toHaveTextContent(/\bsources?\b/i);
    await user.click(screen.getByRole('button', { name: 'Data dates, under review' }));
    expect(document.querySelector('.home-dates')).toHaveTextContent(
      /Zones, depthsNov\s2, 2026Rights heldLoaded Dec\s10, 2026Rock samplesNov\s30, 2024/,
    );
  });

  it('has the zones offered alone at first, each figure with what is behind it (F-558-6)', async () => {
    const PNG = 'PETROLEUM AND NATURAL GAS';
    const parcel = madeUpParcel(5, '2027-01-13', 'NORTHERN', '256.0000', {
      tractRights: [
        `${PNG} BELOW THE BASE OF THE CARDIUM FM; TO THE BASE OF THE NORDEGG MBR; ${PNG} IN THE DUVERNAY FM`,
      ],
    });
    const wells = madeUpWells({
      rectangle: true,
      area: { west: -125, south: 45, east: -100, north: 65 },
      wells: [1, 2, 3].map((id) =>
        madeUpWell(id, { poolName: id === 3 ? 'VIKING B' : 'DUVERNAY A' }),
      ),
    });
    window.location.hash = '#parcel/5';
    render(
      <ParcelHome
        sales={answering(madeUpLandSales({ parcels: [parcel] }))}
        askAround={answeringAround({ wells: () => Promise.resolve(wells) })}
      />,
    );
    await screen.findByRole('article');
    const user = userEvent.setup();
    await toTab(user, 'Rights and geology');
    await waitFor(() => {
      expect(facts().map((f) => f.slice(1))).toEqual([
        ['4 of 10', 'The Nikanassin / Fernie only in part'],
        ['Nobody listed', 'In any of the 4'],
        ['3 producing', 'Within 10 km. Duvernay 2, Viking 1'],
      ]);
    });
    const table = box('Zones, from the top down');
    const names = () =>
      table.getAllByRole('rowheader').map((r) => r.querySelector('button')?.textContent);
    const few = ['Bow Island / Viking', 'Spirit River', 'Nikanassin / Fernie', 'Duvernay / Muskwa'];
    expect(names()).toEqual(few);
    const picked = () =>
      table.queryAllByRole('button', { pressed: true }).map((b) => b.textContent);
    expect(picked()).toEqual(['Duvernay / Muskwa']);

    // The table chooses what the map shows; there is no second list of zones.
    expect(box('Map key').queryByRole('combobox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show the zones not offered' }));
    await user.click(box('Zones, from the top down').getByRole('button', { name: 'Leduc' }));
    const shown = () => box('Map key').getByRole('heading').textContent;
    expect(shown()).toMatch(/^Who holds the Leduc/);
    expect(picked()).toEqual(['Leduc']);
    expect(names()).toHaveLength(10);
    // Kept while another part is read.
    await toTab(user, 'Wells');
    await toTab(user, 'Rights and geology');
    expect(box('Zones, from the top down').getByRole('button', { name: 'Leduc' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Left out again, the map goes back to one that is offered.
    await user.click(screen.getByRole('button', { name: 'Show only the zones offered' }));
    expect(
      box('Zones, from the top down').getByRole('button', { pressed: true }),
    ).toHaveTextContent('Duvernay / Muskwa');
    expect(shown()).toMatch(/^Who holds the Duvernay/);
    await user.click(screen.getByRole('button', { name: 'Show the zones not offered' }));
    expect(box('Zones, from the top down').getAllByRole('rowheader')).toHaveLength(10);

    // By keyboard: its steps, Escape, then its rows, and the focus goes back.
    const count = screen.getByRole('button', {
      name: '2 in the Duvernay, see how it was worked out',
    });
    act(() => {
      count.focus();
    });
    const pop = screen.getByRole('group', { name: 'How it was worked out' });
    expect(pop).toHaveTextContent('2 wells in this zone');
    expect(pop).toHaveTextContent('In the Duvernay2');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'How it was worked out' })).toBeNull();
    await user.keyboard('{Enter}');
    const dialog = screen.getByRole('dialog', { name: '2 wells in this zone' });
    expect(within(dialog).getAllByRole('row')).toHaveLength(3);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(count).toHaveFocus();

    await user.click(screen.getByText('Rights as the notice writes them'));
    expect(screen.getByText('2 clauses')).toBeVisible();
    expect(
      screen.getByText(
        'Petroleum and natural gas below the base of the Cardium Fm to the base of the Nordegg Mbr',
      ),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Read this in the sale notice: the zones offered' }),
    );
    expect(screen.getByRole('dialog', { name: /^Sale notice/ })).toBeVisible();
  });

  it('keeps a long list short: folds opened, chosen from and shut again (F-566)', async () => {
    const parcel = madeUpParcel(5, '2027-01-13', 'NORTHERN', '256.0000', {
      tractRights: ['PETROLEUM AND NATURAL GAS BELOW THE TOP OF THE CARDIUM FM; TO BASEMENT'],
    });
    const pools = ['DUVERNAY A', 'DUVERNAY A', 'VIKING B', 'VIKING B', 'LEDUC C', 'LEDUC C'];
    const wells = madeUpWells({
      rectangle: true,
      area: { west: -125, south: 45, east: -100, north: 65 },
      // A fifth zone with wells is in a fold, which says so.
      wells: [...pools, 'CARDIUM D', 'CARDIUM D', 'SPIRIT RIVER E'].map((poolName, i) =>
        madeUpWell(i + 1, { poolName }),
      ),
    });
    window.location.hash = '#parcel/5';
    render(
      <ParcelHome
        sales={answering(madeUpLandSales({ parcels: [parcel] }))}
        askAround={answeringAround({ wells: () => Promise.resolve(wells) })}
      />,
    );
    await screen.findByRole('article');
    const user = userEvent.setup();
    await toTab(user, 'Rights and geology');
    const table = box('Zones, from the top down');
    const names = () =>
      table.getAllByRole('rowheader').map((r) => r.querySelector('button')?.textContent);
    const short = [
      ...['Cardium', 'Bow Island / Viking', '3 more zones', 'Duvernay / Muskwa', 'Leduc'],
    ];
    await waitFor(() => {
      expect(names()).toEqual(short);
    });
    expect(table.getByText(/on offer/i, { selector: '.zone-sum' })).toHaveTextContent(
      /^(?:On offer within )?[\d,]+ to [\d,]+ m(?: on offer)?\. Wells nearby produce from 5 of the 7 zones\.$/,
    );
    expect(facts()[0]?.slice(1)).toEqual(['7 of 10', 'Everything below the top of the Cardium']);
    expect(facts()[2]?.[1]).toBe('9 producing');
    const fold = table.getByRole('button', { name: '3 more zones' });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    await user.click(table.getByRole('button', { name: /^1 in 3 zones, see how/ }));
    expect(screen.getByRole('dialog', { name: '1 well in these 3 zones' })).toBeVisible();
    await user.keyboard('{Escape}');

    await user.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(names()).toHaveLength(8);
    await user.click(table.getByRole('button', { name: 'Spirit River' }));
    expect(table.getByRole('button', { pressed: true })).toHaveTextContent('Spirit River');
    // Shut over the zone chosen, the map goes back to the one it opened on.
    await user.click(fold);
    expect(names()).toEqual(short);
    expect(table.getByRole('button', { pressed: true })).toHaveTextContent('Duvernay / Muskwa');
    expect(fold).toHaveFocus();
    // One chosen in a fold is still in view when the page is come back to.
    await user.click(fold);
    await user.click(table.getByRole('button', { name: 'Spirit River' }));
    await toTab(user, 'Wells');
    await toTab(user, 'Rights and geology');
    expect(
      box('Zones, from the top down').getByRole('button', { name: 'Spirit River' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Show the zones not offered' }));
    expect(box('Zones, from the top down').getAllByRole('rowheader')).toHaveLength(11);
  });

  it('says of each zone whether it is offered, a check beside those that are', () => {
    const zone = 'PETROLEUM AND NATURAL GAS IN THE DUVERNAY FM';
    const parcel = madeUpParcel(5, '2027-01-13', null, null, { zone });
    const column = columnOf(parcel, madeUpLayers(parcel.shape[0]?.[0]?.[0] ?? [0, 0]));
    const list = column ? rightsOver(parcel, column, null, null).rows : [];
    render(
      <>
        {list.slice(-3).map((row) => (
          <p key={row.zone}>
            <Offered row={row} />
          </p>
        ))}
      </>,
    );
    expect([...document.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'Yes',
      'No',
      'No',
    ]);
    expect(document.querySelectorAll('svg')).toHaveLength(1);
  });

  it('where the ground is not modelled it says so, and still lists who holds rights over it', async () => {
    const samples = vi.fn<AskAround['samples']>(() => Promise.resolve(null));
    const user = await open(
      '5',
      answeringAround({
        layers: () => Promise.resolve(madeUpLayers([0, 0], { cells: 0, zones: [] })),
        samples,
      }),
    );
    // The samples are asked for only once the part is opened.
    expect(samples).not.toHaveBeenCalled();
    await toTab(user, 'Rights and geology');
    expect(
      await box('Zones, from the top down').findByText(
        /model of the ground is not loaded for this land/,
      ),
    ).toBeVisible();
    expect(facts().map((f) => f[1])).toEqual(['– not known', '– not settled', '– not known']);
    expect(rows('Rights held now').map((r) => r.replace(/\s/g, ' '))).toEqual([
      'Placeholder PetroleumSurface to CardiumAllMay 1, 2029',
      'Northfield DemoP&NG in the Leduc FmAbout 50%No end date',
    ]);
    samples.mockResolvedValue({ date: null, play: 'Duvernay', samples: [] });
    const more = box('More about these rights');
    await user.click(await more.findByText('Rock samples'));
    await user.click(await more.findByRole('button', { name: 'Try again' }));
    // Still open, as it was.
    expect(await more.findByText(/^Too few samples/)).toBeVisible();
  });

  it('lists the documents behind it, each opening what was used, and the date of each record (F-552-9)', async () => {
    const user = await open('5', undefined, 'Documents');
    await waitFor(() => {
      expect(plainRows('Documents behind this page')).toEqual([
        'Sale notice, Sale Jan 13, 2027This parcelIts zones, depths and limitsSale Jan 13, 2027PDF: Sale notice, Sale Jan 13, 2027',
        'Oil par price, Nov 2026The oil price and the royaltyNov 2026',
        'Sale results, Sale Dec 30, 20261 parcel sold nearbySale Dec 30, 2026PDF: Sale results, Sale Dec 30, 2026',
        'Sale results, Sale May 1, 20241 parcel sold nearbySale May 1, 2024',
      ]);
    });
    await waitFor(() => {
      expect(plainRows('Records behind this page').join()).not.toContain('…');
    });
    const records = plainRows('Records behind this page');
    expect(records).toContain('Well listRegulatorNov 4, 20262 months');
    expect(records).toContain('Monthly productionRegulatorOct 20262 months');
    expect(records).toContain('Crown agreementsProvinceLoaded Dec 10, 202625 days');
    expect(records).toContain('PipelinesRegulatorDec 18, 202617 days');
    expect(records.filter((r) => r.includes('Preliminary'))).toHaveLength(2);
    const mark = box('Documents behind this page').getByRole('button', { name: /Dec\s30, 2026$/ });
    await user.click(mark);
    const source = within(screen.getByRole('region', { name: 'Where this comes from' }));
    expect(source.getByText('Y0101')).toBeVisible();
    expect(source.getByText('C$600.00/ha')).toBeVisible();
    expect(source.queryByText('Y0102')).toBeNull();
    expect(source.getByRole('link', { name: 'Open the PDF' })).toHaveAttribute(
      'href',
      'https://content2.energy.alberta.ca/made-up/results.pdf',
    );
    expect(mark).toHaveAttribute('aria-pressed', 'true');
    await user.click(mark);
    expect(mark).toHaveFocus();
    // The document itself opens without what was used of it.
    const pdf = box('Documents behind this page').getByRole('link', { name: /Dec\s30, 2026$/ });
    pdf.addEventListener('click', (e) => {
      e.preventDefault();
    });
    await user.click(pdf);
    expect(mark).toHaveAttribute('aria-pressed', 'false');
    // A group's name goes to its part.
    await user.click(box('Records behind this page').getByRole('button', { name: 'Land' }));
    expect(screen.getByRole('button', { name: 'Land' })).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'Records behind this page' })).toBeNull();
  });

  it('says which records could not be loaded, and asks for those again (F-552-9)', async () => {
    const held = vi.fn(() => Promise.resolve(null));
    const pipes = vi.fn(() => Promise.resolve('none' as const));
    const user = await open('5', answeringAround({ held, pipes }), 'Documents');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(plainRows('Records behind this page').join()).toContain('Pipelines');
    await waitFor(() => {
      expect(held).toHaveBeenCalledTimes(2);
      expect(plainRows('Records behind this page')).toContain(
        'Crown agreementsProvince– could not be loaded–',
      );
    });
    expect(pipes).toHaveBeenCalledTimes(1);
    expect(plainRows('Records behind this page')).toContain('PipelinesRegulator– none loaded–');
  });

  it('is saved to My list in this browser, and taken off again', async () => {
    const user = await open('5');
    await user.click(screen.getByRole('button', { name: 'Save to My list' }));
    expect(screen.getByText('Saved to My list, in this browser.')).toBeVisible();
    expect(localStorage.length).toBe(1);
    await user.click(screen.getByRole('button', { name: 'On My list' }));
    expect(screen.getByRole('button', { name: 'Save to My list' })).toBeVisible();
  });

  it('folds the details, and lists every change where they stand', async () => {
    const { licences } = madeUpActivity();
    const more = [1, 2, 3].flatMap((n) =>
      licences.slice(0, 1).map((l) => ({
        ...l,
        licenceNumber: `Y${String(n)}`,
        company: `Mock ${String(n)} Oil`,
      })),
    );
    const activity = madeUpActivity({ licences: [...licences, ...more] });
    const user = await open('5', undefined, 'Land', activity);
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(box('Details').queryByText('Region')).toBeNull();
    // No tab of their own (the owner, 2026-12-30).
    expect(screen.queryByRole('button', { name: 'Activity' })).toBeNull();
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(5);
    await user.click(box('What changed').getByRole('button', { name: 'View all' }));
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(7);
    await user.click(box('What changed').getByRole('button', { name: 'Show fewer' }));
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(5);
    // Under Details, beside every part, and it folds as Details does.
    await toTab(user, 'Land');
    await user.click(box('What changed').getByRole('button', { name: /Mock 2 Oil/ }));
    expect(document.querySelector('.parcel-shown')).toHaveTextContent(/^Mock 2 Oil/);
    const fold = box('What changed').getByRole('button', { name: /^What changed since Dec\s5$/ });
    await user.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(box('What changed').queryByRole('listitem')).toBeNull();
    expect(box('What changed').queryByRole('button', { name: 'View all' })).toBeNull();
  });

  it('stops asking when it is left, and an address of no parcel says so', async () => {
    let stopped: AbortSignal | undefined;
    await open(
      '5',
      answeringAround({
        wells: (_box, signal) => {
          stopped = signal;
          return new Promise(() => undefined);
        },
      }),
    );
    // The page is drawn a moment before it asks.
    await waitFor(() => {
      expect(stopped?.aborted).toBe(false);
    });
    window.location.hash = '#parcel/999';
    expect(await screen.findByText(/^This parcel is not in a coming sale/)).toBeVisible();
    await waitFor(() => {
      expect(stopped?.aborted).toBe(true);
    });
  });

  it('shows the six closest wells, and every one in the box', async () => {
    const wells = Array.from({ length: 8 }, (_, i) => madeUpWell(i));
    const user = await open(
      '5',
      answeringAround({ wells: () => Promise.resolve(madeUpWells({ wells })) }),
      'Wells',
    );
    await waitFor(() => {
      expect(nearest()).toHaveLength(6);
    });
    await user.click(box('Nearest wells').getByRole('button', { name: 'View all 8 listed' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Producing wells within 10 km' }));
    expect(dialog.getAllByRole('row')).toHaveLength(9);
  });

  it('lists the wells on their way, the closest first, and the gaps in the lists', async () => {
    const user = await open('5', undefined, 'Wells');
    await waitFor(() => {
      expect(plainRows('Wells on the way').map((r) => r.replace(/\d\.\d km$/, 'KM'))).toEqual([
        'N000002Placeholder PetroleumPlaceholder PetroleumLicensedJan 3, 2027KM',
        'N000001Placeholder PetroleumPlaceholder PetroleumDrilling startedJan 2, 2027KM',
      ]);
    });
    const way = box('Wells on the way');
    expect(way.getByText('Drilling started')).toHaveAttribute(
      'title',
      'A rig was listed at it, and may have left since',
    );
    await user.hover(way.getByRole('button', { name: 'About this table' }));
    expect(way.getByText(/^Within 10 km, not producing yet/).textContent.replace(/\s/g, ' ')).toBe(
      'Within 10 km, not producing yet. From the regulator’s lists, which are preliminary. No drilling list is held for Nov 2 to 15 or Nov 21 to Jan 1. A drilled well is known only where its zone’s wells are loaded.',
    );
    // Nothing there to press but what explains it: no well is found on the map from here.
    expect(way.getAllByRole('button')).toHaveLength(1);
  });

  it('shows three wells on their way until all are asked for, and says what it may lack', async () => {
    const [one] = madeUpLists().licences;
    if (!one) throw new Error('no licence');
    const licences = Array.from({ length: 5 }, (_, i) => ({
      ...one,
      licenceNumber: `N00010${String(i)}`,
    }));
    const lists = () =>
      Promise.resolve(madeUpLists({ licences, rigs: [], unplaced: 2, truncated: true }));
    const user = await open('5', answeringAround({ lists }), 'Wells');
    const way = box('Wells on the way');
    await user.click(await way.findByRole('button', { name: 'View all 5 listed' }));
    expect(rows('Wells on the way')).toHaveLength(5);
    await user.click(way.getByRole('button', { name: 'Show fewer' }));
    expect(rows('Wells on the way')).toHaveLength(3);
    expect(way.getByText('Not every well could be listed.')).toBeVisible();
    await user.hover(way.getByRole('button', { name: 'About this table' }));
    expect(way.getByText(/2 rows of the lists give no place, and may be here\./)).toBeVisible();
  });

  it('says when the daily lists could not be loaded, and asks again', async () => {
    const lists = vi
      .fn<AskAround['lists']>(() => Promise.resolve(madeUpLists({ licences: [], rigs: [] })))
      .mockResolvedValueOnce(null);
    const user = await open('5', answeringAround({ lists }));
    expect(lists).not.toHaveBeenCalled();
    await toTab(user, 'Wells');
    await user.click(await box('Wells on the way').findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^No well on its way is in the lists loaded/)).toBeVisible();
    expect(lists).toHaveBeenCalledTimes(2);
    expect(nearest()).toHaveLength(5);
  });

  it('stays as it was while the map is in front', async () => {
    const user = await open('5', undefined, 'Land');
    await user.click(screen.getByRole('button', { name: NOTICE }));
    window.location.hash = '#map';
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('region', { name: 'Where this comes from' })).toBeVisible();
  });
});

describe('the Overview’s pop-ups and boxes (F-558-3)', () => {
  const WORKED = 'C$3,276,800, see how it was worked out';
  const ZONES = 'Read this in the sale notice: the zones';
  const popup = (name: string) => screen.queryByRole('group', { name });
  const HOW = 'How it was worked out';

  it('says how a figure was worked out while the pointer is on it', async () => {
    const user = await open('5');
    const figure = await screen.findByRole('button', { name: WORKED });
    await user.hover(figure);
    // Passing over does not open it.
    expect(popup(HOW)).toBeNull();
    const pop = within(await screen.findByRole('group', { name: HOW }));
    expect(pop.getAllByRole('definition').at(-1)).toHaveTextContent('C$3,276,800');
    // The pointer goes onto it, and off it.
    fireEvent.pointerOut(figure, {
      pointerType: 'mouse',
      relatedTarget: pop.getByRole('button', { name: 'See every row' }),
    });
    expect(popup(HOW)).not.toBeNull();
    await user.hover(screen.getByRole('heading', { level: 1 }));
    expect(popup(HOW)).toBeNull();
  });

  it('opens it by keyboard, and Escape shuts only it', async () => {
    const user = await open('5');
    await user.click(screen.getByRole('button', { name: 'Make the map larger' }));
    const figure = await screen.findByRole('button', { name: WORKED });
    act(() => {
      figure.focus();
    });
    await user.tab();
    expect(screen.getByRole('button', { name: 'See every row' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(popup(HOW)).toBeNull();
    expect(figure).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Make the map smaller' })).toBeVisible();
  });

  it('opens every row over the page, the export not ready, and gives the focus back', async () => {
    const user = await open('5');
    await user.click(screen.getByRole('button', { name: 'Make the map larger' }));
    const figure = await screen.findByRole('button', { name: WORKED });
    await user.click(figure);
    const dialog = screen.getByRole('dialog', { name: 'Land sold nearby' });
    const inside = within(dialog);
    expect(inside.getByRole('button', { name: 'Close' })).toHaveFocus();
    expect(inside.getAllByRole('definition').at(-1)).toHaveTextContent('C$3,276,800');
    expect(inside.getAllByRole('row').length).toBeGreaterThan(1);
    const excel = inside.getByRole('button', { name: 'Export to Excel' });
    expect(excel).toHaveAttribute('aria-disabled', 'true');
    expect(excel).toHaveAccessibleDescription('Not ready yet');
    await user.click(excel);
    expect(dialog).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(figure).toHaveFocus();
    expect(popup(HOW)).toBeNull();
    // The map across the page is left as it was.
    expect(screen.getByRole('button', { name: 'Make the map smaller' })).toBeVisible();
    expect(document.querySelector('.parcel-aside, .parcel-source')).toBeNull();
  });

  it('opens from the pop-up too, and a press beside the box shuts it', async () => {
    const user = await open('5');
    const figure = await screen.findByRole('button', { name: WORKED });
    act(() => {
      figure.focus();
    });
    await user.click(screen.getByRole('button', { name: 'See every row' }));
    expect(popup(HOW)).toBeNull();
    await user.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(figure).toHaveFocus();
  });

  it('shows the notice’s words at the chain, on a page said not to be the real one', async () => {
    const user = await open('2');
    const chain = await screen.findByRole('button', { name: ZONES });
    act(() => {
      chain.focus();
    });
    const pop = within(screen.getByRole('group', { name: 'Where this comes from' }));
    expect([...document.querySelectorAll('.pop mark')].map((m) => m.textContent)).toEqual([
      'MADE-UP TRACT ONE',
      'MADE-UP TRACT TWO',
    ]);
    expect(pop.getByText(/Page 00, parcel X0002/)).toBeVisible();
    expect(pop.getByRole('button', { name: 'Not the real page' })).toHaveAccessibleDescription(
      'Stand-in: the real page number is not loaded yet',
    );
    await user.click(pop.getByRole('button', { name: 'Open page 00' }));
    const dialog = within(screen.getByRole('dialog', { name: /^Sale notice, Jan.13,.2027$/ }));
    expect(dialog.getByRole('link', { name: 'Download PDF' })).toHaveAttribute(
      'href',
      'https://content2.energy.alberta.ca/made-up/notice.pdf',
    );
    expect(dialog.getByRole('button', { name: 'MADE-UP TRACT ONE' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // What was read marks its words.
    const read = within(dialog.getByRole('region', { name: 'What we read here' }));
    await user.click(read.getAllByRole('button')[1] ?? document.body);
    expect(dialog.getByRole('button', { name: 'MADE-UP TRACT TWO' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(dialog.getByRole('button', { name: 'Close' }));
    expect(chain).toHaveFocus();
  });

  it('keeps the surface marked when what its codes mean comes in with the notice open', async () => {
    let answer: (said: ParcelConditions) => void = () => undefined;
    const conditions = () =>
      new Promise<ParcelConditions>((done) => {
        answer = done;
      });
    const user = await open('2', answeringAround({ conditions }));
    await user.click(
      screen.getByRole('button', { name: 'Read this in the sale notice: the surface' }),
    );
    const marked = () =>
      within(screen.getByRole('dialog'))
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent);
    expect(marked()[0]).toBe('AB CD');
    const [says, land] = ['A MADE-UP PLACE', { all: true, land: [], part: [] }];
    await act(async () => {
      answer({
        conditions: [
          {
            ...land,
            says,
            code: 'AB',
            access: 'SURFACE ACCESS IS SUBJECT TO SPECIFIC RESTRICTIONS',
          },
          { ...land, says, code: 'CD', access: 'SURFACE ACCESS IS NOT PERMITTED' },
        ],
        closed: null,
      });
      await Promise.resolve();
    });
    // The hardest of them, as the page's line has it, in the words and in what was read.
    await waitFor(() => {
      expect(marked()).toEqual([
        'CD A MADE-UP PLACE SURFACE ACCESS IS NOT PERMITTED',
        'No surface accessAll of the parcel’s land',
      ]);
    });
    // One chosen by the person stays.
    await user.click(screen.getByRole('button', { name: 'MADE-UP TRACT ONE' }));
    expect(marked()[0]).toBe('MADE-UP TRACT ONE');
  });

  it('has every row behind who holds it, the wells and the sites at their chains', async () => {
    const user = await open('5');
    await screen.findByText('5 producing wells within 10 km');
    const chainOf = (about: string) =>
      screen.findByRole('button', { name: `See where this comes from: ${about}` });
    for (const [about, title, day, rows] of [
      ['who holds it', 'Agreements over this land', 'loaded Dec 10, 2026', 2],
      ['the wells nearby', 'Producing wells nearby', 'list of wells of Nov 4, 2026', 5],
      ['getting there', 'Batteries and plants nearby', 'list of facilities of Dec 20, 2026', 3],
    ] as const) {
      const chain = await chainOf(about);
      act(() => {
        chain.focus();
      });
      const pop = screen.getByRole('group', { name: 'Where this comes from' });
      expect(pop.textContent.replaceAll('\u00a0', ' ')).toContain(day);
      await user.click(chain);
      const dialog = within(screen.getByRole('dialog', { name: title }));
      expect(dialog.getAllByRole('row')).toHaveLength(rows + 1);
      await user.keyboard('{Escape}');
      expect(chain).toHaveFocus();
    }
  });

  it('has no chain at a line that is not known', async () => {
    const failed = () => Promise.resolve(null);
    await open('5', answeringAround({ wells: failed, sites: failed, held: failed }));
    await waitFor(() => {
      expect(screen.getAllByText('– could not be loaded').length).toBeGreaterThan(2);
    });
    expect(screen.queryByRole('button', { name: /^See where this comes from/ })).toBeNull();
  });

  it('never writes words of its own into the notice where no condition is listed', async () => {
    const seen: (string | null)[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      seen.push(this.textContent);
    });
    const user = await open('5');
    await user.click(
      screen.getByRole('button', { name: 'Read this in the sale notice: the surface' }),
    );
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual([
      'Surface conditionsNone listed with this parcel',
    ]);
    expect(dialog.getByRole('region', { name: 'The notice’s words' })).not.toHaveTextContent(
      /None listed|condition/,
    );
    // Brought into view beside the words, however long the list.
    expect(seen).toEqual(['Surface conditionsNone listed with this parcel']);
  });

  it('opens the notice from the header on every part, and goes when the map is in front', async () => {
    window.location.hash = '#parcel/2';
    const { rerender } = render(<ParcelHome />);
    const user = userEvent.setup();
    await screen.findByRole('article');
    await toTab(user, 'Wells');
    await user.click(screen.getByRole('button', { name: 'Sale notice' }));
    expect(screen.getByRole('dialog')).toBeVisible();
    rerender(<ParcelHome shown={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the map of each part (F-554)', () => {
  const key = () => box('Map key');

  it('has its key under it on Overview and Wells, and over it on the others (F-558)', async () => {
    const landMap = vi.fn<AskAround['landMap']>((...of) => answeringAround().landMap(...of));
    const pipes = vi.fn<AskAround['pipes']>((...of) => answeringAround().pipes(...of));
    const user = await open('5', answeringAround({ landMap, pipes }));
    expect(await key().findByText('Oil well')).toBeVisible();
    expect(key().getByText('Gas well')).toBeVisible();
    expect(key().queryByText('No surface access')).toBeNull();
    expect(document.querySelector('.parcel-map .under-key, .map-key')).toBeNull();
    expect(key().queryByRole('button')).toBeNull();
    // Nothing of a map's own is asked for before it is on show.
    expect(landMap).not.toHaveBeenCalled();

    await toTab(user, 'Land');
    expect(await key().findByText('Placeholder Petroleum')).toBeVisible();
    expect(key().getByRole('button', { name: 'Who holds the land' })).toBeVisible();
    expect(key().getByText(/^Any depth, within 10 km/)).toHaveTextContent(
      'Leases loaded Dec 10, 2026',
    );

    await toTab(user, 'Wells');
    // The notice's words are not placed: no zone is compared, and every well is grey.
    expect(
      (await key().findByText('Well whose zone is not settled')).closest('li'),
    ).toHaveTextContent(/settled5$/);
    expect(key().getByRole('heading')).toHaveTextContent('Producing wells within 10 km');
    expect(document.querySelector('.map-key')).toBeNull();

    await toTab(user, 'Access');
    expect(key().getByText(/not a right to use it/)).toBeVisible();
    // The page lists the nearest; the map draws none until it is ticked.
    expect(pipes).toHaveBeenCalledOnce();
    expect(key().queryByText('Gas')).toBeNull();
    await user.click(key().getByRole('checkbox', { name: 'Pipelines' }));
    expect(await key().findByText('Gas')).toBeVisible();
    expect(key().getByText(/not a right/)).toHaveTextContent('Pipelines as of Dec 18, 2026');
    await toTab(user, 'Value');
    expect(screen.queryByRole('region', { name: 'Map key' })).toBeNull();
    expect(landMap).toHaveBeenCalledOnce();
  });

  it('draws the land with no surface access, says when not all of it, and shows the words (F-555)', async () => {
    const conditions = vi.fn<AskAround['conditions']>(() =>
      Promise.resolve({
        conditions: [
          {
            code: 'AB',
            says: 'ALL LAND(S) IS/ARE WITHIN A MADE-UP PARK',
            access: 'SURFACE ACCESS IS NOT PERMITTED',
            ...{ all: true, land: [], part: [] },
          },
          { code: 'CD', says: null, access: null, all: false, land: [], part: [] },
        ],
        closed: { shape: madeUpParcel(2, '2027-01-13', null, null).shape, whole: false },
      }),
    );
    const user = await open('2', answeringAround({ conditions }));
    const said = await screen.findByText('No surface access');
    expect(said.closest('.under-key')).not.toBeNull();
    expect(key().getByText(/^More of the parcel has no surface access/)).toBeVisible();
    expect(lines('What could stop a bid')[0]).toBe(
      'No surface access on all of it1 condition whose effect on the surface is not known',
    );
    expect(document.querySelector('.over-mark')).toHaveClass('over-bad');
    await toTab(user, 'Access');
    expect(conditions.mock.calls[0]?.[0]).toMatchObject({ contractNo: 'X0002' });
    expect(key().getByText('No surface access')).toBeVisible();
    expect(key().getByText(/More of the parcel has no surface access/)).toBeVisible();
    await user.click(
      box('What the notice says about the surface').getByRole('button', { name: /^Notice/ }),
    );
    const source = box('Where this comes from');
    expect(source.getByText('ALL LAND(S) IS/ARE WITHIN A MADE-UP PARK')).toBeVisible();
    expect(source.getByText('SURFACE ACCESS IS NOT PERMITTED')).toBeVisible();
    expect(source.getByText('All of the parcel’s land')).toBeVisible();
    // A parcel with no restriction asks nothing.
    cleanup();
    await open('5', answeringAround({ conditions }), 'Access');
    expect(conditions).toHaveBeenCalledOnce();
    expect(key().queryByText('No surface access')).toBeNull();
  });

  it('has under it who holds the zone chosen, its depth and its thickness (F-558-7)', async () => {
    const user = await open('5', undefined, 'Rights and geology');
    const table = await screen.findByRole('region', { name: 'Zones, from the top down' });
    expect(document.querySelector('.map-key')).toBeNull();
    expect(key().queryByRole('combobox')).toBeNull();
    const what = within(key().getByRole('group', { name: 'What the map shows' }));
    expect(what.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Rights held',
      'Depth',
      'Thickness',
    ]);
    const rows = () =>
      key()
        .queryAllByRole('listitem')
        .map((r) => r.textContent);
    const about = async () => {
      await user.hover(key().getByRole('button', { name: 'About this map' }));
      const text = key().getByRole('tooltip').textContent.replaceAll('\u00a0', ' ');
      await user.unhover(key().getByRole('button', { name: 'About this map' }));
      return text;
    };
    await waitFor(() => {
      expect(rows()[0]).toBe('Mock River Resources1');
    });
    expect(key().getByRole('heading')).toHaveTextContent('Who holds the Duvernay / Muskwa');
    expect(await about()).toBe(
      'Numbers count the leases in view. Blank land has nobody listed in this zone. Leases loaded Dec 10, 2026.',
    );

    // What lies over the parcel is told apart, with the words of the table.
    await user.click(within(table).getByRole('button', { name: 'Show all 10 zones' }));
    await user.click(within(table).getByRole('button', { name: 'Leduc' }));
    expect(rows()).toEqual(['Mock River Resources1', 'Northfield Demo (part), on this parcel']);

    await user.click(what.getByRole('button', { name: 'Depth' }));
    expect(what.getByRole('button', { name: 'Depth' })).toHaveAttribute('aria-pressed', 'true');
    expect(await key().findByText('3,040 m here')).toBeVisible();
    expect(key().getByRole('heading')).toHaveTextContent('Depth to the top of the Leduc');
    expect(await about()).toBe(
      'The survey’s regional map, not a measurement on this land. Dated Nov 2, 2026.',
    );
    await user.click(what.getByRole('button', { name: 'Thickness' }));
    expect(key().getByText('660 m here')).toBeVisible();
    expect(key().getByRole('heading')).toHaveTextContent('Thickness of the Leduc');
    // Kept while another part is read, whose own key is over its map.
    await toTab(user, 'Land');
    expect(document.querySelector('.parcel-map .map-key')).not.toBeNull();
    await toTab(user, 'Rights and geology');
    expect(key().getByText('660 m here')).toBeVisible();
  });

  it('says what it does not know: not loaded, not all loaded, or not read', async () => {
    const [held] = [await answeringAround().landMap({} as never, {} as never)];
    if (!held) throw new Error('no land');
    const land = { ...held, agreements: [], truncated: true, notCrown: null, notCrownAt: null };
    const landMap = vi.fn(() => Promise.resolve<typeof land | null>(land));
    const layers = () => Promise.resolve(madeUpLayers([0, 0], { cells: 0, zones: [] }));
    const user = await open('5', answeringAround({ landMap, layers }), 'Rights and geology');
    expect(
      await key().findByText('Some of the land in view is not loaded, and may be held.'),
    ).toBeVisible();
    expect(key().getByText('Nobody found in what could be read.')).toBeVisible();
    expect(key().getByText('Private land is not known here.')).toBeVisible();
    await user.hover(key().getByRole('button', { name: 'About this map' }));
    expect(key().getByRole('tooltip')).not.toHaveTextContent('nobody listed');
    // With no model there is no table to choose a zone in.
    await user.selectOptions(key().getByRole('combobox', { name: 'Zone' }), 'Leduc');
    expect(key().getByRole('heading')).toHaveTextContent('Who holds the Leduc');
    await user.click(key().getByRole('button', { name: 'Depth' }));
    expect(await key().findByText(/^– not known/)).toBeVisible();
  });

  it('offers to ask again for what could not be loaded, and says nobody of nothing', async () => {
    const landMap = vi.fn(() => Promise.resolve(null));
    const user = await open('5', answeringAround({ landMap }), 'Rights and geology');
    expect(await key().findByRole('alert')).toHaveTextContent('This could not be loaded.');
    expect(key().queryByText(/Nobody/)).toBeNull();
    await user.click(key().getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(landMap).toHaveBeenCalledTimes(2);
    });
  });
});

describe('a parcel’s Wells page (F-558-9)', () => {
  const OFFERED = 'BELOW THE TOP OF THE CARDIUM FM; TO BASEMENT';
  const near = { surface: madeUpWell(0).surface };
  const GAS = { fluid: 'Shale gas only' };
  const pool = (zone: string) => ({
    ...near,
    ...(zone === 'DUVERNAY' ? { poolCode: 728000, poolName: null } : { poolName: `${zone} A` }),
  });
  const wellsOf = (...of: [zone: string, n: number, extra?: object][]) =>
    of.flatMap(([zone, n, extra], z) =>
      Array.from({ length: n }, (_, i) => madeUpWell(z * 20 + i + 1, { ...pool(zone), ...extra })),
    );
  const DAYS = (month: number) => new Date(Date.UTC(2024, month + 2, 0)).getUTCDate();
  /** Each well from Feb 2024: 50 in its first month, 100 in its second, then five less each month. */
  const months = (gas: boolean) =>
    madeUpMonths(
      '2024-02',
      Array.from({ length: 20 }, (_, i) => (i === 0 ? 50 : 105 - 5 * i) * DAYS(i)),
      gas ? 'gas' : 'oil',
    );
  const line = (middle: number) => ({
    ...{ wells: 900, left: 1200 },
    months: Array.from({ length: 30 }, () => ({ wells: 900, middle })),
  });
  const asking = (wells: ReturnType<typeof madeUpWell>[], extra: Partial<AskAround> = {}) => {
    const gas = new Set(wells.filter((w) => w.fluid === GAS.fluid).map((w) => w.uwi));
    return answeringAround({
      wells: () =>
        Promise.resolve(
          madeUpWells({
            wells,
            plays: new Map([['duvernay', 'Duvernay']]),
            dates: new Map([['duvernay', '2026-11-04']]),
          }),
        ),
      productions: (uwis) =>
        Promise.resolve(new Map(uwis.map((uwi) => [uwi, months(gas.has(uwi))]))),
      playMonths: () => Promise.resolve({ revision: '5', oil: line(42), gas: line(43) }),
      ...extra,
    });
  };
  /** Opens the part for a parcel that offers some zones. */
  const wellsTab = async (askAround: AskAround, rights = OFFERED) => {
    window.location.hash = '#parcel/5';
    const sales = madeUpLandSales();
    const at = sales.parcels.findIndex((p) => p.id === '5');
    const parcel = sales.parcels[at];
    if (!parcel) throw new Error('no parcel');
    sales.parcels[at] = {
      ...parcel,
      tractRights: [`PETROLEUM AND NATURAL GAS ${rights}`],
    };
    render(<ParcelHome sales={answering(sales)} askAround={askAround} />);
    await screen.findByRole('article');
    const user = userEvent.setup();
    await toTab(user, 'Wells');
    return user;
  };
  const key = () =>
    box('Map key')
      .getAllByRole('listitem')
      .map((li) => li.textContent);
  const chart = () => box('How a well declines');

  it('says what a middle well of the zone makes, and reads each month of the chart', async () => {
    const user = await wellsTab(asking(wellsOf(['DUVERNAY', 3], ['DUVERNAY', 2, GAS])));
    await screen.findByRole('slider');
    await waitFor(() => {
      expect(facts()).toEqual([
        [
          expect.stringMatching(/^What a middle Duvernay oil well makes at its peak/),
          '100.0 m³/d',
          'In its second month, from 3 wells nearby. Across all the Duvernay, 42.0',
        ],
        ['After a year', '50.0 m³/d', 'About half its peak'],
        ['After 20 months', '10.0 m³/d', 'About an eighth of its peak'],
      ]);
    });
    expect(key()).toEqual(['Oil well3', 'Gas well2', 'Wells in other zonesNot known']);
    // Nothing of the frame's other parts stands beside them.
    expect(screen.queryByRole('region', { name: 'Details' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Zone to compare' })).toBeNull();
    expect(chart().getByText('Middle of all Duvernay')).toBeVisible();

    const slider = chart().getByRole('slider');
    act(() => {
      slider.focus();
    });
    expect(document.querySelector('.decline-box')).toBeNull();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      'Month 2, 3 wells: Best 100.0 m³/d, P50 100.0 m³/d, Weakest 100.0 m³/d, All Duvernay 42.0 m³/d. Too few wells for P10 and P90',
    );
    expect(document.querySelector('.decline-box')).toHaveTextContent('Month 2 3 wells');
    await user.keyboard('{Escape}');
    expect(document.querySelector('.decline-box')).toBeNull();

    // Two gas wells: no middle, and the page says why.
    await user.click(chart().getByRole('button', { name: 'Gas' }));
    expect(facts()).toEqual([
      [
        expect.stringMatching(/^What a middle Duvernay gas well/),
        'Not known',
        'Fewer than 3 such wells are known from their start',
      ],
    ]);
    act(() => {
      chart().getByRole('slider').focus();
    });
    await user.keyboard('{ArrowRight}');
    expect(chart().getByText('Too few wells for a middle')).toBeVisible();
    expect(chart().getByText('Rates are in e³m³/d')).toBeVisible();
  });

  it('says at once that wells too old to compare cannot be drawn (F-569-5b-R1-01)', async () => {
    const wells = wellsOf(['DUVERNAY', 3, { spudDate: '2015-01-01' }]);
    const answer = madeUpWells({
      ...{ wells, near: [], plays: new Map([['duvernay', 'Duvernay']]) },
      dates: new Map([['duvernay', '2026-11-04']]),
    });
    await wellsTab(asking(wells, { wells: () => Promise.resolve(answer) }));
    expect(await chart().findByText(/^None of the 3 oil wells here can be drawn/)).toBeVisible();
    await waitFor(() => {
      expect(facts()).toEqual([
        [
          expect.stringMatching(/^What a middle Duvernay oil well makes at its peak/),
          'Not known',
          'Fewer than 3 such wells are known from their start',
        ],
      ]);
    });
    // Their latest rates are listed all the same (F-575).
    await waitFor(() => {
      expect(nearest()[0]).toMatch(/Oil– last Sep 2025KM$/);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the page’s dates take in the rates only listed, were the closest’s not read (F-575-R1-03)', async () => {
    const wells = wellsOf(['DUVERNAY', 3, { spudDate: '2015-01-01' }]);
    const answer = madeUpWells({ wells, near: [] });
    const user = await wellsTab(
      asking(wells, {
        wells: () => Promise.resolve(answer),
        production: () => Promise.resolve(null),
      }),
    );
    await waitFor(() => {
      expect(nearest()[0]).toMatch(/Oil– last Sep 2025KM$/);
    });
    await user.click(screen.getByRole('button', { name: 'Data dates, under review' }));
    expect(document.querySelector('.home-dates')).toHaveTextContent('ProductionTo Oct 2026');
  });

  it('with rates that could not be read and no chart of them, Try again stands at the table (F-575)', async () => {
    const wells = wellsOf(['DUVERNAY', 3, { spudDate: '2015-01-01' }]);
    const answer = madeUpWells({ wells, near: [] });
    const productions = vi.fn(() => Promise.resolve(null));
    const user = await wellsTab(
      asking(wells, { wells: () => Promise.resolve(answer), productions }),
    );
    const again = await box('Nearest Duvernay wells').findByRole('button', { name: 'Try again' });
    expect(chart().getByText(/^None of the 3 oil wells here can be drawn/)).toBeVisible();
    await user.click(again);
    expect(productions).toHaveBeenCalledTimes(2);
  });

  it('names the unit of its scale with one well drawn, and no play beside it', async () => {
    await wellsTab(asking(wellsOf(['VIKING', 1])));
    await screen.findByRole('slider');
    expect(chart().getByText('Rates are in m³/d')).toBeVisible();
    expect(chart().queryByText(/^Middle/)).toBeNull();
  });

  it('gives P10 and P90 from ten wells on', async () => {
    const user = await wellsTab(asking(wellsOf(['DUVERNAY', 10])));
    const slider = await screen.findByRole('slider');
    act(() => {
      slider.focus();
    });
    await user.keyboard('{ArrowRight}');
    expect(slider.getAttribute('aria-valuetext')).toMatch(
      /^Month 1, 10 wells: P10 50\.0 m³\/d, P50 50\.0 m³\/d, P90 50\.0 m³\/d/,
    );
    expect(chart().queryByRole('group', { name: 'Oil or gas' })).toBeNull();
  });

  it('switches between the zones, and has the ones past two in a menu', async () => {
    const productions = vi.fn<AskAround['productions']>((uwis) =>
      Promise.resolve(new Map(uwis.map((uwi) => [uwi, months(false)]))),
    );
    const playMonths = vi.fn<AskAround['playMonths']>(() => Promise.resolve(null));
    const wells = wellsOf(['DUVERNAY', 6], ['VIKING', 5], ['CARDIUM', 4], ['LEDUC', 3]);
    const user = await wellsTab(asking(wells, { productions, playMonths }));
    const zones = within(await screen.findByRole('group', { name: 'Zone to compare' }));
    expect(zones.getAllByRole('button').map((b) => b.textContent)).toEqual([
      ...['Duvernay', 'Viking', '2 more'],
    ]);
    expect(zones.getByRole('button', { name: 'Duvernay' })).toHaveAttribute('aria-pressed', 'true');
    await screen.findByRole('slider');
    expect(playMonths).toHaveBeenCalledOnce();

    await user.click(zones.getByRole('button', { name: 'Viking' }));
    await waitFor(() => {
      expect(facts()[0]?.[0]).toMatch(/^What a middle Viking oil well/);
    });
    expect(key()[0]).toMatch(/^Oil well/);
    expect(box('Map key').getByRole('heading')).toHaveTextContent(
      'Producing Viking wells within 10 km',
    );
    // It is no play loaded whole: there is no line of it, and none is asked for.
    await screen.findByRole('slider');
    expect(chart().queryByText(/^Middle of all/)).toBeNull();
    expect(playMonths).toHaveBeenCalledOnce();

    await user.click(zones.getByRole('button', { name: '2 more' }));
    await user.keyboard('{Escape}');
    expect(zones.queryByText('Producing wells within 10 km')).toBeNull();
    await user.click(zones.getByRole('button', { name: '2 more' }));
    await user.click(zones.getByRole('button', { name: /^Leduc/ }));
    const more = zones.getAllByRole('button')[2];
    expect(more).toHaveTextContent('Leduc');
    expect(more).toHaveAttribute('aria-pressed', 'true');
    expect(more).toHaveFocus();
    await screen.findByRole('slider');
    // Kept: nothing is asked for again.
    const asked = productions.mock.calls.length;
    expect(asked).toBe(3);
    await user.click(zones.getByRole('button', { name: 'Duvernay' }));
    expect(screen.getByRole('slider')).toBeVisible();
    expect(productions).toHaveBeenCalledTimes(asked);
  });

  it('lists the closest wells of the zone, and every one of them in a box', async () => {
    const user = await wellsTab(
      asking(wellsOf(['DUVERNAY', 7], ['VIKING', 2], ['DUVERNAY', 1, { statusClass: 'inactive' }])),
    );
    await waitFor(() => {
      expect(nearest(/^Nearest Duvernay wells$/)[0]).toMatch(/^01-.*Oil– last Sep 2025KM$/);
    });
    const table = box('Nearest Duvernay wells');
    expect(rows('Nearest Duvernay wells')).toHaveLength(6);
    await user.hover(table.getByRole('button', { name: 'About this table' }));
    expect(
      table.getByText('Choose a well to find it on the map. The rate is for October 2026.'),
    ).toBeVisible();
    await user.click(table.getByRole('button', { name: '02-00-000-00W0' }));
    expect(box('Parcel location').getByRole('status')).toHaveTextContent(
      /^02-00-000-00W0 Oil well/,
    );
    await user.click(table.getByRole('button', { name: 'View all 7' }));
    const dialog = screen.getByRole('dialog', { name: 'Producing Duvernay wells within 10 km' });
    expect(dialog).toHaveTextContent(
      /Counted from the well list of Nov\s4, 2026 and production to Oct 2026/,
    );
    expect(dialog).toHaveTextContent('Wells loaded within 10 km10');
    expect(dialog).toHaveTextContent('Of them listed as producing9');
    expect(dialog).toHaveTextContent('Of those in the Duvernay7');
    expect(within(dialog).getAllByRole('row')).toHaveLength(8);
    await user.keyboard('{Escape}');
    // Another zone: its own wells, and the one picked is let go.
    await user.click(screen.getByRole('button', { name: 'Viking' }));
    expect(box('Nearest Viking wells').getAllByRole('row')).toHaveLength(3);
    expect(box('Parcel location').getByRole('status')).toHaveTextContent('');
  });

  it('lists the wells that mix zones apart, three at first, each found on the map (F-569-5c)', async () => {
    const mixed = { poolName: 'COMMINGLED POOL 001', pools: ['VIKING A', 'CARDIUM B'] };
    const wells = [
      ...wellsOf(['DUVERNAY', 3]),
      ...Array.from({ length: 4 }, (_, i) => madeUpWell(40 + i, { ...near, ...mixed })),
    ];
    const answer = madeUpWells({ wells, near: [{ at: near.surface, km: 30 }] });
    const user = await wellsTab(asking(wells, { wells: () => Promise.resolve(answer) }));
    const table = () => box('Wells that mix zones');
    await screen.findByRole('region', { name: 'Wells that mix zones' });
    expect(table().getAllByRole('row')).toHaveLength(4);
    expect(table().getAllByText('Cardium, Viking')).toHaveLength(3);
    const all = table().getByRole('button', { name: 'View all 4' });
    await user.click(all);
    expect(all).toHaveTextContent('Show fewer');
    expect(table().getAllByRole('row')).toHaveLength(5);
    await user.click(table().getByRole('button', { name: /^40-/ }));
    expect(box('Parcel location').getByRole('status')).toHaveTextContent(
      /^40-.* Oil well that mixes zones, .* away$/,
    );
    // It is in no figure of the zone's.
    expect(key()).toEqual([
      ...['Oil well3', 'Well that mixes zones, not compared4'],
      'All producing wells within 10 km7',
    ]);
  });

  it('with wells of two zones, neither offered, is drawn once and is still (F-575-R1-01)', async () => {
    const wells = wellsOf(['DUVERNAY', 2], ['CARDIUM', 2]);
    const answer = madeUpWells({ wells, near: [{ at: near.surface, km: 30 }] });
    // Every draw of the page asks the list of its wells for its circles.
    let draws = 0;
    const circles = answer.near;
    Object.defineProperty(answer, 'near', {
      get: () => {
        draws += 1;
        if (draws > 2000) throw new Error('drawn again and again');
        return circles;
      },
    });
    await wellsTab(asking(wells, { wells: () => Promise.resolve(answer) }), 'IN THE VIKING FM');
    await waitFor(() => {
      expect(nearest(/^Nearest wells in other zones$/)[0]).toMatch(/Oil– last Sep 2025KM$/);
    });
    const before = draws;
    await new Promise((done) => setTimeout(done, 50));
    expect(draws).toBe(before);
  });

  describe('the wells whose zone is not settled (F-576)', () => {
    const TITLE = 'Zone not settled';
    const odd = [
      ...Array.from({ length: 4 }, (_, i) =>
        madeUpWell(61 + i, { ...near, poolName: 'UPPER ZQX G3G' }),
      ),
      madeUpWell(65, { ...near, poolName: null, ...GAS }),
      // Its rank is part of the name (F-576-R1-03).
      madeUpWell(66, { ...near, poolName: 'ZQX GROUP' }),
    ];
    const wells = [...wellsOf(['DUVERNAY', 3], ['VIKING', 3]), ...odd];
    const opens = (extra: Partial<AskAround> = {}) => {
      const answer = madeUpWells({ wells, near: [{ at: near.surface, km: 30 }] });
      return wellsTab(asking(wells, { wells: () => Promise.resolve(answer), ...extra }), ALL);
    };
    const ALL = 'BELOW THE TOP OF THE CARDIUM FM; TO BASEMENT';

    it('have a table of their own with what each makes, and are in no chart', async () => {
      const productions = vi.fn((uwis: readonly string[]) =>
        Promise.resolve(new Map(uwis.map((uwi) => [uwi, months(uwi === odd[4]?.uwi)]))),
      );
      const user = await opens({ productions });
      await waitFor(() => {
        expect(rows(TITLE)[0]).toMatch(/Upper Zqx\sG3G– last Sep 2025[\d.]+ km$/);
      });
      expect(rows(TITLE)).toHaveLength(3);
      await user.click(box(TITLE).getByRole('button', { name: 'View all 6' }));
      expect(rows(TITLE)).toHaveLength(6);
      expect(rows(TITLE)[5]).toMatch(/Zqx Group– last Sep 2025/);
      expect(rows(TITLE).join()).toMatch(/– not given– last Sep 2025/);
      await user.hover(box(TITLE).getByRole('button', { name: 'About this table' }));
      expect(box(TITLE).getByText(/whichever zone it is from.*for October 2026\.$/)).toBeVisible();
      await user.click(box(TITLE).getByRole('button', { name: '61-00-000-00W0' }));
      expect(box('Parcel location').getByRole('status')).toHaveTextContent(/Oil well/);
      expect(facts()[0]?.[2]).toMatch(/from 3 wells nearby/);
      // Another zone asks for its own alone: theirs are kept.
      const mine = () =>
        productions.mock.calls.filter(([uwis]) => uwis.includes(odd[0]?.uwi ?? '')).length;
      expect(mine()).toBe(1);
      await user.click(screen.getByRole('button', { name: 'Duvernay' }));
      await waitFor(() => {
        expect(nearest(/^Nearest Duvernay wells$/)[0]).toMatch(/Oil– last Sep 2025/);
      });
      expect(mine()).toBe(1);
      expect(rows(TITLE)[0]).toMatch(/– last Sep 2025/);
    });

    it('refused, or of another load than the other table, offer Try again there alone (F-576-D1-01)', async () => {
      const of = (revision: string) => {
        const { source, ...rest } = months(false);
        return { ...rest, source: { ...source, revision } };
      };
      for (const other of [null, '9']) {
        const productions = vi.fn((uwis: readonly string[]) => {
          const theirs = uwis.includes(odd[0]?.uwi ?? '');
          if (theirs && other === null) return Promise.resolve(null);
          const answer = of(theirs && other !== null ? other : '5');
          return Promise.resolve(new Map(uwis.map((uwi) => [uwi, answer])));
        });
        // The closest wells' own are not read: only the two tables can tell.
        await opens({ productions, production: () => Promise.resolve(null) });
        expect(await box(TITLE).findByRole('button', { name: 'Try again' })).toBeVisible();
        expect(rows(TITLE)[0]).toMatch(/– not loaded/);
        await waitFor(() => {
          expect(nearest(/^Nearest Viking wells$/)[0]).toMatch(/– last Sep 2025/);
        });
        cleanup();
      }
    });
  });

  it('with only another zone’s wells loaded, has no chart and says so', async () => {
    const user = await wellsTab(asking(wellsOf(['DUVERNAY', 4])), 'IN THE VIKING FM');
    await waitFor(() => {
      expect(facts()).toEqual([
        [
          expect.stringMatching(/^What a middle Viking well makes here/),
          'Not known',
          'No Viking wells are loaded yet',
        ],
        ['Producing within 10 km', 'At least 4', 'All in the Duvernay, which is not offered here'],
      ]);
    });
    expect(key()).toEqual(['Duvernay well, not offered here4', 'Wells in other zonesNot known']);
    // What was found is listed all the same, and said to be no guide.
    await waitFor(() => {
      expect(nearest(/^Nearest Duvernay wells$/)[0]).toMatch(/Oil– last Sep 2025KM$/);
    });
    await user.hover(
      box('Nearest Duvernay wells').getByRole('button', { name: 'About this table' }),
    );
    expect(
      box('Nearest Duvernay wells').getByText(
        'The Duvernay is not offered here, so these wells are not a guide to what this land could make. Choose a well to find it on the map. The rate is for October 2026.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('a production that could not be loaded is said, and Try again asks for it', async () => {
    let failing = true;
    const wells = wellsOf(['DUVERNAY', 3]);
    const full = asking(wells);
    const user = await wellsTab({
      ...full,
      productions: (uwis, signal) =>
        failing ? Promise.resolve(null) : full.productions(uwis, signal),
    });
    await screen.findByRole('region', { name: 'How a well declines' });
    const alert = await chart().findByRole('alert');
    expect(facts()[0]?.[1]).toBe('– could not be loaded');
    failing = false;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('slider')).toBeVisible();
    expect(facts()[0]?.[1]).toBe('100.0 m³/d');
  });

  it('the middle of the play failing leaves the wells here, and says so', async () => {
    await wellsTab(asking(wellsOf(['DUVERNAY', 3]), { playMonths: () => Promise.resolve(null) }));
    await screen.findByRole('region', { name: 'How a well declines' });
    expect(await chart().findByRole('alert')).toHaveTextContent(
      'The middle of all Duvernay could not be loaded.',
    );
    expect(chart().getByRole('slider')).toBeVisible();
    expect(facts()[0]?.[2]).toBe('In its second month, from 3 wells nearby');
  });

  it('dates the production by the wells compared, whatever the closest say', async () => {
    const user = await wellsTab(
      asking(wellsOf(['DUVERNAY', 3]), { production: () => Promise.resolve(null) }),
    );
    await screen.findByRole('slider');
    await user.click(screen.getByRole('button', { name: 'Data dates, under review' }));
    expect(document.querySelector('.home-dates')).toHaveTextContent('ProductionTo Oct 2026');
  });
});
