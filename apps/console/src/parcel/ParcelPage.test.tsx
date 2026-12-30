import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AskAround } from '../api/around';
import type { Me } from '../api/me';
import { Home } from '../home/Home';
import { ME } from '../test/fakeAuth';
import {
  answeringAround,
  madeUpMonths,
  madeUpNearSites,
  madeUpWell,
  madeUpWells,
} from '../test/around';
import { answering, answeringActivity, answeringSites } from '../test/landSales';

vi.mock('../wells/useToday', () => ({ useToday: () => '2027-01-04' }));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

const open = async (id: string, askAround: AskAround = answeringAround()) => {
  window.location.hash = `#parcel/${id}`;
  render(
    <Home
      me={ME('a') as Me}
      shown
      askSales={answering()}
      askActivity={answeringActivity()}
      askSites={answeringSites()}
      askAround={askAround}
      onSignOut={vi.fn()}
      mapboxToken={null}
    />,
  );
  await screen.findByRole('article');
  return userEvent.setup();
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

describe('a parcel’s own page (F-550)', () => {
  it('opens at its address, with what the notice says of it at the top', async () => {
    const user = await open('2');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Parcel X0002');
    expect(screen.getByText('On offer')).toBeVisible();
    expect(screen.getByText('1,024.5 ha')).toBeVisible();
    expect(box('Details').getByText('AB CD')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Sale notice' })).toHaveAttribute(
      'href',
      'https://content2.energy.alberta.ca/made-up/notice.pdf',
    );
    expect(screen.queryByText('MADE-UP TRACT TWO')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Full wording' }));
    expect(screen.getByText('MADE-UP TRACT TWO')).toBeVisible();
    expect(box('Parcel location').getByText(/shape is approximate/)).toBeVisible();
    // Made only when it is seen: no second map is loaded behind this page.
    expect(screen.getAllByText('The map cannot be shown: no map token.')).toHaveLength(1);
  });

  it('lists the producing wells, the closest first, and never a figure it does not have', async () => {
    const user = await open('5');
    await waitFor(() => {
      expect(rows('Wells nearby').map((r) => r.replace(/\d\.\d km$/, 'KM'))).toEqual([
        '01-00-000-00W0Sample EnergyOilDemo AAug 202620.0 m³/dKM',
        '02-00-000-00W0Sample EnergyOilDemo AJul 202610.0 m³/dKM',
        '03-00-000-00W0Sample EnergyOilDemo AAug 202630.0 m³/dKM',
        // Its first month loaded need not be its first, and its last is not the last loaded.
        '04-00-000-00W0Northfield DemoOilDemo ABy Jan 2022– last Feb 2022KM',
        '05-00-000-00W0Sample EnergyGasDemoSep 2026100.0 e³m³/dKM',
      ]);
    });
    expect(box('Wells nearby').getByText('5 within 10 km')).toBeVisible();
    expect(box('Wells nearby').getByText(/^Only wells of the Demo are loaded/)).toBeVisible();
    // The dates of what this page reads stand in the menu while it is open.
    await user.click(screen.getByRole('button', { name: 'Data dates, under review' }));
    const dates = document.querySelector('.home-dates');
    expect(dates).toHaveTextContent(/WellsNov\s4, 2026ProductionTo Oct 2026/);
    // The sites' date is the one of the list this page read, not of the home page's.
    expect(dates).toHaveTextContent(/Oil, gas sitesDec\s20, 2026/);
    expect(dates).toHaveTextContent('preliminary daily lists');
    window.location.hash = '#home';
    await waitFor(() => {
      expect(dates).not.toHaveTextContent('Production');
      expect(dates).not.toHaveTextContent(/Dec\s20, 2026/);
    });
  });

  it('draws the wells by month on production, reads a month, and says which are not drawn', async () => {
    const user = await open('5');
    await toTab(user, 'Wells');
    const chart = within(
      await screen.findByRole('region', { name: 'Nearby well production decline' }),
    );
    expect(chart.getByText('First month').parentElement).toHaveTextContent('20.0 m³/d');
    expect(chart.getByText('Middle of 3 wells')).toBeVisible();
    expect(chart.getByText(/^1 more well is not drawn/)).toBeVisible();
    const months = chart.getByRole('slider');
    act(() => {
      months.focus();
    });
    expect(months).toHaveAttribute('aria-valuetext', 'Month 1, Middle 20.0 m³/d, Wells 3');
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(chart.getByText('Middle: – under 3 wells this old')).toBeVisible();
    // A well picked in the table is read too.
    await user.click(box('Wells nearby').getByRole('button', { name: '03-00-000-00W0' }));
    act(() => {
      months.focus();
    });
    expect(chart.getByText('03-00-000-00W0: 30.0 m³/d')).toBeVisible();
    await user.click(chart.getByRole('button', { name: 'Gas' }));
    expect(chart.getByText(/^One well to draw/)).toBeVisible();
    expect(screen.queryByText(/^Middle of/)).toBeNull();
  });

  it('no producing well loaded is never said to be none there, and no chart is drawn', async () => {
    await open('5', answeringAround({ wells: () => Promise.resolve(madeUpWells({ wells: [] })) }));
    expect(
      await box('Wells nearby').findByText(
        /^No producing well is loaded within 10 km\. Only wells of the Demo are loaded: others may be here\./,
      ),
    ).toBeVisible();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Who and what is nearby' })).toBeNull();
  });

  it('says which production did not load, and Try again asks for it again', async () => {
    let failing = true;
    const full = answeringAround();
    const user = await open('5', {
      ...full,
      production: (uwi, signal) =>
        failing && uwi.startsWith('00/02') ? Promise.resolve(null) : full.production(uwi, signal),
    });
    const alert = await box('Wells nearby').findByRole('alert');
    expect(alert).toHaveTextContent('The production of 1 well could not be loaded.');
    expect(rows('Wells nearby')[1]).toMatch(/– not loaded\d\.\d km$/);
    failing = false;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(rows('Wells nearby')[1]).toMatch(/10\.0 m³\/d\d\.\d km$/);
    });
  });

  it('asks for the production of the closest 24 wells and no more, and says so', async () => {
    const production = vi.fn<AskAround['production']>(() =>
      Promise.resolve(madeUpMonths('2026-08', [310, 300, 310])),
    );
    const wells = Array.from({ length: 30 }, (_, i) =>
      madeUpWell(i + 1, { surface: madeUpWell(0).surface }),
    );
    const user = await open(
      '5',
      answeringAround({ wells: () => Promise.resolve(madeUpWells({ wells })), production }),
    );
    expect(await box('Wells nearby').findByText('the closest 24 of 30 within 10 km')).toBeVisible();
    await waitFor(() => {
      expect(production).toHaveBeenCalledTimes(24);
    });
    expect(rows('Wells nearby')).toHaveLength(6);
    await user.click(box('Wells nearby').getByRole('button', { name: 'View all the wells' }));
    expect(rows('Wells nearby')).toHaveLength(24);
    expect(screen.getByRole('button', { name: 'Wells' })).toHaveFocus();
    expect(await screen.findByRole('slider')).toBeVisible();
    // The shares are of every well.
    expect(box('Who and what is nearby').getByText('30 of 30')).toBeVisible();
  });

  it('shows no months of two loads side by side', async () => {
    const full = answeringAround();
    await open('5', {
      ...full,
      production: async (uwi, signal) => {
        const answer = await full.production(uwi, signal);
        return answer && uwi.startsWith('00/01')
          ? { ...answer, source: { ...answer.source, revision: '6' } }
          : answer;
      },
    });
    expect(await box('Wells nearby').findByRole('alert')).toHaveTextContent('could not be loaded');
  });

  it('shows what sold and what changed near this parcel, and who is there', async () => {
    const user = await open('5');
    await waitFor(() => {
      expect(rows('Sold nearby')).toHaveLength(2);
    });
    expect(rows('Sold nearby')[0]).toMatch(/^Y0101Dec\s30, 2026– not given256600\.00\d\.\d km$/);
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(4);
    const shares = box('Who and what is nearby');
    expect(shares.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Sample Energy4 of 5 wells',
      'Northfield Demo1 of 5 wells',
    ]);
    await user.click(shares.getByRole('button', { name: 'Types' }));
    expect(shares.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Oil4 of 5 wells',
      'Gas1 of 5 wells',
    ]);
  });

  it('names the producing sites within 10 km, and never says none where none is known', async () => {
    await open('5');
    await waitFor(() => {
      expect(rows('Producing sites nearby').map((r) => r.replace(/\d\.\d km$/, 'KM'))).toEqual([
        'Mock Battery 1Sample EnergyOilKM',
        'Mock Battery 2– not givenGasKM',
      ]);
    });
    expect(box('Producing sites nearby').queryByText(/others may be here/)).toBeNull();
  });

  it.each([
    ['none', 'No list of sites has been loaded.'],
    [null, 'This could not be loaded.'],
    [
      madeUpNearSites({ sites: [], area: { west: -115, south: 54, east: -114.9, north: 54.1 } }),
      'The list of sites loaded does not reach all of the 10 km: others may be here.',
    ],
  ] as const)('says when the sites are not known (%#)', async (answer, words) => {
    await open('5', answeringAround({ sites: () => Promise.resolve(answer) }));
    expect(await box('Producing sites nearby').findByText(words, { exact: false })).toBeVisible();
  });

  it('shows on the map the one row picked, and lets go of it by the row or the cross', async () => {
    const user = await open('5');
    const label = () => box('Parcel location').getByRole('status').textContent;
    const site = await box('Producing sites nearby').findByRole('button', {
      name: 'Mock Battery 1',
    });
    expect(label()).toBe('');
    await user.click(site);
    expect(label()).toMatch(/^Mock Battery 1 Oil site, \d\.\d km away$/);
    // A press anywhere on a row; the one before is let go.
    await user.click(box('Wells nearby').getByText('Northfield Demo'));
    expect(label()).toMatch(/^04-00-000-00W0 Oil well/);
    expect(site).toHaveAttribute('aria-pressed', 'false');
    await user.click(box('Wells nearby').getByRole('button', { name: '04-00-000-00W0' }));
    expect(label()).toBe('');
    // A parcel sold is the same in both of its lists.
    const sold = box('Sold nearby').getByRole('button', { name: 'Y0101' });
    await user.click(sold);
    expect(box('What changed').getByRole('button', { name: /Y0101/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Show the parcel only' }));
    expect(sold).toHaveAttribute('aria-pressed', 'false');
    await user.click(box('What changed').getAllByRole('button', { pressed: false })[0] as Element);
    expect(label()).toMatch(/away$/);
  });

  it('is saved to My list in this browser, and taken off again', async () => {
    const user = await open('5');
    await user.click(screen.getByRole('button', { name: 'Save to My list' }));
    expect(screen.getByText('Saved to My list, in this browser.')).toBeVisible();
    expect(localStorage.length).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Saved to My list' }));
    expect(screen.getByRole('button', { name: 'Save to My list' })).toBeVisible();
  });

  it('folds the details, and lists every change in its own tab', async () => {
    const user = await open('5');
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.queryByText('Restrictions')).toBeNull();
    await toTab(user, 'Activity');
    expect(box('What changed').getAllByRole('listitem')).toHaveLength(4);
    expect(screen.queryByRole('region', { name: 'Wells nearby' })).toBeNull();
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
    expect(stopped?.aborted).toBe(false);
    window.location.hash = '#parcel/999';
    expect(await screen.findByText(/^This parcel is not in a coming sale/)).toBeVisible();
    expect(stopped?.aborted).toBe(true);
  });

  it('stays as it was while the map is in front', async () => {
    const user = await open('5');
    await user.click(screen.getByRole('button', { name: 'Full wording' }));
    window.location.hash = '#map';
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('button', { name: 'Hide the wording' })).toBeVisible();
  });
});
