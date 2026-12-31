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
/** What the page shows of a figure: its value with its unit. */
const figure = (name: string) =>
  box('Your figures').getByText(name).nextElementSibling?.textContent.trim();
const PANEL = 'Change your figures';
const edit = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(box('Your figures').getByRole('button', { name: 'Edit' }));
  return box(PANEL);
};
const field = (name: string) => box(PANEL).getByRole('textbox', { name });
const type = async (user: ReturnType<typeof userEvent.setup>, name: string, value: string) => {
  await user.clear(field(name));
  await user.type(field(name), value);
};

it('works out what could be paid from standard figures, each with a source and none to fill in', async () => {
  const user = await open();
  await waitFor(() => {
    expect(answer()[0]).toEqual(['314', '377', '440']);
  });
  expect(answer()[3]?.every((c) => /^[\d.]+$/.test(c))).toBe(true);
  expect(box('What the parcel could be worth').getByText('2.00')).toBeVisible();
  expect(screen.queryByText('Needs land beside it')).toBeNull();
  expect(box('Your figures').queryByRole('textbox')).toBeNull();
  expect(figure('Oil price')).toBe('80.00 C$/bbl');
  expect(figure('Fall in year two')).toBe('50 %');
  expect(figure('Fall each year after')).toBe('25 % a year');
  expect(figure('Extra costs')).toBe('–');
  await user.click(
    box('Your figures').getByRole('button', { name: 'Company slides, p. 4: Cost of one well' }),
  );
  expect(box('Where this comes from').getByText('A MADE-UP LINE')).toBeVisible();
  expect(box('Where this comes from').getByRole('link', { name: 'Open the PDF' })).toHaveAttribute(
    'href',
    'https://example.test/slides.pdf',
  );
  await user.click(
    screen.getByRole('button', { name: 'How it is worked out: Most you could pay' }),
  );
  expect(box('Where this comes from').getByText('512 ha, 256 ha each')).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^Price bulletin, Nov 2026/ }));
  expect(box('Where this comes from').getByText('C$503.18/m³')).toBeVisible();
  expect(box('Does it look right?').getByText('1.5')).toBeVisible();
});

/** The page with its answer worked out, and what it then says could be paid. */
const worked = async () => {
  const user = await open();
  await waitFor(() => {
    expect(answer()[3]?.[1]).toMatch(/^[\d.]+$/);
  });
  return { user, before: answer()[3] };
};
/** A cost so high that nothing could be paid, saved. */
const saveCost = async (user: ReturnType<typeof userEvent.setup>) => {
  await edit(user);
  await type(user, 'Cost of one well', '90');
  await user.click(box(PANEL).getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('region', { name: PANEL })).toBeNull();
  });
};

// Three short tests, not one: a slow computer ran out of time on the one (F-557-8b).
it('changes nothing until it is saved, and keeps what was typed while a source is read', async () => {
  const { user, before } = await worked();
  await edit(user);
  expect(field('Cost of one well')).toHaveValue('10');
  await type(user, 'Cost of one well', '90');
  expect(box(PANEL).getByRole('status')).toHaveTextContent(/million Nothing$/);
  expect(answer()[3]).toEqual(before);
  // Read a source and come back: what was typed is still there.
  await user.click(screen.getByRole('button', { name: /^Price bulletin, Nov 2026/ }));
  expect(screen.queryByRole('region', { name: PANEL })).toBeNull();
  await edit(user);
  expect(field('Cost of one well')).toHaveValue('90');
  await user.click(box(PANEL).getByRole('button', { name: 'Cancel' }));
  expect(answer()[3]).toEqual(before);
  await edit(user);
  expect(field('Cost of one well')).toHaveValue('10');
});

it('works from a figure once it is saved, and says it is the person’s own', async () => {
  const { user } = await worked();
  await saveCost(user);
  expect(box('Your figures').getByRole('button', { name: 'Edit' })).toHaveFocus();
  expect(answer()[3]).toEqual(['Nothing', 'Nothing', 'Nothing']);
  expect(answer()[1]?.[1]).toBe('Over 12');
  expect(figure('Cost of one well')).toBe('90 C$ million');
  expect(box('Your figures').getByText('Your own figure')).toBeVisible();
  expect(box('What moves the answer').getByText(/^Nothing could be paid, even/)).toBeVisible();
  const left = box('Where the money goes').getByRole('row', { name: /^Left over/ });
  expect(left).toHaveTextContent(/–\d+%–[\d.]+$/);
});

it('keeps a saved figure across the parts, and puts it back', async () => {
  const { user, before } = await worked();
  await saveCost(user);
  const tabs = within(screen.getByRole('group', { name: 'What to show' }));
  await user.click(tabs.getByRole('button', { name: 'Overview' }));
  expect(box('What it could be worth').getByText('With your figures')).toBeVisible();
  await user.click(tabs.getByRole('button', { name: 'Value' }));
  expect(figure('Cost of one well')).toBe('90 C$ million');
  await user.click(box('Your figures').getByRole('button', { name: 'Put them back' }));
  expect(figure('Cost of one well')).toBe('10 C$ million');
  expect(answer()[3]).toEqual(before);
});

it('saves no figure that is not a number, and an emptied one goes back to the standard', async () => {
  const user = await open();
  await waitFor(() => {
    expect(answer()[3]?.[1]).toMatch(/^[\d.]+$/);
  });
  const before = answer()[3];
  await edit(user);
  await type(user, 'Oil price', '6o');
  await user.click(box(PANEL).getByRole('button', { name: 'Save' }));
  expect(field('Oil price')).toHaveFocus();
  expect(field('Oil price')).toBeInvalid();
  expect(box(PANEL).getByText('Not a number it can be')).toBeVisible();
  await type(user, 'Oil price', '60');
  await user.click(box(PANEL).getByRole('button', { name: 'Put oil price back to 80.00' }));
  expect(field('Oil price')).toHaveValue('80.00');
  await user.clear(field('Oil price'));
  expect(field('Oil price')).toHaveAttribute('placeholder', '80.00');
  await user.click(box(PANEL).getByRole('button', { name: 'Save' }));
  expect(figure('Oil price')).toBe('80.00 C$/bbl');
  expect(answer()[3]).toEqual(before);
  expect(box('Your figures').queryByRole('button', { name: 'Put them back' })).toBeNull();
});

it('draws what moves the answer to the side it goes, also when each barrel is sold at a loss', async () => {
  const user = await open();
  await waitFor(() => {
    expect(answer()[3]?.[1]).toMatch(/^[\d.]+$/);
  });
  const oil = () => {
    const row = box('What moves the answer').getByText('First-year oil').parentElement;
    const [worse, better] = ['.value-worse', '.value-better'].map((q) => {
      const { left = '', width = '' } = row?.querySelector<HTMLElement>(q)?.style ?? {};
      return { from: parseFloat(left), to: parseFloat(left) + parseFloat(width) };
    });
    const now = document.querySelector<HTMLElement>('.value-now u')?.style.left ?? '';
    return { worse, better, now: parseFloat(now) };
  };
  const gain = oil();
  expect(gain.worse?.to).toBeCloseTo(gain.now);
  expect(gain.better?.from).toBeCloseTo(gain.now);
  expect(gain.better?.to).toBeGreaterThan(gain.now + 1);
  await edit(user);
  await type(user, 'Running cost', '75');
  await type(user, 'Cost of one well', '0.1');
  await user.click(box(PANEL).getByRole('button', { name: 'Save' }));
  // A stronger well then loses more.
  const loss = oil();
  expect(loss.worse?.from).toBeCloseTo(loss.now);
  expect(loss.better?.to).toBeCloseTo(loss.now);
  expect(loss.better?.from).toBeLessThan(loss.now - 1);
});

it('has no standard figures for other zones, and works from the person’s own', async () => {
  const user = await open({ zone: 'PETROLEUM AND NATURAL GAS IN THE VIKING FM(D5)' });
  await waitFor(() => {
    expect(box('What the parcel could be worth').getByRole('status')).toHaveTextContent(
      'first-year oil, fall in year two, fall each year after, cost of one well, running cost, land each well needs.',
    );
  });
  expect(screen.queryByRole('region', { name: 'Does it look right?' })).toBeNull();
  await edit(user);
  expect(box(PANEL).getAllByText('No standard figure here')).toHaveLength(6);
  for (const [name, value] of [
    ['First-year oil', '400'],
    ['Fall in year two', '50'],
    ['Fall each year after', '25'],
    ['Cost of one well', '4'],
    ['Running cost', '20'],
    ['Land each well needs', '1024'],
  ] as const)
    await user.type(field(name), value);
  await user.click(box(PANEL).getByRole('button', { name: 'Save' }));
  expect(answer()[3]?.[1]).toMatch(/^[\d.]+$/);
  expect(answer()[3]?.[0]).toBe('–');
  expect(screen.getByText('Needs land beside it')).toBeVisible();
  expect(screen.getByText(/^Weak and Strong need 3 nearby wells/)).toBeVisible();
});

it('says what could not be loaded, and asks again', async () => {
  const prices = vi.fn<AskAround['prices']>().mockResolvedValueOnce(null);
  prices.mockImplementation(() => answeringAround().prices(new AbortController().signal));
  const user = await open({}, around({ prices }));
  expect(
    await screen.findByText(/^Some of what this starts from could not be loaded/),
  ).toBeVisible();
  expect(figure('Oil price')).toBe('–');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => {
    expect(figure('Oil price')).toBe('80.00 C$/bbl');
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
    expect(figure('First-year oil')).toBe('377 bbl/d');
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
  // A price saved over it is the person's own.
  await edit(user);
  await user.type(field('Oil price'), '1');
  await user.click(box(PANEL).getByRole('button', { name: 'Save' }));
  expect(box('Your figures').queryByText(/was last read/)).toBeNull();
});

it('does not wait for ever for a parcel with no shape', async () => {
  await open({ shape: [] });
  await waitFor(() => {
    expect(box('What the parcel could be worth').getByRole('status')).toHaveTextContent(
      /^Nothing can be worked out yet/,
    );
  });
  expect(screen.getAllByText('– no shape to look around')).toHaveLength(3);
});
