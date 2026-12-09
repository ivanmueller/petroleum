import { START_FILTERS } from '../pipelines/filters';
import { readFileSync } from 'node:fs';

import type { Column } from '../layers/column';
import { FOUR_ROWS } from '../test/rows';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { WellRow } from './answer';
import { albertaToday, presetStart, type WellFilter } from './filters';
import { LayersColumn, MapLegend } from './LayersPanel';
import { MADE_UP_SOURCE_META } from './madeUp';
import { DEFAULT_HOLES_LOOK, DEFAULT_LATERALS_LOOK, type Look } from './look';
import { DEFAULT_DISPLAY, type LegsSummary, type WellsDisplay } from './mapLayer';
import type { WellsState } from './useWells';

const well = (uwi: string, over: Partial<WellRow> = {}): WellRow => ({
  uwi,
  licenceNumber: `X${uwi}`,
  wellName: null,
  licensee: 'Operator Alder',
  statusClass: 'producing',
  spudDate: '2020-05-01',
  totalDepthM: null,
  surface: [-114, 54],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});

const WELLS = [
  well('a', { spudDate: '2019-03-01' }),
  well('b', { statusClass: 'suspended', licensee: 'Operator Birch' }),
  well('c', { statusClass: 'suspended', spudDate: '2025-02-29' }),
  well('d', { statusClass: 'licensed', spudDate: null, licensee: null }),
];

const ready = (wells = WELLS, truncated = false): WellsState => ({
  phase: 'ready',
  source: MADE_UP_SOURCE_META,
  truncated,
  wells,
});

/** The tests of the Status look start from it; the Symbol look's start from DEFAULT_DISPLAY. */
const STATUS_LOOK: Look = { ...DEFAULT_HOLES_LOOK, colour: 'status' };
/** The laterals by status, as they were before F-512 made them one colour, Black. */
const LAT_STATUS: Look = { ...DEFAULT_LATERALS_LOOK, colour: 'status' };
const BY_STATUS: WellsDisplay = {
  ...DEFAULT_DISPLAY,
  holesLook: STATUS_LOOK,
  lateralsLook: LAT_STATUS,
};

function Harness({
  state,
  initial = [],
  onNotBuilt = () => undefined,
  seen,
  layerOperators,
  onViewData,
  legs = null,
  seenDisplay,
  initialDisplay = BY_STATUS,
  zoom = null,
  backdrop = 'light',
}: {
  /** The base map under the wells (F-512-BOT-01). */
  backdrop?: 'light' | 'satellite';
  initialDisplay?: WellsDisplay;
  /** The map's zoom the legend is given (F-502-2b-R1-01). */
  zoom?: number | null;
  legs?: LegsSummary | null;
  seenDisplay?: (d: WellsDisplay) => void;
  state: WellsState;
  initial?: WellFilter[];
  onNotBuilt?: (t: string) => void;
  seen?: (f: WellFilter[]) => void;
  layerOperators?: (string | null)[];
  onViewData?: (opener: HTMLElement | null) => void;
}) {
  const [filters, setFilters] = useState<WellFilter[]>(initial);
  const [display, setDisplay] = useState<WellsDisplay>(initialDisplay);
  const [column, setColumn] = useState<Column>(FOUR_ROWS);
  // The legend open, so its counts can be read at once.
  const [legendOpen, setLegendOpen] = useState(true);
  const parts = {
    pipelines: {
      state: { phase: 'off' as const },
      madeUp: true,
      on: false,
      onToggle: () => undefined,
      onRetry: () => undefined,
      hiddenKinds: [],
      onHiddenKinds: () => undefined,
      filters: START_FILTERS,
      onFilters: () => undefined,
      colourBy: 'carries' as const,
      onColourBy: () => undefined,
    },
    landSales: {
      state: { phase: 'off' as const },
      madeUp: true,
      on: false,
      onToggle: () => undefined,
      onRetry: () => undefined,
    },
    formations: {
      state: { phase: 'off' as const },
      madeUp: true,
      on: false,
      onToggle: () => undefined,
      shown: ['duvernay'],
      onShown: () => undefined,
      zones: true,
      onZones: () => undefined,
      onRetry: () => undefined,
      tone: 'light' as const,
      limit: {},
      onLimit: () => undefined,
      wells: null,
      poolWells: null,
    },
  };
  return (
    <div className="work">
      <LayersColumn
        open
        onHide={() => undefined}
        display={display}
        onDisplay={(d) => {
          seenDisplay?.(d);
          setDisplay(d);
        }}
        state={state}
        madeUp
        on
        {...parts}
        filters={filters}
        onFilters={(f) => {
          seen?.(f);
          setFilters(f);
        }}
        onToggle={() => undefined}
        onRemove={() => undefined}
        column={column}
        onColumn={setColumn}
        layerOperators={layerOperators}
        onViewData={onViewData}
        onNotBuilt={onNotBuilt}
      />
      <MapLegend
        legendOpen={legendOpen}
        onLegend={setLegendOpen}
        columnOpen
        onShowColumn={() => undefined}
        display={display}
        onHiddenSymbols={(hiddenSymbols) => {
          const d = { ...display, hiddenSymbols };
          seenDisplay?.(d);
          setDisplay(d);
        }}
        legs={legs}
        zoom={zoom}
        backdrop={backdrop}
        state={state}
        madeUp
        oilMonth={undefined}
        {...parts}
        filters={filters}
        onRetry={() => undefined}
      />
    </div>
  );
}

const panel = () => screen.getByRole('region', { name: 'Legend' });
const editor = () =>
  screen.getByRole('region', { name: /Wells|Add a filter|Status|Operator|Spud/ });

async function openEditor() {
  await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
}

/** A filter's page, opened from its row under the layer in the column (F-502-1). */
async function openFilter(name: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Unfold Wells' }));
  await userEvent.click(screen.getByRole('button', { name: `More for the ${name} filter` }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the filter' }));
  await userEvent.click(screen.getByRole('button', { name: 'Fold Wells' }));
}

/** "Add a filter", under the layer in the column since F-502-1; the slide-out has none (F-502-2a). */
async function openAddFilter() {
  await userEvent.click(screen.getByRole('button', { name: 'Unfold Wells' }));
  const add = document.querySelector<HTMLElement>('.tree-add-button');
  if (!add) throw new Error('no Add a filter in the tree');
  await userEvent.click(add);
  // Folded again, so the tree's rows do not share the editor's names.
  await userEvent.click(screen.getByRole('button', { name: 'Fold Wells' }));
}

describe('the layer’s menu (F-456-6)', () => {
  it('opens on More for Wells, moves with the arrows, and Escape returns to its button', async () => {
    render(<Harness state={ready()} />);
    const more = screen.getByRole('button', { name: 'More for Wells' });
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual([
      'Edit the layer',
      'Rename',
      'Zoom to the layer',
      'Move down',
      'View the data',
      'Duplicate',
      'Remove',
    ]);
    expect(items[0]).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(items[1]).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(items[6]).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(more).toHaveFocus();
    await userEvent.click(more);
    await userEvent.keyboard('{Tab}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(more).toHaveFocus();
  });

  it('says what is not built yet', async () => {
    const onNotBuilt = vi.fn();
    render(<Harness state={ready()} onNotBuilt={onNotBuilt} />);
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(onNotBuilt).toHaveBeenCalledWith('Duplicating a layer is not built yet.');
  });
});

describe('the layer’s editor (F-456-6)', () => {
  it('adds a status filter; the legend counts only what it keeps', async () => {
    render(<Harness state={ready()} />);
    await openEditor();
    expect(within(editor()).getByRole('heading', { name: 'Wells' })).toHaveFocus();
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: /^Status/ }));
    const list = screen.getByRole('group', { name: 'Status' });
    const suspended = within(list).getByRole('checkbox', { name: /Suspended/ });
    // Counts over the wells received: two suspended.
    expect(suspended.closest('label')).toHaveTextContent('2');
    expect(screen.getByText('All shown')).toBeVisible();
    await userEvent.click(suspended);
    expect(screen.getByText('1 chosen')).toBeVisible();
    expect(within(panel()).getByText('Filtered: 2 of 4 wells received.')).toBeVisible();
    const byStatus = within(panel()).getByRole('list', { name: 'Wells by status, in view' });
    expect(within(byStatus).getAllByRole('listitem')).toHaveLength(1);
    expect(within(panel()).getByText('Wells shown').nextSibling).toHaveTextContent('2');
  });

  it('Add a filter lists the filters by name, with a search (F-499)', async () => {
    render(<Harness state={ready()} />);
    await openAddFilter();
    const list = screen.getByRole('list', { name: 'Filters' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Spud date', 'Status', 'Operator']);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search for a filter' }), 'OPER');
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Operator']);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search for a filter' }), 'zz');
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
    expect(within(list).getByText('Nothing matches. Try another word.')).toBeVisible();
  });

  it('a filter’s Back leads to the list of filters, and the list’s to the layer (F-499)', async () => {
    render(<Harness state={ready()} />);
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: 'Status' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to the filters' }));
    expect(within(editor()).getByRole('heading', { name: 'Add a filter' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the layer' }));
    expect(within(editor()).getByRole('heading', { name: 'Wells' })).toBeVisible();
  });

  it('a spud date range leaves out wells with no real spud date, and a backwards range keeps none', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} seen={seen} />);
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: 'Spud date' }));
    expect(seen).toHaveBeenLastCalledWith([
      { kind: 'spud', from: null, to: null, preset: null, noNull: true },
    ]);
    // With nothing set the box cannot change anything, and says why (F-499-1-D1-02).
    const box = screen.getByRole('checkbox', { name: 'Leave out wells with no spud date' });
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription(/every well is kept/);
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-01-01' } });
    expect(seen).toHaveBeenLastCalledWith([
      { kind: 'spud', from: '2020-01-01', to: null, preset: null, noNull: true },
    ]);
    // b (2020) only: c's date is not a real day, d has none.
    expect(within(editor()).getByText(/1 of 4 wells received/)).toBeVisible();
    expect(within(editor()).getByText(/2 have no spud date .* so they are left out/)).toBeVisible();
    await userEvent.click(box);
    expect(seen).toHaveBeenLastCalledWith([
      { kind: 'spud', from: '2020-01-01', to: null, preset: null, noNull: false },
    ]);
    expect(within(editor()).getByText(/3 of 4 wells received/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2019-06-30' } });
    expect(
      screen.getByText('No day is both from 1 Jan 2020 and to 30 Jun 2019, so no well is kept.'),
    ).toBeVisible();
    expect(within(editor()).getByText(/0 of 4 wells received/)).toBeVisible();
  });

  it('a half-typed spud date is refused, not taken for a cleared end (F-499-1-D1-04)', async () => {
    const seen = vi.fn();
    render(
      <Harness
        state={ready()}
        seen={seen}
        initial={[{ kind: 'spud', from: '2020-01-01', to: null, preset: null, noNull: true }]}
      />,
    );
    await openFilter('Spud date');
    const from = screen.getByLabelText<HTMLInputElement>('From');
    Object.defineProperty(from, 'validity', { value: { badInput: true }, configurable: true });
    seen.mockClear();
    fireEvent.change(from, { target: { value: '' } });
    expect(seen).not.toHaveBeenCalled();
    expect(screen.getByText(/That start date cannot be used/)).toBeVisible();
  });

  it('a preset moves with today, and typing a date makes it a fixed range (F-499)', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} seen={seen} />);
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: 'Spud date' }));
    const presets = screen.getByRole('group', { name: 'Preset date ranges' });
    expect(
      within(presets)
        .getAllByRole('radio')
        .map((r) => r.closest('label')?.textContent),
    ).toEqual([
      'Today',
      'Last 7 days',
      'Last 30 days',
      'Last 90 days',
      'Last 6 months',
      'Last 9 months',
      'Last year',
    ]);
    await userEvent.click(within(presets).getByRole('radio', { name: 'Last 30 days' }));
    expect(seen).toHaveBeenLastCalledWith([
      { kind: 'spud', from: null, to: null, preset: '30d', noNull: true },
    ]);
    const today = albertaToday();
    expect(screen.getByLabelText('From')).toHaveValue(presetStart('30d', today));
    expect(screen.getByLabelText('To')).toHaveValue(today);
    expect(screen.getByText('Last 30 days moves with today’s date.')).toBeVisible();
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2030-01-01' } });
    expect(seen).toHaveBeenLastCalledWith([
      {
        kind: 'spud',
        from: presetStart('30d', today),
        to: '2030-01-01',
        preset: null,
        noNull: true,
      },
    ]);
    expect(within(presets).getByRole('radio', { name: 'Last 30 days' })).not.toBeChecked();
  });

  it('the status and operator lists have a search of their own (F-499)', async () => {
    render(<Harness state={ready()} />);
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: 'Operator' }));
    const list = screen.getByRole('group', { name: 'Operator' });
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search operators' }), 'birch');
    expect(
      within(list)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['Operator Birch1']);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search operators' }), 'zz');
    expect(within(list).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(editor()).getByText(/Nothing matches/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the filters' }));
    await userEvent.click(screen.getByRole('button', { name: 'Status' }));
    expect(screen.getByRole('searchbox', { name: 'Search statuses' })).toHaveValue('');
  });

  it('an operator filter offers "No operator named", and Clear and Remove work', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} seen={seen} />);
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: /^Operator/ }));
    const list = screen.getByRole('group', { name: 'Operator' });
    expect(
      within(list)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['Operator Alder2', 'Operator Birch1', 'No operator named1']);
    await userEvent.click(within(list).getByRole('checkbox', { name: /No operator named/ }));
    expect(seen).toHaveBeenLastCalledWith([{ kind: 'operator', values: [null] }]);
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(seen).toHaveBeenLastCalledWith([{ kind: 'operator', values: [] }]);
    await userEvent.click(screen.getByRole('button', { name: 'Remove this filter' }));
    expect(seen).toHaveBeenLastCalledWith([]);
    expect(within(editor()).getByRole('heading', { name: 'Wells' })).toBeVisible();
  });

  it('offers the whole layer’s operators, at 0 where the view has none of their wells (F-456-7-D1-03)', async () => {
    render(<Harness state={ready()} layerOperators={['Operator Cedar', 'Operator Alder']} />);
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: /^Operator/ }));
    const list = screen.getByRole('group', { name: 'Operator' });
    expect(
      within(list)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['Operator Alder2', 'Operator Birch1', 'Operator Cedar0', 'No operator named1']);
  });

  it('with no answer for the view, the whole layer’s operators can still be chosen (F-456-7-D1-03)', async () => {
    const seen = vi.fn();
    render(
      <Harness state={{ phase: 'loading' }} layerOperators={['Operator Cedar']} seen={seen} />,
    );
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: /^Operator/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Operator Cedar/ }));
    expect(seen).toHaveBeenLastCalledWith([{ kind: 'operator', values: ['Operator Cedar'] }]);
  });

  it('View the data opens the table, handing it More for Wells to return to (F-456-7)', async () => {
    const onViewData = vi.fn();
    render(<Harness state={ready()} onViewData={onViewData} />);
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'View the data' }));
    expect(onViewData).toHaveBeenCalledExactlyOnceWith(
      screen.getByRole('button', { name: 'More for Wells' }),
    );
  });

  it('every filter in use: each opens its own settings (F-499)', async () => {
    const seen = vi.fn();
    render(
      <Harness
        state={ready()}
        seen={seen}
        initial={[
          { kind: 'spud', from: null, to: null, preset: null, noNull: true },
          { kind: 'status', values: [] },
          { kind: 'operator', values: [] },
        ]}
      />,
    );
    await openAddFilter();
    // A filter in use is still listed; choosing it opens its settings, adding no second one.
    await userEvent.click(screen.getByRole('button', { name: 'Spud date' }));
    expect(within(editor()).getByRole('heading', { name: 'Spud date' })).toBeVisible();
    expect(seen).not.toHaveBeenCalled();
  });

  it('a chosen operator the view lacks stays, at 0; no match is said of the wells received', async () => {
    render(<Harness state={ready()} initial={[{ kind: 'operator', values: ['Operator Zed'] }]} />);
    expect(within(panel()).getByText('Filtered: 0 of 4 wells received.')).toBeVisible();
    expect(
      within(panel()).getByText('No well received for this view passes the filters.'),
    ).toBeVisible();
    await openFilter('Operator');
    const zed = screen.getByRole('checkbox', { name: /Operator Zed/ });
    expect(zed).toBeChecked();
    expect(zed.closest('label')).toHaveTextContent('Operator Zed0');
  });

  it('a cut answer says its counts are of the wells received (F-456-6-D1-03)', async () => {
    render(<Harness state={ready(WELLS, true)} initial={[{ kind: 'status', values: [] }]} />);
    await openFilter('Status');
    expect(
      screen.getByText('Not every well in view is shown; counts are of the wells received.'),
    ).toBeVisible();
  });

  it('with no answer held, the filters stay editable and no count is shown (F-456-6-D1-03)', async () => {
    const seen = vi.fn();
    render(
      <Harness
        state={{ phase: 'failed' }}
        initial={[{ kind: 'status', values: ['suspended'] }]}
        seen={seen}
      />,
    );
    await openFilter('Status');
    expect(screen.getByText('Counts show once the wells in view have loaded.')).toBeVisible();
    const list = screen.getByRole('group', { name: 'Status' });
    for (const label of within(list)
      .getAllByRole('checkbox')
      .map((c) => c.closest('label')))
      expect(label?.textContent).not.toMatch(/\d/);
    await userEvent.click(within(list).getByRole('checkbox', { name: /Producing/ }));
    expect(seen).toHaveBeenLastCalledWith([{ kind: 'status', values: ['suspended', 'producing'] }]);
  });

  it('Escape closes the editor and returns to More for Wells', async () => {
    render(<Harness state={ready()} />);
    await openEditor();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Wells' })).toBeNull();
    expect(screen.getByRole('button', { name: 'More for Wells' })).toHaveFocus();
  });

  it('with another filter on, the spud count names what it is of (F-456-6-R1-01)', async () => {
    render(<Harness state={ready()} initial={[{ kind: 'status', values: ['suspended'] }]} />);
    await openAddFilter();
    await userEvent.click(screen.getByRole('button', { name: /^Spud date/ }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-01-01' } });
    // b and c are suspended; only b has a real spud date of 2020 or later.
    expect(screen.getByText(/1 of 2\s+wells that pass the other filters\./)).toBeVisible();
    expect(screen.getByText('Counts are of the wells that pass the other filters.')).toBeVisible();
  });

  it('every page of the editor keeps the date and the made-up label (F-456-6-R1-02)', async () => {
    render(<Harness state={ready()} initial={[{ kind: 'status', values: [] }]} />);
    await openEditor();
    const region = () => screen.getByRole('region', { name: /Wells|Status/ });
    expect(within(region()).getByText(/\(made up\)$/)).toBeVisible();
    await openFilter('Status');
    expect(within(region()).getByText(/\(made up\)$/)).toBeVisible();
  });
});

describe('how the wells are drawn (F-475-3)', () => {
  const open = async (props: Parameters<typeof Harness>[0]) => {
    const user = userEvent.setup();
    render(<Harness {...props} />);
    await user.click(screen.getByRole('button', { name: 'More for Wells' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    return user;
  };

  it('in sections, Surface holes and Laterals each with its switch, Zoomed out folded (F-502-2a)', async () => {
    const seen = vi.fn();
    const user = await open({ state: ready([well('a')]), seenDisplay: seen });
    const editor = screen.getByRole('region', { name: 'Wells' });
    const folds = within(editor).getAllByRole('button', { expanded: true });
    expect(folds.map((b) => b.querySelector('.sec-title')?.textContent)).toEqual([
      'Surface holes',
      'Laterals',
      'Bottom holes',
    ]);
    const zoom = within(editor).getByRole('button', { name: /^Zoomed out/ });
    expect(zoom).toHaveAttribute('aria-expanded', 'false');
    const holes = screen.getByRole('switch', { name: 'Hide the surface holes' });
    expect(holes).toHaveAttribute('aria-checked', 'true');
    const laterals = screen.getByRole('switch', { name: 'Show the laterals' });
    expect(laterals).toHaveAttribute('aria-checked', 'false');
    await user.click(laterals);
    expect(seen).toHaveBeenLastCalledWith({
      holes: true,
      laterals: true,
      planned: true,
      shade: true,
      holesLook: STATUS_LOOK,
      lateralsLook: LAT_STATUS,
    });
    expect(screen.getByRole('switch', { name: 'Hide the laterals' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(screen.getByRole('switch', { name: 'Hide the surface holes' }));
    expect(seen).toHaveBeenLastCalledWith({
      holes: false,
      laterals: true,
      planned: true,
      shade: true,
      holesLook: STATUS_LOOK,
      lateralsLook: LAT_STATUS,
    });
    expect(within(editor).getByRole('button', { name: /^Surface holes/ })).toHaveTextContent(
      'Hidden',
    );
    const planned = screen.getByRole('checkbox', { name: /Planned legs, dashed/ });
    expect(planned).toBeChecked();
    await user.click(planned);
    expect(seen).toHaveBeenLastCalledWith({
      holes: false,
      laterals: true,
      planned: false,
      shade: true,
      holesLook: STATUS_LOOK,
      lateralsLook: LAT_STATUS,
    });
    // No filter rows and no "Add a filter" in the slide-out: the filters are in the column's tree
    // (F-502-1). Each drawn section has its Colour by (F-502-2b).
    expect(within(editor).queryByRole('button', { name: /Add a filter/ })).toBeNull();
    expect(
      within(editor)
        .getAllByRole('button', { name: /^(Colour|Draw)/ })
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual([
      'Draw surface holes by: Status',
      'Colour laterals by: Status',
      'Draw bottom holes as: Dot',
    ]);
  });

  it('Zoomed out holds the shading, on; the date is at the foot (F-475-4, F-502-2a)', async () => {
    const seen = vi.fn();
    const user = await open({ state: ready([well('a')]), seenDisplay: seen });
    const editor = screen.getByRole('region', { name: 'Wells' });
    expect(
      within(editor).queryByRole('checkbox', { name: /Shade where wells are dense/ }),
    ).toBeNull();
    await user.click(within(editor).getByRole('button', { name: /^Zoomed out/ }));
    const shade = within(editor).getByRole('checkbox', { name: /Shade where wells are dense/ });
    expect(shade).toBeChecked();
    await user.click(shade);
    expect(seen).toHaveBeenLastCalledWith({
      holes: true,
      laterals: false,
      planned: true,
      shade: false,
      holesLook: STATUS_LOOK,
      lateralsLook: LAT_STATUS,
    });
    expect(within(editor).getByText(/\(made up\)$/)).toHaveClass('sec-date');
  });

  it('Surface holes keys the seven statuses with the legend’s counts, and says when they cannot be counted (F-502-2a)', async () => {
    await open({ state: ready() });
    const editor = () => screen.getByRole('region', { name: 'Wells' });
    const key = within(editor()).getByRole('list', {
      name: 'Surface holes: wells by status, in view',
    });
    const rows = within(key).getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    // The legend lists the statuses that occur; the key gives the same count for each of them.
    const legend = within(panel()).getByRole('list', { name: 'Wells by status, in view' });
    for (const li of within(legend).getAllByRole('listitem')) {
      const [name, n] = [li.children[1]?.textContent, li.children[2]?.textContent];
      const row = rows.find((r) => r.children[1]?.textContent === name);
      expect(row?.children[2]?.textContent).toBe(n);
    }
    expect(
      within(editor()).getAllByText('The status colours keep their meaning on every layer.'),
    ).toHaveLength(2);
  });

  it('the Surface holes key counts only the wells the filters let through; Laterals keys the colours without figures (F-502-2a-R1-01, R1-02, R2-01)', async () => {
    await open({ state: ready(), initial: [{ kind: 'status', values: ['suspended'] }] });
    const editor = screen.getByRole('region', { name: 'Wells' });
    const holes = within(editor).getByRole('list', {
      name: 'Surface holes: wells by status, in view',
    });
    const counts = within(holes)
      .getAllByRole('listitem')
      .map((li) => [li.children[1]?.textContent, li.children[2]?.textContent]);
    // Two suspended wells pass; every other status is at 0, as the legend and the map have it.
    expect(counts.find(([n]) => n === 'Suspended')?.[1]).toBe('2');
    for (const [n, c] of counts) if (n !== 'Suspended') expect(c).toBe('0');
    // A well counted may have no line, so the Laterals key names the colours and counts nothing.
    // Named as a key to the colours, not as wells in view (F-502-2a-R3-01).
    const laterals = within(editor).getByRole('list', { name: 'Laterals status colours' });
    const rows = within(laterals).getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    for (const li of rows) expect(li.textContent).not.toMatch(/\d/);
  });

  it('with no answer held, the key names the statuses without counts and says why (F-502-2a)', async () => {
    await open({ state: { phase: 'failed' } });
    const editor = screen.getByRole('region', { name: 'Wells' });
    const key = within(editor).getByRole('list', {
      name: 'Surface holes: wells by status, in view',
    });
    for (const li of within(key).getAllByRole('listitem')) expect(li.textContent).not.toMatch(/\d/);
    expect(
      within(editor).getByText('Counts show once the wells in view have loaded.'),
    ).toBeVisible();
  });

  /** The display the editor last handed on. */
  const last = (seen: ReturnType<typeof vi.fn>): unknown => seen.mock.lastCall?.[0];

  it('each section’s look: Colour by from a list by keyboard, the swatches, Auto and the size, the opacity (F-502-2b)', async () => {
    const seen = vi.fn();
    const user = await open({ state: ready([well('a')]), seenDisplay: seen });
    const editor = screen.getByRole('region', { name: 'Wells' });
    const colour = within(editor).getByRole('button', { name: 'Draw surface holes by: Status' });
    expect(colour).toHaveAttribute('aria-expanded', 'false');
    await user.click(colour);
    expect(colour).toHaveAttribute('aria-expanded', 'true');
    // The search box takes the focus; Escape closes the list only, the focus back on its button.
    expect(within(editor).getByRole('searchbox', { name: 'Search the fields' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('region', { name: 'Wells' })).toBeInTheDocument();
    expect(within(editor).queryByRole('listbox')).toBeNull();
    expect(colour).toHaveFocus();
    // A search with no match says so; arrows reach the options, Enter picks.
    await user.keyboard('{Enter}');
    await user.keyboard('zzz');
    expect(within(editor).getByText('No field matches. Try another word.')).toBeVisible();
    await user.clear(within(editor).getByRole('searchbox', { name: 'Search the fields' }));
    const list = within(editor).getByRole('listbox', { name: 'Draw surface holes by' });
    expect(
      within(list)
        .getAllByRole('option')
        .map((o) => [o.textContent, o.getAttribute('aria-selected')]),
    ).toEqual([
      ['One colour', 'false'],
      ['Symbol', 'false'],
      ['Status', 'true'],
    ]);
    await user.keyboard('{ArrowDown}');
    expect(within(list).getByRole('option', { name: 'One colour' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(within(editor).queryByRole('listbox')).toBeNull();
    expect(last(seen)).toMatchObject({ holesLook: { colour: 'one', one: 'blue' } });
    const holes = within(editor).getByRole('button', {
      name: 'Draw surface holes by: One colour',
    });
    expect(holes).toHaveFocus();
    expect(within(editor).getByRole('button', { name: /^Surface holes/ })).toHaveTextContent(
      'One colour',
    );
    // In one colour, no status key: the seven swatches, the status said to be not shown by colour.
    expect(within(editor).queryByRole('list', { name: /^Surface holes: wells/ })).toBeNull();
    const swatches = within(editor).getByRole('group', { name: 'Surface holes colour' });
    expect(
      within(swatches)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Black', 'Blue', 'Orange', 'Magenta', 'Purple', 'Ochre', 'Teal', 'Graphite']);
    expect(within(swatches).getByRole('button', { name: 'Blue' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(swatches).getByRole('button', { name: 'Magenta' }));
    expect(last(seen)).toMatchObject({ holesLook: { one: 'magenta' } });
    expect(within(editor).getByText(/the status is not shown by colour/)).toBeVisible();
    // Size: Auto, the range off; unticked, the range on at its own value.
    const sizes = within(editor).getAllByRole('slider', { name: 'Size' });
    expect(sizes).toHaveLength(1);
    const size = sizes[0] as HTMLInputElement;
    expect(size).toBeDisabled();
    expect(size).toHaveAttribute('aria-valuetext', 'Auto');
    await user.click(within(editor).getByRole('checkbox', { name: 'Size: Auto' }));
    expect(size).toBeEnabled();
    expect(size).toHaveAttribute('aria-valuetext', '6 px');
    fireEvent.change(size, { target: { value: '9' } });
    expect(last(seen)).toMatchObject({ holesLook: { auto: false, size: 9 } });
    // The laterals' line width and both opacities.
    expect(within(editor).getByRole('slider', { name: 'Line width' })).toBeDisabled();
    const opacities = within(editor).getAllByRole('slider', { name: 'Opacity' });
    expect(opacities).toHaveLength(2);
    fireEvent.change(opacities[1] as HTMLInputElement, { target: { value: '45' } });
    expect(last(seen)).toMatchObject({ lateralsLook: { opacity: 45 } });
    expect(opacities[1]).toHaveAttribute('aria-valuetext', '45 %');
  });

  it('each section’s label: five choices, None first, by click or arrows; none in Zoomed out (F-502-2c)', async () => {
    const seen = vi.fn();
    const user = await open({ state: ready([well('a')]), seenDisplay: seen });
    const editor = screen.getByRole('region', { name: 'Wells' });
    const groups = within(editor).getAllByRole('radiogroup');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual([
      'Surface holes label',
      'Laterals label',
    ]);
    const holes = within(editor).getByRole('radiogroup', { name: 'Surface holes label' });
    expect(
      within(holes)
        .getAllByRole('radio')
        .map((r) => r.getAttribute('value')),
    ).toEqual(['none', 'uwi', 'licence', 'name', 'operator']);
    expect(within(holes).getByRole('radio', { name: 'None' })).toBeChecked();
    expect(within(editor).queryByText(/Labels show when zoomed in/)).toBeNull();
    await user.click(within(holes).getByRole('radio', { name: 'Well name' }));
    expect(last(seen)).toMatchObject({ holesLook: { label: 'name' } });
    expect((last(seen) as WellsDisplay).lateralsLook?.label ?? 'none').toBe('none');
    expect(within(holes).getByRole('radio', { name: 'Well name' })).toHaveFocus();
    expect(
      within(editor).getByText('Labels show when zoomed in; a well with no well name has none.'),
    ).toBeVisible();
    // The arrows move the choice, as in any radio group.
    await user.keyboard('{ArrowRight}');
    expect(within(holes).getByRole('radio', { name: 'Operator' })).toBeChecked();
    expect(last(seen)).toMatchObject({ holesLook: { label: 'operator' } });
    const laterals = within(editor).getByRole('radiogroup', { name: 'Laterals label' });
    await user.click(within(laterals).getByRole('radio', { name: 'UWI' }));
    expect(last(seen)).toMatchObject({
      holesLook: { label: 'operator' },
      lateralsLook: { label: 'uwi' },
    });
    expect(within(holes).getByRole('radio', { name: 'Operator' })).toBeChecked();
  });

  it('the chosen label keeps its white on ink in a section switched off (F-502-2c-R1-02)', () => {
    const css = readFileSync('src/styles/app.css', 'utf8');
    // The off section's quiet grey reaches every span; the chosen pill's own rule outranks it.
    expect(css).toMatch(
      /\.sec\.off \.sec-body :is\(span, li, label\) \{\s*color: var\(--text-quiet\);/,
    );
    expect(css).toMatch(
      /\.sec\.off \.sec-body \.label-pill input:checked \+ span \{\s*background: var\(--action\);\s*color: var\(--action-text\);/,
    );
  });

  it('a press outside the Colour by list closes it', async () => {
    const user = await open({ state: ready([well('a')]) });
    const editor = screen.getByRole('region', { name: 'Wells' });
    await user.click(within(editor).getByRole('button', { name: 'Colour laterals by: Status' }));
    expect(within(editor).getByRole('listbox', { name: 'Colour laterals by' })).toBeVisible();
    await user.click(within(editor).getByRole('heading', { name: 'Wells' }));
    expect(within(editor).queryByRole('listbox')).toBeNull();
  });

  it('the legend keys only what is drawn: each section in one colour by its row, the status marks while a drawn section is by status (F-502-2b-D1-01)', () => {
    const one = (k: 'orange' | 'teal') => ({
      ...DEFAULT_HOLES_LOOK,
      colour: 'one' as const,
      one: k,
    });
    const legend = (display: WellsDisplay, zoom = 10) => {
      const { unmount } = render(
        <Harness state={ready([well('a')])} initialDisplay={display} zoom={zoom} />,
      );
      const colours = within(panel()).queryByRole('list', { name: 'Colours' });
      const rows = colours
        ? within(colours)
            .getAllByRole('listitem')
            .map((li) => li.textContent)
        : [];
      const marks = within(panel())
        .getByRole('list', { name: 'Wells by status, in view' })
        .querySelectorAll('svg').length;
      const lateralsLine = within(panel()).queryByText('Status colours: the laterals.');
      unmount();
      return { rows, marks: marks > 0, lateralsLine: lateralsLine !== null };
    };
    const both = {
      holes: true,
      laterals: true,
      planned: false,
      shade: false,
      holesLook: STATUS_LOOK,
      lateralsLook: LAT_STATUS,
    };
    // Two swatches, planned legs off: each keyed by name; no status marks.
    expect(legend({ ...both, holesLook: one('orange'), lateralsLook: one('teal') })).toEqual({
      rows: ['Surface holes: Orange', 'Laterals: Teal'],
      marks: false,
      lateralsLine: false,
    });
    // Surface holes in one colour, laterals by status: the marks key the laterals, said so.
    expect(legend({ ...both, holesLook: one('orange') })).toEqual({
      rows: ['Surface holes: Orange'],
      marks: true,
      lateralsLine: true,
    });
    // Laterals in one colour, surface holes by status.
    expect(legend({ ...both, lateralsLook: one('teal') })).toEqual({
      rows: ['Laterals: Teal'],
      marks: true,
      lateralsLine: false,
    });
    // At or below the zoom where the laterals start (7.3), they are not keyed (F-502-2b-R1-01):
    // with the surface holes in one colour, no status marks; the counts stay.
    expect(legend({ ...both, holesLook: one('orange') }, 7.3)).toEqual({
      rows: ['Surface holes: Orange'],
      marks: false,
      lateralsLine: false,
    });
    expect(legend({ ...both, holesLook: one('orange'), lateralsLook: one('teal') }, 7)).toEqual({
      rows: ['Surface holes: Orange'],
      marks: false,
      lateralsLine: false,
    });
    expect(legend({ ...both, holesLook: one('orange') }, 7.31)).toMatchObject({ marks: true });
    // A section switched off is not keyed.
    expect(
      legend({ ...both, laterals: false, holesLook: one('orange'), lateralsLook: one('teal') }),
    ).toEqual({ rows: ['Surface holes: Orange'], marks: false, lateralsLine: false });
    expect(legend({ ...both, laterals: false, holesLook: STATUS_LOOK })).toEqual({
      rows: [],
      marks: true,
      lateralsLine: false,
    });
  });

  it('the legend names the shading only while it is on, says when it is of the wells loaded, and the far-out note follows it (F-475-4)', () => {
    const wells = [well('a')];
    const { unmount } = render(
      <Harness
        state={ready(wells, true)}
        initialDisplay={{ holes: true, laterals: true, planned: true, shade: true }}
      />,
    );
    expect(screen.getByRole('list', { name: 'Shading' })).toBeVisible();
    expect(screen.getByText(/stronger where wells are denser/)).toBeVisible();
    expect(screen.getByText(/shading is drawn from the wells loaded/)).toBeVisible();
    // Far out only the shading, the wells not yet drilled included (F-514).
    expect(
      screen.getByText('Laterals show when zoomed in; farther out only the shading shows.'),
    ).toBeVisible();
    expect(screen.queryByText(/not yet drilled/)).toBeNull();
    unmount();
    render(
      <Harness
        state={ready(wells, true)}
        initialDisplay={{ holes: true, laterals: true, planned: true, shade: false }}
      />,
    );
    expect(screen.queryByRole('list', { name: 'Shading' })).toBeNull();
    expect(screen.queryByText(/shading is drawn/)).toBeNull();
    expect(screen.getByText(/farther out only the surface holes show/)).toBeVisible();
  });

  it('the legend names a planned line by its geometry, only under Legs with the switch on', () => {
    const wells = [well('a', { statusClass: 'drilling' })];
    const legs = { paths: 0, planned: 1_234, omitted: 0 };
    const { unmount } = render(<Harness state={ready(wells)} legs={legs} />);
    expect(screen.queryByText('Planned line')).toBeNull();
    unmount();
    render(
      <Harness
        state={ready(wells)}
        legs={legs}
        initialDisplay={{ holes: true, laterals: true, planned: true, shade: true }}
      />,
    );
    expect(screen.getByText('Planned line')).toBeInTheDocument();
    expect(screen.getByText('1,234')).toBeInTheDocument();
    // The count is of lines made for the map, which hides them far out (F-475-3-R1-02).
    expect(screen.getByText(/Laterals show when zoomed in/)).toBeInTheDocument();
    // It says nothing of the well's status: a drilling well may have a plan (D1-04).
    expect(screen.queryByText(/not drilled yet/i)).toBeNull();
  });

  it('no planned line is listed with Planned lines off or none drawn', () => {
    const wells = [well('a')];
    const { unmount } = render(
      <Harness
        state={ready(wells)}
        legs={{ paths: 1, planned: 0, omitted: 0 }}
        initialDisplay={{ holes: true, laterals: true, planned: true, shade: true }}
      />,
    );
    expect(screen.queryByText('Planned line')).toBeNull();
    unmount();
    render(
      <Harness
        state={ready(wells)}
        legs={{ paths: 1, planned: 4, omitted: 0 }}
        initialDisplay={{ holes: true, laterals: true, planned: false, shade: true }}
      />,
    );
    expect(screen.queryByText('Planned line')).toBeNull();
  });

  it('says so when the budget left legs to their surface holes, or, with those off, unshown', () => {
    const { unmount } = render(
      <Harness
        state={ready([well('a')])}
        legs={{ paths: 5, planned: 0, omitted: 2 }}
        initialDisplay={{ holes: true, laterals: true, planned: true, shade: true }}
      />,
    );
    expect(screen.getByText(/2 are shown by their surface holes alone/)).toBeInTheDocument();
    unmount();
    render(
      <Harness
        state={ready([well('a')])}
        legs={{ paths: 5, planned: 0, omitted: 2 }}
        initialDisplay={{ holes: false, laterals: true, planned: true, shade: true }}
      />,
    );
    expect(
      screen.getByText(/2 have none and are not shown while Surface holes is off/),
    ).toBeInTheDocument();
  });

  it('with Surface holes off, the far-out note promises no surface hole; with both off, it says so (F-502-2a-D1-02)', () => {
    const wells = [well('a')];
    const { unmount } = render(
      <Harness
        state={ready(wells)}
        initialDisplay={{ holes: false, laterals: true, planned: true, shade: true }}
      />,
    );
    expect(screen.getByText(/farther out only the shading shows/)).toBeVisible();
    unmount();
    const second = render(
      <Harness
        state={ready(wells)}
        initialDisplay={{ holes: false, laterals: true, planned: true, shade: false }}
      />,
    );
    expect(screen.getByText(/farther out nothing of the wells is drawn/)).toBeVisible();
    expect(screen.queryByText(/surface holes show/)).toBeNull();
    second.unmount();
    render(
      <Harness
        state={ready(wells)}
        initialDisplay={{ holes: false, laterals: false, planned: true, shade: true }}
      />,
    );
    expect(screen.getByText('Surface holes and laterals are both off.')).toBeVisible();
  });
});

describe('the Wells layer’s filters as a tree (F-502-1)', () => {
  const MANY = [
    ...WELLS,
    ...['Cedar', 'Dogwood', 'Elm', 'Fir', 'Gum', 'Hazel'].map((n, i) =>
      well(`m${String(i)}`, { licensee: `Operator ${n}` }),
    ),
  ];
  const STATUS: WellFilter = { kind: 'status', values: ['suspended'] };
  const OPERATOR: WellFilter = { kind: 'operator', values: ['Operator Birch'] };
  const unfold = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Unfold Wells' }));
  };
  const tree = () => screen.getByRole('group', { name: 'Filters of Wells' });

  it('folds open under the Wells row, each filter with its summary, its menu and its eye', async () => {
    render(<Harness state={ready()} initial={[STATUS, OPERATOR]} />);
    expect(screen.queryByRole('group', { name: 'Filters of Wells' })).toBeNull();
    await unfold();
    expect(screen.getByRole('button', { name: 'Fold Wells' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(within(tree()).getByText('Suspended')).toBeInTheDocument();
    expect(
      within(tree()).getByRole('button', { name: 'More for the Status filter' }),
    ).toBeVisible();
    expect(within(tree()).getByRole('button', { name: 'Apply the Status filter' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(tree()).getByRole('button', { name: 'Add a filter' })).toBeInTheDocument();
  });

  it('the eye turns a filter off, its choices kept, and on again; the legend counts follow', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} initial={[STATUS]} seen={seen} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'Apply the Status filter' }));
    expect(seen).toHaveBeenLastCalledWith([{ ...STATUS, off: true }]);
    expect(within(tree()).getByText('Off · Suspended')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply the Status filter' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Apply the Status filter' }));
    expect(seen).toHaveBeenLastCalledWith([STATUS]);
  });

  it('Status folds open to its seven groups, ticked where they stand, with their counts', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} initial={[STATUS]} seen={seen} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'Show the choices of Status' }));
    const boxes = within(tree()).getAllByRole('checkbox');
    expect(boxes).toHaveLength(7);
    expect(within(tree()).getByRole('checkbox', { name: 'Suspended' })).toBeChecked();
    expect(
      within(tree()).getByRole('checkbox', { name: 'Producing or injecting' }),
    ).not.toBeChecked();
    await userEvent.click(within(tree()).getByRole('checkbox', { name: 'Producing or injecting' }));
    expect(seen).toHaveBeenLastCalledWith([{ kind: 'status', values: ['suspended', 'producing'] }]);
  });

  it('Operator lists six, the ticked first, and "All N operators" opens the editor at Operator (F-502-1-D1-03)', async () => {
    render(<Harness state={ready(MANY)} initial={[OPERATOR]} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'Show the choices of Operator' }));
    const boxes = within(tree()).getAllByRole('checkbox');
    expect(boxes).toHaveLength(6);
    expect(boxes[0]).toHaveAccessibleName('Operator Birch');
    expect(boxes[0]).toBeChecked();
    // Every operator of the pool, and the wells with none, counted before the cap.
    const all = within(tree()).getByRole('button', { name: 'All 9 operators' });
    await userEvent.click(all);
    const editor = screen.getByRole('region', { name: 'Operator' });
    expect(within(editor).getByRole('heading', { name: 'Operator' })).toHaveFocus();
    await userEvent.click(within(editor).getByRole('button', { name: 'Close' }));
    expect(all).toHaveFocus();
  });

  it('the menu’s Edit the filter opens the editor at its page; off, the page says so', async () => {
    render(<Harness state={ready()} initial={[{ ...STATUS, off: true }]} />);
    await unfold();
    const more = screen.getByRole('button', { name: 'More for the Status filter' });
    await userEvent.click(more);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the filter' }));
    const editor = screen.getByRole('region', { name: 'Status' });
    expect(
      within(editor).getByText('This filter is off: its choices are kept, and it narrows nothing.'),
    ).toBeInTheDocument();
    await userEvent.click(within(editor).getByRole('button', { name: 'Close' }));
    expect(more).toHaveFocus();
  });

  it('Remove the filter, by the keyboard, with its page open: the editor goes back to the layer, the focus to the fold (F-502-1-D1-05)', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} initial={[STATUS, OPERATOR]} seen={seen} />);
    await unfold();
    const more = screen.getByRole('button', { name: 'More for the Status filter' });
    await userEvent.click(more);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the filter' }));
    expect(screen.getByRole('region', { name: 'Status' })).toBeInTheDocument();
    more.focus();
    await userEvent.keyboard('{Enter}');
    const removeItem = screen.getByRole('menuitem', { name: 'Remove the filter' });
    removeItem.focus();
    await userEvent.keyboard('{Enter}');
    expect(seen).toHaveBeenLastCalledWith([OPERATOR]);
    expect(screen.getByRole('region', { name: 'Wells' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fold Wells' })).toHaveFocus();
    expect(screen.getByText('Status filter removed')).toBeInTheDocument();
  });

  it('a click on a row selects it, in blue, the rows under it paler; it does nothing else', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} initial={[STATUS]} seen={seen} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'Show the choices of Status' }));
    const wellsName = screen.getByRole('button', { name: /^Wells/ });
    await userEvent.click(wellsName);
    expect(wellsName).toHaveAttribute('aria-pressed', 'true');
    expect(wellsName.closest('.layer-slot')).toHaveClass('selected');
    const statusRow = within(tree()).getByText('Status').closest('.tree-row');
    expect(statusRow).toHaveClass('selected-inner');
    // A click only selects: no editor, no change of the filters.
    expect(screen.queryByRole('region', { name: 'Wells' })).toBeNull();
    expect(seen).not.toHaveBeenCalled();
    await userEvent.click(within(tree()).getByText('Status'));
    expect(statusRow).toHaveClass('selected');
    expect(wellsName.closest('.layer-slot')).not.toHaveClass('selected');
    expect(
      within(tree()).getByRole('checkbox', { name: 'Suspended' }).closest('.tree-row'),
    ).toHaveClass('selected-inner');
  });

  it('a click anywhere else lets the selection go; so does Escape on the row', async () => {
    render(<Harness state={ready()} initial={[STATUS]} />);
    const wellsName = screen.getByRole('button', { name: /^Wells/ });
    await userEvent.click(wellsName);
    expect(wellsName).toHaveAttribute('aria-pressed', 'true');
    // The column's eye keeps it; its heading lets it go.
    await userEvent.click(screen.getByRole('button', { name: 'Unfold Wells' }));
    expect(wellsName).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('heading', { name: 'Layers' }));
    expect(wellsName).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(wellsName);
    fireEvent.pointerDown(document.body);
    expect(wellsName).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(wellsName);
    await userEvent.keyboard('{Escape}');
    expect(wellsName).toHaveAttribute('aria-pressed', 'false');
  });

  it('an operator picked is let go once its row is no longer drawn (F-502-1-D1-02)', async () => {
    render(<Harness state={ready(MANY)} initial={[OPERATOR]} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'Show the choices of Operator' }));
    const birch = within(tree()).getByRole('button', { name: /^Operator Birch/ });
    await userEvent.click(birch);
    expect(birch).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Fold the choices of Operator' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show the choices of Operator' }));
    expect(within(tree()).getByRole('button', { name: /^Operator Birch/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('a drag that starts in the tree is cancelled; one from the layer’s own row is not (F-502-1-D1-04)', () => {
    render(<Harness state={ready()} initial={[STATUS]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unfold Wells' }));
    const slot = tree().closest('.layer-slot');
    if (!slot) throw new Error('the tree stands in the Wells slot');
    // The browser fires the drag on the draggable slot, wherever in it the press began.
    fireEvent.pointerDown(within(tree()).getByText('Status'));
    expect(fireEvent.dragStart(slot)).toBe(false);
    // So is one from a part's row, Surface holes and the rest (F-512-R1-02).
    fireEvent.pointerDown(
      within(screen.getByRole('group', { name: 'Parts of Wells' })).getByText('Surface holes'),
    );
    expect(fireEvent.dragStart(slot)).toBe(false);
    fireEvent.pointerDown(screen.getByRole('button', { name: /^Wells/ }));
    const dataTransfer = { effectAllowed: 'none', setData: () => undefined };
    expect(fireEvent.dragStart(slot, { dataTransfer })).toBe(true);
    expect(dataTransfer.effectAllowed).toBe('move');
  });

  it('says what the counts under a group are of: the wells in view, past the other filters, and when not all were received (F-502-1-R1-02)', async () => {
    const { rerender } = render(<Harness state={ready()} initial={[STATUS]} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'Show the choices of Status' }));
    expect(within(tree()).getByText('Counts are of the wells in view.')).toBeInTheDocument();
    rerender(<Harness state={ready(WELLS, true)} initial={[STATUS]} />);
    expect(
      within(tree()).getByText(
        'Not every well in view is shown; counts are of the wells received.',
      ),
    ).toBeInTheDocument();
  });

  it('with another filter on, the counts are said to be of the wells that pass it (F-502-1-R1-02)', async () => {
    render(<Harness state={ready()} initial={[STATUS, OPERATOR]} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'Show the choices of Status' }));
    expect(
      within(tree()).getByText('Counts are of the wells in view that pass the other filters.'),
    ).toBeInTheDocument();
  });

  it('an off spud filter’s page says what it would keep and leave out, not what it does (F-502-1-R1-01)', async () => {
    const spud: WellFilter = {
      kind: 'spud',
      from: '2020-01-01',
      to: '2030-12-31',
      preset: null,
      noNull: true,
      off: true,
    };
    render(<Harness state={ready()} initial={[spud]} />);
    await unfold();
    await userEvent.click(screen.getByRole('button', { name: 'More for the Spud date filter' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the filter' }));
    const editor = screen.getByRole('region', { name: 'Spud date' });
    const line = [...editor.querySelectorAll('p')].find((p) =>
      p.textContent.startsWith('On, it would keep'),
    );
    // One spud in the range; the one with no date and the one with an impossible day would go.
    expect(line).toHaveTextContent(
      'On, it would keep 1 of 4 wells received. 2 have no spud date (a well not yet drilled has none), so they would be left out.',
    );
  });
});

describe('the layers column’s rows hold their names alone (F-503)', () => {
  it('a loaded layer’s row is its icon and its name, its date in the legend', () => {
    render(<Harness state={ready()} />);
    const name = screen.getByRole('button', { name: 'Wells' });
    expect(name).toHaveTextContent(/^Wells$/);
    const legend = screen.getByRole('region', { name: 'Legend' });
    expect(within(legend).getAllByText(/made up/).length).toBeGreaterThan(0);
  });

  it('a layer that could not be loaded says so in its row, with a warning sign', () => {
    render(<Harness state={{ phase: 'failed' }} />);
    const name = screen.getByRole('button', { name: /^Wells/ });
    expect(name).toHaveAccessibleName('Wells Could not be loaded');
    expect(within(name).getByTitle('Could not be loaded')).toBeInTheDocument();
  });
});

describe('the Symbol look in the legend and the editor (F-510-3b)', () => {
  const FLUIDS = [
    well('o1', { statusFluid: 'Crude Oil' }),
    well('o2', { statusFluid: 'Crude Oil' }),
    well('g', { statusFluid: 'Gas', statusClass: 'suspended' }),
    well('u', { statusFluid: null }),
  ];
  const rows = () => within(panel()).getByRole('group', { name: 'Wells by symbol, in view' });
  const row = (name: RegExp) => within(rows()).getByRole('button', { name });
  const last = (seen: ReturnType<typeof vi.fn>): unknown => seen.mock.lastCall?.[0];

  it('by default the legend keys every symbol with its switch and count, and no status marks', () => {
    render(<Harness state={ready(FLUIDS)} initialDisplay={DEFAULT_DISPLAY} />);
    const buttons = within(rows()).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Toggle all4',
      'Oil2',
      'Suspended Oil0',
      'Abandoned Oil0',
      'Gas0',
      'Suspended Gas1',
      'Abandoned Gas0',
      'Injection0',
      'Suspended Injection0',
      'Abandoned Injection0',
      'Source0',
      'Suspended Source0',
      'Abandoned Source0',
      'Dry or Abandoned0',
      'Location0',
      'Not classified1',
    ]);
    for (const b of buttons) expect(b).toHaveAttribute('aria-pressed', 'true');
    // Each row's symbol is drawn beside its name.
    expect(row(/^Oil/).querySelector('svg circle')).not.toBeNull();
    expect(within(panel()).queryByRole('list', { name: 'Wells by status, in view' })).toBeNull();
    expect(within(panel()).getByText(/never drawn as another/)).toBeVisible();
  });

  it('a row switches its wells off and on; Toggle all switches every row, part-ticked between', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(<Harness state={ready(FLUIDS)} initialDisplay={DEFAULT_DISPLAY} seenDisplay={seen} />);
    await user.click(row(/^Oil/));
    expect(last(seen)).toMatchObject({ hiddenSymbols: ['oil'] });
    expect(row(/^Oil/)).toHaveAttribute('aria-pressed', 'false');
    expect(row(/^Oil/)).toHaveTextContent('Off');
    expect(row(/^Toggle all/)).toHaveAttribute('aria-pressed', 'mixed');
    expect(row(/^Toggle all/)).toHaveTextContent('2');
    // Toggle all with some off switches every row back on.
    await user.click(row(/^Toggle all/));
    expect(last(seen)).toMatchObject({ hiddenSymbols: [] });
    expect(row(/^Toggle all/)).toHaveAttribute('aria-pressed', 'true');
    // With every row on, it switches every row off.
    await user.click(row(/^Toggle all/));
    expect((last(seen) as { hiddenSymbols: string[] }).hiddenSymbols).toHaveLength(15);
    expect(row(/^Toggle all/)).toHaveAttribute('aria-pressed', 'false');
    expect(row(/^Toggle all/)).toHaveTextContent('0');
    // Back on by its row, by keyboard.
    row(/^Gas/).focus();
    await user.keyboard('{Enter}');
    expect(row(/^Gas/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('a row switched off fades only its symbol: its words keep their contrast (F-510-3b-R1-02)', () => {
    const css = readFileSync('src/styles/app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]*\.symbol-row\.off[^{}]*)\{([^}]*)\}/g)];
    expect(rules.map((r) => r[1]?.trim())).toEqual(['.symbol-row.off > svg']);
    expect(rules[0]?.[2]).toMatch(/opacity: 0\.5/);
  });

  it('with the laterals on, the surface holes keep their symbols and switches; the laterals are keyed beside them (F-512, F-512-D1-06)', () => {
    const legend = (display: WellsDisplay, legs: LegsSummary | null = null) => {
      const { unmount } = render(
        <Harness state={ready(FLUIDS)} initialDisplay={display} zoom={10} legs={legs} />,
      );
      const switches = within(panel()).queryByRole('group', { name: 'Wells by symbol, in view' });
      const status = within(panel()).queryByRole('list', { name: 'Wells by status, in view' });
      const colours = within(panel()).queryByRole('list', { name: 'Colours' });
      const laterals = within(panel()).queryByRole('list', { name: 'Laterals' });
      const out = {
        switches: switches !== null,
        status: status !== null,
        colours: colours
          ? within(colours)
              .getAllByRole('listitem')
              .map((li) => li.textContent)
          : [],
        laterals: laterals
          ? within(laterals)
              .getAllByRole('listitem')
              .map((li) => [li.querySelector('svg') !== null, li.children[1]?.textContent])
          : null,
      };
      unmount();
      return out;
    };
    const on = { ...DEFAULT_DISPLAY, laterals: true, shade: false };
    // The default: the symbols with their switches, the laterals one colour, Black.
    expect(legend(on)).toEqual({
      switches: true,
      status: false,
      colours: ['Laterals: Black'],
      laterals: null,
    });
    // The laterals by status: their status colours keyed by name, without counts, beside the
    // symbols, and the planned line with them.
    const planned: LegsSummary = { paths: 3, planned: 2, omitted: 0 };
    const keyed = legend({ ...on, lateralsLook: LAT_STATUS }, planned);
    expect(keyed.switches).toBe(true);
    expect(keyed.status).toBe(false);
    expect(keyed.laterals).toHaveLength(8);
    expect(keyed.laterals?.slice(0, 7).every(([mark]) => mark)).toBe(true);
    expect(keyed.laterals?.[7]).toEqual([false, 'Planned line']);
    // One colour and a planned line: the line alone, in the laterals' list.
    expect(legend(on, planned).laterals).toEqual([[false, 'Planned line']]);
    // The surface holes off: the switches stay, for they still keep a well's lateral off
    // (F-512-R1-01).
    expect(legend({ ...on, holes: false })).toMatchObject({ switches: true, status: false });
    expect(legend({ ...on, holes: false, laterals: false }).switches).toBe(false);
    // With the shading on, they stay too: they filter it (F-514-D1-01).
    expect(legend({ ...on, holes: false, laterals: false, shade: true }).switches).toBe(true);
  });

  it('the editor draws the surface holes by Symbol by default; the laterals are not offered it', async () => {
    const user = userEvent.setup();
    render(<Harness state={ready(FLUIDS)} initialDisplay={DEFAULT_DISPLAY} />);
    await openEditor();
    const draw = within(editor()).getByRole('button', { name: 'Draw surface holes by: Symbol' });
    expect(within(editor()).getByText('Draw each well by')).toBeVisible();
    // Under Symbol, the switches; the note that stood there is gone (F-512).
    expect(
      within(editor()).getByRole('group', { name: 'Surface holes by symbol, in the editor' }),
    ).toBeVisible();
    expect(within(editor()).queryByText(/Light map, white on Satellite/)).toBeNull();
    expect(within(editor()).queryByText(/coloured by status/)).toBeNull();
    expect(within(editor()).getByRole('button', { name: /^Surface holes/ })).toHaveTextContent(
      'Symbol',
    );
    await user.click(draw);
    expect(
      within(within(editor()).getByRole('listbox', { name: 'Draw surface holes by' }))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['One colour', 'Symbol', 'Status']);
    await user.keyboard('{Escape}');
    // The laterals: one colour, Black, by default (F-512).
    await user.click(
      within(editor()).getByRole('button', { name: 'Colour laterals by: One colour' }),
    );
    expect(
      within(within(editor()).getByRole('listbox', { name: 'Colour laterals by' }))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['One colour', 'Status']);
  });
});

describe('the wells’ parts in the column and the editor (F-512)', () => {
  const FLUIDS = [
    well('o', { statusFluid: 'Crude Oil' }),
    well('g', { statusFluid: 'Gas', statusClass: 'suspended' }),
  ];
  const parts = () => screen.getByRole('group', { name: 'Parts of Wells' });
  const last = (seen: ReturnType<typeof vi.fn>): WellsDisplay =>
    seen.mock.lastCall?.[0] as WellsDisplay;

  it('under Wells: Surface holes unfolded to the switches, Laterals, and Bottom holes under them, its eye crossed while off', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(
      <Harness
        state={ready(FLUIDS)}
        initialDisplay={{ ...DEFAULT_DISPLAY, laterals: true }}
        seenDisplay={seen}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Unfold Wells' }));
    const p = within(parts());
    // The switches, the same setting as the legend's.
    const switches = p.getByRole('group', { name: 'Surface holes by symbol, in the column' });
    await user.click(within(switches).getByRole('button', { name: /^Oil/ }));
    expect(last(seen).hiddenSymbols).toEqual(['oil']);
    const legendOil = within(
      within(panel()).getByRole('group', { name: 'Wells by symbol, in view' }),
    ).getByRole('button', { name: /^Oil/ });
    expect(legendOil).toHaveAttribute('aria-pressed', 'false');
    // Bottom holes: on show under the laterals, off, in one click on.
    const bottoms = p.getByRole('button', { name: 'Show the bottom holes' });
    expect(bottoms).toHaveAttribute('aria-pressed', 'false');
    expect(bottoms.closest('.tree-part')).toHaveClass('off');
    expect(bottoms.closest('.tree-part')).toHaveTextContent('Off');
    await user.click(bottoms);
    expect(last(seen).bottoms).toBe(true);
    expect(bottoms).toHaveAttribute('aria-pressed', 'true');
    expect(
      p.getByRole('button', { name: 'Show the bottom holes', pressed: true }).closest('.tree-part'),
    ).toHaveTextContent('Dot');
    // The laterals' hint names their colour, Black by default; folded, Bottom holes goes.
    expect(
      p.getByRole('button', { name: 'Show the laterals', pressed: true }).closest('.tree-part'),
    ).toHaveTextContent('Black');
    await user.click(p.getByRole('button', { name: 'Fold the laterals' }));
    expect(p.queryByRole('button', { name: /the bottom holes$/ })).toBeNull();
    // The laterals off: no Bottom holes row and nothing to unfold.
    await user.click(p.getByRole('button', { name: 'Show the laterals', pressed: true }));
    expect(last(seen).laterals).toBe(false);
    expect(p.queryByRole('button', { name: /the laterals$/, expanded: true })).toBeNull();
    expect(p.queryByRole('button', { name: /bottom holes/ })).toBeNull();
    // The surface holes switched off by their eye.
    await user.click(p.getByRole('button', { name: 'Show the surface holes', pressed: true }));
    expect(last(seen).holes).toBe(false);
  });

  it('the surface holes fold to their switches only while drawn as symbols', async () => {
    const user = userEvent.setup();
    render(<Harness state={ready(FLUIDS)} initialDisplay={BY_STATUS} />);
    await user.click(screen.getByRole('button', { name: 'Unfold Wells' }));
    const p = within(parts());
    expect(p.queryByRole('group', { name: /in the column$/ })).toBeNull();
    expect(p.queryByRole('button', { name: /the surface holes$/, expanded: false })).toBeNull();
    expect(
      p
        .getByRole('button', { name: 'Show the surface holes', pressed: true })
        .closest('.tree-part'),
    ).toHaveTextContent('Status');
  });

  it('the editor’s Bottom holes: its switch, and the look from the searchable list, Dot by default', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(
      <Harness
        state={ready(FLUIDS)}
        initialDisplay={{ ...DEFAULT_DISPLAY, laterals: true }}
        seenDisplay={seen}
      />,
    );
    await openEditor();
    const section = within(editor()).getByRole('button', { name: /^Bottom holes/ });
    expect(section).toHaveTextContent('Off');
    await user.click(within(editor()).getByRole('switch', { name: 'Show the bottom holes' }));
    expect(last(seen).bottoms).toBe(true);
    expect(section).toHaveTextContent('Dot');
    await user.click(within(editor()).getByRole('button', { name: 'Draw bottom holes as: Dot' }));
    const list = within(editor()).getByRole('listbox', { name: 'Draw bottom holes as' });
    expect(
      within(list)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Dot', 'Small symbol', 'Grey symbol']);
    await user.click(within(list).getByRole('option', { name: 'Grey symbol' }));
    expect(last(seen).bottomsLook).toBe('grey');
    expect(section).toHaveTextContent('Grey symbol');
  });

  it('choosing a bottom holes’ look while they are off turns them on, the laterals on (F-512-R1-03)', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    render(
      <Harness
        state={ready(FLUIDS)}
        initialDisplay={{ ...DEFAULT_DISPLAY, laterals: true }}
        seenDisplay={seen}
      />,
    );
    await openEditor();
    await user.click(within(editor()).getByRole('button', { name: 'Draw bottom holes as: Dot' }));
    await user.click(within(editor()).getByRole('option', { name: 'Small symbol' }));
    expect(last(seen)).toMatchObject({ bottoms: true, bottomsLook: 'small' });
    expect(within(editor()).getByRole('button', { name: /^Bottom holes/ })).toHaveTextContent(
      'Small symbol',
    );
  });

  it('the editor’s Bottom holes, the laterals off: Off, and said to be drawn only with them', async () => {
    render(
      <Harness state={ready(FLUIDS)} initialDisplay={{ ...DEFAULT_DISPLAY, bottoms: true }} />,
    );
    await openEditor();
    expect(within(editor()).getByRole('button', { name: /^Bottom holes/ })).toHaveTextContent(
      'Off',
    );
    expect(within(editor()).getByText('Drawn only with the laterals.')).toBeVisible();
  });
});

describe('the laterals’ key on Satellite (F-512-BOT-01)', () => {
  it('Black laterals are keyed white on Satellite, as drawn, the planned line too; another swatch keeps its colour', () => {
    const legs: LegsSummary = { paths: 3, planned: 2, omitted: 0 };
    const key = (display: WellsDisplay, backdrop: 'light' | 'satellite') => {
      const { unmount } = render(
        <Harness
          state={ready([well('a')])}
          initialDisplay={display}
          legs={legs}
          zoom={10}
          backdrop={backdrop}
        />,
      );
      const row = within(within(panel()).getByRole('list', { name: 'Colours' })).getByText(
        /^Laterals:/,
      ).parentElement;
      const swatch = row?.querySelector<HTMLElement>('.one-swatch')?.style.background;
      const planned = panel().querySelector<HTMLElement>('.planned-swatch')?.style.borderTopColor;
      const text = row?.textContent;
      unmount();
      return { text, swatch, planned };
    };
    const on = { ...DEFAULT_DISPLAY, laterals: true, shade: false };
    const light = key(on, 'light');
    const sat = key(on, 'satellite');
    expect(light.text).toBe('Laterals: Black');
    expect(sat.text).toBe('Laterals: Black, white on Satellite');
    expect(sat.swatch).not.toBe(light.swatch);
    expect(sat.planned).toBe(sat.swatch);
    expect(light.planned).toBe(light.swatch);
    const teal = { ...on, lateralsLook: { ...DEFAULT_LATERALS_LOOK, one: 'teal' as const } };
    expect(key(teal, 'satellite')).toEqual(key(teal, 'light'));
  });
});
