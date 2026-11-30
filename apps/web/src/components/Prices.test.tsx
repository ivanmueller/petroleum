import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockApi } from '../test/api';
import {
  albertaDate,
  albertaTime,
  gapLabelOf,
  gapText,
  keptOf,
  loadLabel,
  monthsBetween,
  periodStart,
  pricePath,
  usePrices,
  type PricesAnswer,
} from './Prices';

// The Prices section (F-285 part 2): Alberta's royalty prices, one small chart a series, a product
// at a time. Made-up prices only.

const ORG = '00000000-0000-4000-8000-000000000001';
const GAS = 'https://www.alberta.ca/alberta-natural-gas-reference-price';
const LETTER = 'https://inform.energy.gov.ab.ca/Documents/Published/IL-2030-43.pdf';

const ANSWER: PricesAnswer = {
  load: {
    loadedAt: '2031-02-01T15:30:00.000Z',
    prices: 6,
    firstMonth: '2030-10',
    lastMonth: '2031-01',
    unread: 0,
  },
  sources: [GAS, LETTER],
  series: [
    {
      key: 'gas_reference',
      name: 'Gas reference price',
      unit: '$/GJ',
      points: [
        ['2030-10', '1.1100', 0],
        // November not published.
        ['2030-12', '3.3300', 0],
        ['2031-01', '4.4400', 0],
      ],
    },
    {
      key: 'oil_light_par',
      name: 'Light oil par price',
      unit: '$/m3',
      points: [
        ['2030-12', '0.0000', 1],
        ['2031-01', '111.1100', 1],
      ],
    },
  ],
};

function Harness() {
  const prices = usePrices(ORG, 'token');
  return (
    <div>
      {prices.section({ open: true, onToggle: () => undefined })}
      {prices.about()}
    </div>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the months of a period', () => {
  it('counts every month, across a year', () => {
    expect(monthsBetween('2030-11', '2031-02')).toEqual([
      '2030-11',
      '2030-12',
      '2031-01',
      '2031-02',
    ]);
    expect(monthsBetween('2031-02', '2031-01')).toEqual([]);
  });

  it('starts a period of years the month after the same month that many years before', () => {
    expect(periodStart('2031-01', 5)).toBe('2026-02');
    expect(periodStart('2030-12', 1)).toBe('2030-01');
    expect(periodStart('2031-01', null)).toBeNull();
  });

  it('breaks the line where a month has no price', () => {
    const path = pricePath([1, null, 3, 4], 0, 4);
    expect(path.match(/M/g)).toHaveLength(2);
    // A price of nothing is drawn on the baseline, not left out.
    expect(pricePath([0, 2], 0, 2)).toBe('M0 39L260 2');
  });
});

describe('a month with no price (F-351)', () => {
  it('says why, in the owner’s words, and none published for anything else', () => {
    expect(gapText('withdrawn', 'propane_reference')).toBe('withdrawn');
    expect(gapText('scanned', 'propane_reference')).toBe('not read (scanned sheet)');
    expect(gapText('scanned', 'oil_light_par')).toBe('not read (scanned letter)');
    expect(gapText('not-read', 'propane_reference')).toBe('not read');
    expect(gapText(undefined, 'propane_reference')).toBe('none published');
    expect(gapLabelOf('not-fetched')).toBeUndefined();
    expect(gapLabelOf(3)).toBeUndefined();
    expect(gapLabelOf('scanned')).toBe('scanned');
  });

  const SHEET = 'https://open.alberta.ca/dataset/x/resource/y/download/sheet-2031-02.pdf';
  const GAPS: PricesAnswer = {
    ...ANSWER,
    sources: [GAS, LETTER, SHEET],
    series: [
      {
        key: 'propane_reference',
        name: 'Propane reference price',
        unit: '$/m3',
        points: [
          ['2030-10', '10.0000', 2],
          ['2031-01', '40.0000', 2],
        ],
        gaps: [
          ['2030-11', 'scanned', 2],
          ['2030-12', 'withdrawn', 2],
          // The newest month not read, past the last price (F-351-D1-01).
          ['2031-02', 'not-read', 2],
          // A label the screen does not know: none published.
          ['2031-03', 'lost', 2],
        ],
      },
    ],
  };

  it('labels each gap, counts them, links their file, and runs to the newest one', async () => {
    mockApi({ [`GET /petroleum/prices?organization_id=${ORG}`]: () => Response.json(GAPS) });
    render(<Harness />);
    await userEvent.click(screen.getByRole('switch', { name: 'Prices' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Propane' }));
    const chart = screen.getByRole('img', { name: /^Propane reference price/ });
    expect(chart.getAttribute('aria-label')).toMatch(
      /to Feb 2031; .*; 2 months not read; 1 months withdrawn$/,
    );
    // The newest month is the one not read: the chart's own readout says so at first, with no
    // reason given (F-351-R1-03), not the last price.
    const readout = screen
      .getAllByText('not read')
      .filter((e) => e.className === 'text-foreground');
    expect(readout).toHaveLength(1);
    expect(screen.queryByText('$40.0000')).not.toBeInTheDocument();
    expect(
      screen.getByText(/A gap is a month with no price: none published by the province, not read/),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText('The last 12 months as a table'));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      'MonthPropane reference',
      'Feb 2031–not read',
      'Jan 203140.0000',
      'Dec 2030–withdrawn',
      'Nov 2030–not read (scanned sheet)',
      'Oct 203010.0000',
    ]);

    // Pointing at the scanned month: its readout and the province's file.
    const box = { left: 0, width: 400, top: 0, height: 40, right: 400, bottom: 40, x: 0, y: 0 };
    chart.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
    fireEvent.pointerMove(chart, { clientX: 400 / 4 });
    // The readout, beside the table's cell read aloud.
    expect(screen.getAllByText('not read (scanned sheet)').map((e) => e.className)).toEqual([
      'text-foreground',
      'sr-only',
    ]);
    expect(screen.getByRole('link', { name: 'the province’s file' })).toHaveAttribute(
      'href',
      SHEET,
    );
  });

  it('calls every gap none published for a Worker that sends no reasons', async () => {
    const old: PricesAnswer = {
      ...GAPS,
      series: GAPS.series.map((s) => ({
        key: s.key,
        name: s.name,
        unit: s.unit,
        points: s.points,
      })),
    };
    mockApi({ [`GET /petroleum/prices?organization_id=${ORG}`]: () => Response.json(old) });
    render(<Harness />);
    await userEvent.click(screen.getByRole('switch', { name: 'Prices' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Propane' }));
    const chart = screen.getByRole('img', { name: /^Propane reference price/ });
    expect(chart.getAttribute('aria-label')).toMatch(/to Jan 2031; .*; 2 months not published$/);
    expect(screen.queryByText(/^not read/)).not.toBeInTheDocument();
  });
});

describe('usePrices', () => {
  it('is off at first and asks for nothing until switched on', async () => {
    const calls = mockApi({
      [`GET /petroleum/prices?organization_id=${ORG}`]: () => Response.json(ANSWER),
    });
    render(<Harness />);
    const toggle = screen.getByRole('switch', { name: 'Prices' });
    expect(toggle).not.toBeChecked();
    expect(calls.some((c) => c.path.startsWith('/petroleum/prices'))).toBe(false);

    await userEvent.click(toggle);
    const gas = await screen.findByRole('img', { name: /^Gas reference price/ });
    // The months the province did not publish are said, and the latest price is shown as written.
    expect(gas.getAttribute('aria-label')).toMatch(/1 months not published/);
    expect(screen.getByText('$4.4400')).toBeInTheDocument();
    expect(
      screen.getByText(/Source: Government of Alberta; not the official version/),
    ).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/petroleum/prices'))).toHaveLength(1);

    // Another product: its own charts; a product with nothing published says so.
    await userEvent.click(screen.getByRole('button', { name: 'Oil' }));
    expect(screen.getByRole('img', { name: /^Light oil par price/ })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Gas reference price/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sulphur' }));
    expect(screen.getByText('No prices published for this product.')).toBeInTheDocument();

    // The table of the latest months, a month with no price as a dash.
    await userEvent.click(screen.getByRole('button', { name: 'Gas' }));
    await userEvent.click(screen.getByText('The last 12 months as a table'));
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      'MonthGas reference',
      'Jan 20314.4400',
      'Dec 20303.3300',
      // A month with no price: a dash, its reason read aloud (F-351).
      'Nov 2030–none published',
      'Oct 20301.1100',
    ]);
  });

  it('says when the prices are not loaded yet, or the database is being updated', async () => {
    mockApi({
      [`GET /petroleum/prices?organization_id=${ORG}`]: () =>
        Response.json({ load: null, sources: [], series: [] }),
    });
    render(<Harness />);
    await userEvent.click(screen.getByRole('switch', { name: 'Prices' }));
    expect(
      await screen.findByText('Not loaded yet: an admin runs Load prices (GitHub → Actions).'),
    ).toBeInTheDocument();
  });
});

// F-332-3: a price the latest load did not read is kept from an earlier read, and marked so.
describe('kept prices', () => {
  // 02:00 UTC on 2 February is 1 February in Alberta (F-332-3-D1-04).
  const KEPT_AT = '2031-02-02T02:00:00.000Z';
  const OLD_AT = '2029-03-10T18:00:00.000Z';
  const KEPT: PricesAnswer = {
    ...ANSWER,
    load: {
      loadedAt: '2031-07-02T04:30:00.000Z',
      prices: 6,
      firstMonth: '2029-01',
      lastMonth: '2031-01',
      unread: 2,
    },
    series: [
      {
        key: 'gas_reference',
        name: 'Gas reference price',
        unit: '$/GJ',
        points: [
          // Kept, outside the last 12 months (F-332-3-D1-05), and with a date not readable.
          ['2029-01', '7.7700', 0, OLD_AT],
          ['2029-02', '8.8800', 0, 'not a date'],
          ['2030-12', '3.3300', 0],
          ['2031-01', '4.4400', 0, KEPT_AT],
        ],
      },
      {
        key: 'methane_isc_par',
        name: 'Methane par price',
        unit: '$/GJ',
        points: [['2031-01', '5.5500', 1]],
      },
    ],
  };

  it('names the load, marks each kept price with its own date, and lists them all', async () => {
    mockApi({ [`GET /petroleum/prices?organization_id=${ORG}`]: () => Response.json(KEPT) });
    render(<Harness />);
    await userEvent.click(screen.getByRole('switch', { name: 'Prices' }));
    const gas = await screen.findByRole('img', { name: /^Gas reference price/ });
    expect(gas.getAttribute('aria-label')).toMatch(/; 3 months kept from an earlier load$/);
    // Each chart's own readout: the kept one with its date in Alberta, the read one unmarked.
    expect(screen.getByText('(kept, last read 2031-02-01)')).toBeInTheDocument();
    expect(screen.getAllByText(/^\(kept, last read/)).toHaveLength(1);
    expect(screen.getByText(/^Latest load: /)).toHaveTextContent(
      // No count of problems: a failure is the programmer's to hear of, not the screen's (F-351).
      'Latest load: 2031-07-01 22:30 Alberta time. A price marked kept was not among that load’s results: it is kept from an earlier read.',
    );

    // Since 1994: every kept price is listed, an old one and one with no date included.
    await userEvent.click(screen.getByRole('button', { name: 'Since 1994' }));
    await userEvent.click(screen.getByText(/^Kept prices in this period/));
    const list = screen.getByRole('list', { name: 'Kept prices in this period' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Gas reference price, Jan 2031: $4.4400 $/GJ (kept, last read 2031-02-01)',
      'Gas reference price, Feb 2029: $8.8800 $/GJ (kept)',
      'Gas reference price, Jan 2029: $7.7700 $/GJ (kept, last read 2029-03-10)',
    ]);

    // The table: a kept cell marked with a star, read aloud as kept, and the star explained.
    await userEvent.click(screen.getByText('The last 12 months as a table'));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[1]?.textContent).toBe('Jan 20314.4400* (kept)5.5500');
    expect(screen.getByText(/^\* Kept from an earlier load/)).toBeInTheDocument();
  });

  it('says nothing of kept prices when none is kept, and no problems when none', async () => {
    mockApi({ [`GET /petroleum/prices?organization_id=${ORG}`]: () => Response.json(ANSWER) });
    render(<Harness />);
    await userEvent.click(screen.getByRole('switch', { name: 'Prices' }));
    await screen.findByRole('img', { name: /^Gas reference price/ });
    expect(screen.getByText(/^Latest load:/)).toHaveTextContent(
      /^Latest load: 2031-02-01 \d\d:30 Alberta time\.$/,
    );
    expect(screen.queryByText(/^Kept prices in this period/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^\(kept/)).not.toBeInTheDocument();
    expect(screen.queryByText(/marked kept was not/)).not.toBeInTheDocument();
  });

  it('reads an Alberta date and tells a kept point', () => {
    expect(albertaDate('2030-01-02T02:00:00.000Z')).toBe('2030-01-01');
    // Two loads of one day told apart (F-332-3-D1-06, R1-02), midnight as 00.
    expect(albertaTime('2031-07-02T04:30:00.000Z')).toBe('2031-07-01 22:30 Alberta time');
    expect(albertaTime('2031-07-01T14:30:00.000Z')).toBe('2031-07-01 08:30 Alberta time');
    expect(albertaTime('2031-07-01T06:05:00.000Z')).toBe('2031-07-01 00:05 Alberta time');
    expect(albertaTime('2031-02-01')).toBeNull();
    expect(albertaDate('2030-07-02T07:00:00.000Z')).toBe('2030-07-02');
    expect(albertaDate('2030-07-02')).toBeNull();
    expect(keptOf(['2030-01', '1', 0])).toEqual({ kept: false, from: null });
    expect(keptOf(['2030-01', '1', 0, ''])).toEqual({ kept: false, from: null });
    expect(keptOf(['2030-01', '1', 0, null])).toEqual({ kept: false, from: null });
    expect(keptOf(['2030-01', '1', 0, 'x'])).toEqual({ kept: true, from: null });
  });
});

// F-332-4: the load named by its number; each series' own source for the month pointed at.
describe('the load and the sources', () => {
  const SHEET = 'https://open.alberta.ca/dataset/x/resource/y/download/rp203101.pdf';
  const BOTH: PricesAnswer = {
    load: {
      id: '12',
      loadedAt: '2031-07-02T04:30:00.000Z',
      prices: 2,
      firstMonth: '2031-01',
      lastMonth: '2031-01',
      unread: 0,
    },
    sources: [GAS, SHEET],
    series: [
      {
        key: 'gas_reference',
        name: 'Gas reference price',
        unit: '$/GJ',
        points: [['2031-01', '4.4400', 0]],
      },
      {
        key: 'methane_isc_par',
        name: 'Methane par price',
        unit: '$/GJ',
        points: [['2031-01', '5.5500', 1]],
      },
    ],
  };

  it("names the load by its number, and each series' own file for the month pointed at", async () => {
    mockApi({ [`GET /petroleum/prices?organization_id=${ORG}`]: () => Response.json(BOTH) });
    render(<Harness />);
    await userEvent.click(screen.getByRole('switch', { name: 'Prices' }));
    const gas = await screen.findByRole('img', { name: /^Gas reference price/ });
    expect(screen.getByText(/^Latest load:/)).toHaveTextContent(
      /^Latest load: no\. 12, 2031-07-01 22:30 Alberta time\.$/,
    );
    fireEvent.pointerMove(gas, { clientX: 0 });
    const links = screen.getAllByRole('link', { name: 'the province’s file' });
    expect(links.map((a) => [a.getAttribute('href'), a.parentElement?.textContent])).toEqual([
      [GAS, 'the province’s file for Gas reference price'],
      [SHEET, '; the province’s file for Methane par price'],
    ]);
    // F-332-4-R1-01: leaving the chart for its links keeps the month chosen, so they can be used.
    fireEvent.pointerLeave(gas);
    expect(screen.getAllByRole('link', { name: 'the province’s file' })[1]).toHaveAttribute(
      'href',
      SHEET,
    );
  });

  it('labels a load without a number by its time alone', () => {
    expect(loadLabel({ loadedAt: '2031-07-02T04:30:00.000Z' })).toBe(
      '2031-07-01 22:30 Alberta time',
    );
    expect(loadLabel({ id: '3', loadedAt: 'x' })).toBe('no. 3');
    expect(loadLabel({ id: '0', loadedAt: 'x' })).toBeNull();
    // A bigint past what a JavaScript number holds keeps every digit (F-332-4-R1-02).
    expect(loadLabel({ id: '9007199254740993', loadedAt: 'x' })).toBe('no. 9007199254740993');
    expect(loadLabel({ id: '12a', loadedAt: 'x' })).toBeNull();
  });
});
