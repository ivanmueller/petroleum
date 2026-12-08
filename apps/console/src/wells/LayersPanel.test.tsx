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

function Harness({
  state,
  initial = [],
  onNotBuilt = () => undefined,
  seen,
  layerOperators,
  onViewData,
  legs = null,
  seenDisplay,
  initialDisplay = DEFAULT_DISPLAY,
}: {
  initialDisplay?: WellsDisplay;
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
        legs={legs}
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
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Status' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to the filters' }));
    expect(within(editor()).getByRole('heading', { name: 'Add a filter' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the layer' }));
    expect(within(editor()).getByRole('heading', { name: 'Wells' })).toBeVisible();
  });

  it('a spud date range leaves out wells with no real spud date, and a backwards range keeps none', async () => {
    const seen = vi.fn();
    render(<Harness state={ready()} seen={seen} />);
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /^Spud date/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /^Operator/ }));
    const zed = screen.getByRole('checkbox', { name: /Operator Zed/ });
    expect(zed).toBeChecked();
    expect(zed.closest('label')).toHaveTextContent('Operator Zed0');
  });

  it('a cut answer says its counts are of the wells received (F-456-6-D1-03)', async () => {
    render(<Harness state={ready(WELLS, true)} initial={[{ kind: 'status', values: [] }]} />);
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /^Status/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /^Status/ }));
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
    await openEditor();
    await userEvent.click(screen.getByRole('button', { name: /Add a filter/ }));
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
    await userEvent.click(screen.getByRole('button', { name: /^Status/ }));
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

  it('offers Dots and Legs, Dots chosen, and the Planned lines switch only under Legs', async () => {
    const seen = vi.fn();
    const user = await open({ state: ready([well('a')]), seenDisplay: seen });
    expect(screen.getByRole('button', { name: 'Dots' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Legs' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('switch', { name: 'Planned lines' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Legs' }));
    expect(seen).toHaveBeenLastCalledWith({ showAs: 'legs', planned: true, shade: true });
    expect(screen.getByRole('button', { name: 'Legs' })).toHaveAttribute('aria-pressed', 'true');
    const planned = screen.getByRole('switch', { name: 'Planned lines' });
    expect(planned).toHaveAttribute('aria-checked', 'true');
    await user.click(planned);
    expect(seen).toHaveBeenLastCalledWith({ showAs: 'legs', planned: false, shade: true });
    expect(screen.getByRole('switch', { name: 'Planned lines' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await user.click(screen.getByRole('button', { name: 'Dots' }));
    expect(seen).toHaveBeenLastCalledWith({ showAs: 'dots', planned: false, shade: true });
    expect(screen.queryByRole('switch', { name: 'Planned lines' })).toBeNull();
  });

  it('has a Shading when zoomed out switch, on, under Dots and under Legs (F-475-4)', async () => {
    const seen = vi.fn();
    const user = await open({ state: ready([well('a')]), seenDisplay: seen });
    const shade = screen.getByRole('switch', { name: 'Shading when zoomed out' });
    expect(shade).toHaveAttribute('aria-checked', 'true');
    await user.click(shade);
    expect(seen).toHaveBeenLastCalledWith({ showAs: 'dots', planned: true, shade: false });
    expect(screen.getByRole('switch', { name: 'Shading when zoomed out' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await user.click(screen.getByRole('button', { name: 'Legs' }));
    expect(screen.getByRole('switch', { name: 'Shading when zoomed out' })).toBeVisible();
  });

  it('the legend names the shading only while it is on, says when it is of the wells loaded, and the far-out note follows it (F-475-4)', () => {
    const wells = [well('a')];
    const { unmount } = render(
      <Harness
        state={ready(wells, true)}
        initialDisplay={{ showAs: 'legs', planned: true, shade: true }}
      />,
    );
    expect(screen.getByRole('list', { name: 'Shading' })).toBeVisible();
    expect(screen.getByText(/stronger where wells are denser/)).toBeVisible();
    expect(screen.getByText(/shading is drawn from the wells loaded/)).toBeVisible();
    expect(screen.getByText(/farther out the shading shows/)).toBeVisible();
    unmount();
    render(
      <Harness
        state={ready(wells, true)}
        initialDisplay={{ showAs: 'legs', planned: true, shade: false }}
      />,
    );
    expect(screen.queryByRole('list', { name: 'Shading' })).toBeNull();
    expect(screen.queryByText(/shading is drawn/)).toBeNull();
    expect(screen.getByText(/farther out only the dots show/)).toBeVisible();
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
        initialDisplay={{ showAs: 'legs', planned: true, shade: true }}
      />,
    );
    expect(screen.getByText('Planned line')).toBeInTheDocument();
    expect(screen.getByText('1,234')).toBeInTheDocument();
    // The count is of lines made for the map, which hides them far out (F-475-3-R1-02).
    expect(screen.getByText(/Lines show when zoomed in/)).toBeInTheDocument();
    // It says nothing of the well's status: a drilling well may have a plan (D1-04).
    expect(screen.queryByText(/not drilled yet/i)).toBeNull();
  });

  it('no planned line is listed with Planned lines off or none drawn', () => {
    const wells = [well('a')];
    const { unmount } = render(
      <Harness
        state={ready(wells)}
        legs={{ paths: 1, planned: 0, omitted: 0 }}
        initialDisplay={{ showAs: 'legs', planned: true, shade: true }}
      />,
    );
    expect(screen.queryByText('Planned line')).toBeNull();
    unmount();
    render(
      <Harness
        state={ready(wells)}
        legs={{ paths: 1, planned: 4, omitted: 0 }}
        initialDisplay={{ showAs: 'legs', planned: false, shade: true }}
      />,
    );
    expect(screen.queryByText('Planned line')).toBeNull();
  });

  it('says so when the budget left legs as dots', () => {
    render(
      <Harness
        state={ready([well('a')])}
        legs={{ paths: 5, planned: 0, omitted: 2 }}
        initialDisplay={{ showAs: 'legs', planned: true, shade: true }}
      />,
    );
    expect(screen.getByText(/2 are shown as dots/)).toBeInTheDocument();
  });
});
