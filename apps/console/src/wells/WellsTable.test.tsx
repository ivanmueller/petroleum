import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { OilMonth, WellRow, WellsAnswer } from './answer';
import type { WellFilter } from './filters';
import { MADE_UP_SOURCE_META } from './madeUp';
import { ROW_CAP } from './table';
import type { WellsState } from './useWells';
import { WellsTable } from './WellsTable';

const well = (uwi: string, over: Partial<WellRow> = {}): WellRow => ({
  uwi,
  licenceNumber: `X${uwi}`,
  wellName: null,
  licensee: 'Operator Alder',
  statusClass: 'producing',
  spudDate: '2020-05-01',
  totalDepthM: 1850,
  surface: [-114, 54],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});

const VIEW = [
  well('w1'),
  well('w2', { statusClass: 'suspended', licensee: 'Operator Birch', spudDate: null }),
];
const ALL_WELLS = [...VIEW, well('w3', { licensee: 'Operator Cedar', totalDepthM: null })];

const ready = (wells = VIEW, truncated = false): WellsState => ({
  phase: 'ready',
  source: MADE_UP_SOURCE_META,
  truncated,
  wells,
});
const answer = (wells = ALL_WELLS, truncated = false): WellsAnswer => ({
  source: MADE_UP_SOURCE_META,
  formations: [],
  truncated,
  wells,
});
const OIL: OilMonth = {
  month: '2026-10',
  unit: 'm3',
  preliminary: true,
  loadedOn: '2026-11-30',
  oil: new Map<string, number | null>([
    ['w1', 420],
    ['w2', 0],
    ['w3', null],
  ]),
};

function show(
  over: Partial<{
    state: WellsState;
    on: boolean;
    all: WellsAnswer | null;
    oilMonth: OilMonth | undefined;
    filters: WellFilter[];
  }> = {},
) {
  const onRetry = vi.fn();
  const onClose = vi.fn();
  render(
    <WellsTable
      state={over.state ?? ready()}
      on={over.on ?? true}
      madeUp
      oilMonth={'oilMonth' in over ? over.oilMonth : OIL}
      all={'all' in over ? (over.all ?? null) : answer()}
      filters={over.filters ?? []}
      onRetry={onRetry}
      onClose={onClose}
    />,
  );
  return { onRetry, onClose };
}

const rowsShown = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]?.textContent);

describe('the Wells table', () => {
  it('opens on All, the whole layer, with the board’s columns', () => {
    show();
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(rowsShown()).toEqual(['w1', 'w2', 'w3']);
    expect(screen.getByText('3 rows')).toBeVisible();
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads).toEqual([
      'Well',
      'Status',
      'Operator',
      'Licence',
      'Spud date',
      'Total depth, m',
      'Oil, Oct 2026, m³ Preliminary',
    ]);
  });

  it('In view lists only the wells of the map’s answer', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'In view' }));
    expect(rowsShown()).toEqual(['w1', 'w2']);
    expect(screen.getByText('2 in view')).toBeVisible();
  });

  it('writes each cell as received: unknown as "—", a zero oil as 0', () => {
    show();
    const cells = (uwi: string) =>
      within(screen.getByRole('row', { name: new RegExp(`^${uwi} `) }))
        .getAllByRole('cell')
        .map((c) => c.textContent);
    expect(cells('w1')).toEqual([
      'w1',
      'Producing or injecting',
      'Operator Alder',
      'Xw1',
      '2020-05-01',
      '1,850',
      '420',
    ]);
    expect(cells('w2')).toEqual(['w2', 'Suspended', 'Operator Birch', 'Xw2', '—', '1,850', '0']);
    expect(cells('w3')[5]).toBe('—');
    expect(screen.getByLabelText('Not known')).toHaveTextContent('—');
  });

  it('leaves the oil column out when the source has no month of oil (gap G1)', () => {
    show({ oilMonth: undefined });
    expect(screen.queryByRole('columnheader', { name: /Oil/ })).toBeNull();
    expect(screen.queryByText(/oil loaded/)).toBeNull();
  });

  it('carries its data’s dates and the made-up label', () => {
    show();
    expect(
      screen.getByText('File of 15 Jan 2026, loaded 16 Jan 2026 (made up); oil loaded 30 Nov 2026'),
    ).toBeVisible();
  });

  it('follows the layer’s filters, as the map does', () => {
    show({ filters: [{ kind: 'operator', values: ['Operator Birch'] }] });
    expect(rowsShown()).toEqual(['w2']);
    expect(screen.getByText('1 rows')).toBeVisible();
  });

  it('offers only In view when the source cannot give the whole layer', () => {
    show({ all: null });
    expect(screen.getByRole('button', { name: 'All' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'In view' })).toHaveAttribute('aria-pressed', 'true');
    expect(rowsShown()).toEqual(['w1', 'w2']);
  });

  it('lists nothing while the layer is off, in either mode', async () => {
    show({ on: false, state: { phase: 'off' } });
    expect(screen.getByText('The Wells layer is off.')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'In view' }));
    expect(screen.getByText('The Wells layer is off.')).toBeVisible();
  });

  it('in view, says when the answer is loading, absent or failed, with Try again', async () => {
    const { onRetry } = show({ all: null, state: { phase: 'failed' } });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('says the answer was cut, and counts what it shows', async () => {
    show({ state: ready(VIEW, true) });
    await userEvent.click(screen.getByRole('button', { name: 'In view' }));
    expect(screen.getByText(/Not every well in view is listed/)).toBeVisible();
    expect(screen.getByText('2 in view')).toBeVisible();
  });

  it('searches the rows; Escape clears the search and returns to its button', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Search the table' }));
    const box = screen.getByRole('searchbox', { name: 'Search the table' });
    expect(box).toHaveFocus();
    await userEvent.type(box, 'cedar');
    expect(rowsShown()).toEqual(['w3']);
    expect(screen.getByText('1 of 3 rows')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Search the table' })).toHaveFocus();
    expect(rowsShown()).toEqual(['w1', 'w2', 'w3']);
  });

  it('says when no row matches the search', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Search the table' }));
    await userEvent.type(screen.getByRole('searchbox'), 'nothing like it');
    expect(screen.getByText('No row matches the search.')).toBeVisible();
    expect(screen.getByText('0 of 3 rows')).toBeVisible();
  });

  it(`puts at most ${String(ROW_CAP)} rows into the page, and says so`, () => {
    const many = Array.from({ length: ROW_CAP + 5 }, (_, i) => well(`m${String(i)}`));
    show({ all: answer(many) });
    // Counted straight from the table body: a role query over a thousand rows is slow in jsdom.
    const body = screen.getByRole('table').querySelector('tbody');
    expect(body?.children).toHaveLength(ROW_CAP);
    expect(body?.lastElementChild?.firstElementChild?.textContent).toBe(`m${String(ROW_CAP - 1)}`);
    expect(screen.getByText('1,005 rows')).toBeInTheDocument();
    expect(screen.getByText(/Showing the first 1,000 of 1,005 rows/)).toBeInTheDocument();
  });

  it('draws no Download button: the export is not built', () => {
    show();
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull();
  });

  it('Close the table', async () => {
    const { onClose } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Close the table' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('the Wells table opens the well’s panel (F-456-8)', () => {
  it('a UWI is a button that names its row and the answer it came from; the picked row is marked', async () => {
    const onPick = vi.fn();
    const viewSource = { ...MADE_UP_SOURCE_META, loadedAt: '2026-02-01T00:00:00Z' };
    render(
      <WellsTable
        state={{ phase: 'ready', source: viewSource, truncated: false, wells: VIEW }}
        on
        madeUp
        oilMonth={OIL}
        all={answer()}
        filters={[]}
        onRetry={vi.fn()}
        onClose={vi.fn()}
        picked="w2"
        onPick={onPick}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'w1' }));
    expect(onPick).toHaveBeenLastCalledWith(
      VIEW[0],
      expect.objectContaining({ source: MADE_UP_SOURCE_META }),
      screen.getByRole('button', { name: 'w1' }),
    );
    expect(screen.getByRole('button', { name: 'w2' }).closest('tr')).toHaveAttribute(
      'aria-current',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'In view' }));
    await userEvent.click(screen.getByRole('button', { name: 'w1' }));
    expect(onPick).toHaveBeenLastCalledWith(
      VIEW[0],
      expect.objectContaining({ source: viewSource }),
      expect.anything(),
    );
  });
});
