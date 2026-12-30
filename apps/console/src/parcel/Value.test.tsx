import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { AskAround } from '../api/around';
import type { SaleParcel } from '../api/landSales';
import type { Me } from '../api/me';
import { Home } from '../home/Home';
import {
  answeringAround,
  madeUpPrices,
  madeUpWell,
  madeUpWells,
  madeUpYears,
} from '../test/around';
import { ME } from '../test/fakeAuth';
import {
  answering,
  answeringActivity,
  answeringSites,
  JAN_13,
  madeUpLandSales,
  madeUpParcel,
} from '../test/landSales';

vi.mock('../wells/useToday', () => ({ useToday: () => '2027-01-04' }));
// Made-up figures in place of the companies' own.
vi.mock('./slides', () => {
  const slide = {
    ...{ company: 'Sample Energy', deck: 'Slides of a made-up day', page: 4 },
    ...{ href: 'https://example.test/slides.pdf', words: ['A MADE-UP LINE'] },
  };
  return {
    DUVERNAY_FIGURES: {
      well: { value: '10', slide },
      running: { value: '10', slide },
      land: { sections: 10, wells: 10, value: '256', slide },
    },
    BESIDE: { company: 'Mock River', well: '9.0', paidIn: '1.5', slide },
  };
});

Element.prototype.getAnimations = () => [];
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

const RATES = [
  [40, 20, 15],
  [60, 30, 22.5],
  [80, 40, 30],
];
const around = (extra: Partial<AskAround> = {}) =>
  answeringAround({
    wells: () =>
      Promise.resolve(
        madeUpWells({
          wells: RATES.map((_, i) =>
            madeUpWell(i + 1, { poolName: 'DUVERNAY A', spudDate: '2022-06-01' }),
          ),
        }),
      ),
    production: (uwi) => Promise.resolve(madeUpYears(RATES[Number(uwi.slice(3, 5)) - 1] ?? [])),
    ...extra,
  });

const open = async (parcel: Partial<SaleParcel> = {}, ask = around()) => {
  window.location.hash = '#parcel/5';
  const own = madeUpParcel(5, JAN_13, 'NORTHERN', '512.0000', {
    zone: 'PETROLEUM AND NATURAL GAS IN THE DUVERNAY FM(D9)',
    ...parcel,
  });
  render(
    <Home
      me={ME('a') as Me}
      shown
      askSales={answering(madeUpLandSales({ parcels: [own] }))}
      askActivity={answeringActivity()}
      askSites={answeringSites()}
      askAround={ask}
      onSignOut={vi.fn()}
      mapboxToken={null}
    />,
  );
  await screen.findByRole('article');
  const user = userEvent.setup();
  await user.click(
    within(screen.getByRole('group', { name: 'What to show' })).getByRole('button', {
      name: 'Value',
    }),
  );
  return user;
};
const box = (name: string) => within(screen.getByRole('region', { name }));
const answer = () =>
  box('What the parcel could be worth')
    .getAllByRole('row')
    .slice(1)
    .map((r) =>
      within(r)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    );
const field = (name: string) => box('Your figures').getByRole('textbox', { name });

it('works out what could be paid from figures that each have a source', async () => {
  const user = await open();
  await waitFor(() => {
    expect(answer()[0]).toEqual(['314 bbl/d', '377 bbl/d', '440 bbl/d']);
  });
  expect(answer()[3]).toEqual(['2.0', '2.0', '2.0']);
  expect(answer()[4]?.every((c) => /^C\$[\d.]+ million$/.test(c))).toBe(true);
  expect(field('Oil price')).toHaveValue('80.00');
  expect(field('Fall in the second year')).toHaveValue('50');
  expect(field('Fall each year after')).toHaveValue('25');
  expect(field('Extra road, pad and pipe')).toHaveValue('');
  await user.click(
    box('Your figures').getByRole('button', { name: 'Company slides, p. 4: Cost of one well' }),
  );
  expect(box('Where this comes from').getByText('A MADE-UP LINE')).toBeVisible();
  expect(box('Where this comes from').getByRole('link', { name: 'Open the PDF' })).toHaveAttribute(
    'href',
    'https://example.test/slides.pdf',
  );
  await user.click(screen.getByRole('button', { name: 'Worked out: Most you could pay' }));
  expect(box('Where this comes from').getByText('512 ha, 256 ha each')).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^Price bulletin, Nov 2026/ }));
  expect(box('Where this comes from').getByText('C$503.18/m³')).toBeVisible();
  expect(box('Does it look right?').getByText('1.5 years')).toBeVisible();
});

it('follows a figure typed over, keeps it across the parts, and puts it back', async () => {
  const user = await open();
  await waitFor(() => {
    expect(answer()[4]?.[1]).toMatch(/million$/);
  });
  const before = answer()[4]?.[1];
  await user.clear(field('Cost of one well'));
  expect(box('What the parcel could be worth').getByRole('status')).toHaveTextContent(
    'A figure below is empty, so nothing can be worked out yet: cost of one well.',
  );
  expect(answer()[4]).toEqual(['–', '–', '–']);
  expect(screen.queryByRole('region', { name: 'Where the money goes' })).toBeNull();
  await user.type(field('Cost of one well'), '90');
  expect(answer()[4]).toEqual(['Nothing', 'Nothing', 'Nothing']);
  expect(answer()[2]?.[1]).toBe('Not in 12 years');
  expect(box('Where the money goes').getByText('Short by')).toBeVisible();
  const tabs = within(screen.getByRole('group', { name: 'What to show' }));
  await user.click(tabs.getByRole('button', { name: 'Overview' }));
  expect(screen.getByText('Nothing in the middle case, with your figures')).toBeVisible();
  await user.click(tabs.getByRole('button', { name: 'Value' }));
  expect(field('Cost of one well')).toHaveValue('90');
  await user.click(box('Your figures').getByRole('button', { name: 'Put them back' }));
  expect(field('Cost of one well')).toHaveValue('10');
  expect(answer()[4]?.[1]).toBe(before);
});

it('draws what moves the answer to the side it goes, also when each barrel is sold at a loss', async () => {
  const user = await open();
  await waitFor(() => {
    expect(answer()[4]?.[1]).toMatch(/million$/);
  });
  const oil = () => {
    const row = box('What moves the answer').getByText('First-year oil').parentElement;
    return ['.value-bad', '.value-good'].map((q) => {
      const { left = '', width = '' } = row?.querySelector<HTMLElement>(q)?.style ?? {};
      return { left: parseFloat(left), width: parseFloat(width) };
    });
  };
  const [bad, good] = oil();
  expect((bad?.left ?? 0) + (bad?.width ?? 0)).toBeCloseTo(50);
  expect(good?.left).toBe(50);
  await user.clear(field('Running cost'));
  await user.type(field('Running cost'), '100');
  // A stronger well then loses more.
  const [weaker, stronger] = oil();
  expect(weaker?.left).toBe(50);
  expect(weaker?.width).toBeGreaterThan(1);
  expect(stronger?.width).toBeGreaterThan(1);
  expect((stronger?.left ?? 0) + (stronger?.width ?? 0)).toBeCloseTo(50);
});

it('starts blank for other zones, and works from what is typed', async () => {
  const user = await open({ zone: 'PETROLEUM AND NATURAL GAS IN THE VIKING FM(D5)' });
  await waitFor(() => {
    expect(box('What the parcel could be worth').getByRole('status')).toHaveTextContent(
      'first-year oil, middle well, fall in the second year, fall each year after, cost of one well, running cost, land for each well.',
    );
  });
  expect(screen.queryByRole('region', { name: 'Does it look right?' })).toBeNull();
  for (const [name, value] of [
    ['First-year oil, middle well', '400'],
    ['Fall in the second year', '50'],
    ['Fall each year after', '25'],
    ['Cost of one well', '4'],
    ['Running cost', '20'],
    ['Land for each well', '1024'],
  ] as const)
    await user.type(field(name), value);
  expect(answer()[4]?.[1]).toMatch(/^C\$/);
  expect(answer()[4]?.[0]).toBe('–');
  expect(screen.getByText(/^Less than one whole well fits/)).toBeVisible();
  expect(screen.getByText(/^Low and High need 3 nearby wells/)).toBeVisible();
});

it('says what could not be loaded, and asks again', async () => {
  const prices = vi.fn<AskAround['prices']>().mockResolvedValueOnce(null);
  prices.mockImplementation(() => answeringAround().prices(new AbortController().signal));
  const user = await open({}, around({ prices }));
  expect(
    await screen.findByText(/^Some of what this starts from could not be loaded/),
  ).toBeVisible();
  expect(field('Oil price')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => {
    expect(field('Oil price')).toHaveValue('80.00');
  });
});

it('says when nearby wells could not be loaded, and asks again', async () => {
  let down = true;
  const all = around();
  const user = await open(
    {},
    around({
      production: (uwi, signal) =>
        down && uwi.startsWith('00/03') ? Promise.resolve(null) : all.production(uwi, signal),
    }),
  );
  expect(
    await screen.findByText(/^The production of 1 nearby well could not be loaded/),
  ).toBeVisible();
  expect(box('Your figures').getAllByText('– not every well could be loaded')).toHaveLength(3);
  expect(screen.queryByText('– too few wells nearby')).toBeNull();
  down = false;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => {
    expect(field('First-year oil, middle well')).toHaveValue('377');
  });
  expect(screen.queryByText(/could not be loaded/)).toBeNull();
});

it('shows the day an older price was last read, wherever the price is', async () => {
  const { months } = madeUpPrices();
  const kept = months.map((m) => ({ ...m, keptFrom: '2026-12-01' }));
  const user = await open({}, around({ prices: () => Promise.resolve({ months: kept }) }));
  expect(
    await box('Your figures').findByText(
      /^The oil price of Nov 2026 was last read on Dec\s1, 2026/,
    ),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^Price bulletin, Nov 2026/ }));
  expect(box('Where this comes from').getByText(/last read on Dec\s1, 2026/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Data dates, under review' }));
  expect(document.querySelector('.home-dates')).toHaveTextContent(
    /Oil priceNov 2026, last read Dec\s1, 2026/,
  );
  // A price typed over is the person's own.
  await user.type(field('Oil price'), '1');
  expect(box('Your figures').queryByText(/was last read/)).toBeNull();
});

it('does not wait for ever for a parcel with no shape', async () => {
  await open({ shape: [] });
  await waitFor(() => {
    expect(box('What the parcel could be worth').getByRole('status')).toHaveTextContent(
      /^A figure below is empty/,
    );
  });
  expect(screen.getAllByText('– no shape to look around')).toHaveLength(3);
});
