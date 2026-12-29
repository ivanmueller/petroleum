// "Add a layer" in the workspace (F-481-1): a new workspace's column is empty and asks for nothing;
// a layer added is in the column, on, drawn and asked for; one not added is never drawn. With a
// stand-in for the base map that keeps what is drawn. Made-up records only.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { MapHandle } from './map/BaseMap';
import { PIPELINES_SOURCE } from './pipelines/mapLayer';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { MADE_UP_WELLS } from './wells/madeUp';
import { WELLS_SOURCE } from './wells/mapLayer';
import { Workspace } from './Workspace';

const host = { current: new FakeHost() };

vi.mock('./map/BaseMap', async (original) => {
  const real = await original<typeof import('./map/BaseMap')>();
  return {
    ...real,
    BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
      useEffect(() => {
        const noop = () => undefined;
        onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, fit: noop, layers: host.current });
      }, [onReady]);
      return <div className="map" role="region" aria-label="Map" tabIndex={-1} />;
    },
  };
});

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

const fetchSpy = vi.fn();
beforeEach(() => {
  host.current = new FakeHost();
  host.current.bounds = { west: -120, south: 49, east: -110, north: 60 };
  host.current.zoom = 5;
  fetchSpy.mockReset();
  vi.stubGlobal('fetch', fetchSpy);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 10, 10),
  ] as unknown as DOMRectList);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const show = () => {
  render(<Workspace me={me} onSignOut={() => undefined} mapboxToken="pk.made-up" />);
};
const column = () => screen.getByRole('complementary', { name: 'Layers' });
const plus = () => within(column()).getByRole('button', { name: 'Add a layer or a group' });
const openAdd = async () => {
  await userEvent.click(plus());
  await userEvent.click(screen.getByRole('menuitem', { name: 'Add a layer' }));
  return screen.getByRole('region', { name: 'Add a layer' });
};
const rowOf = (panel: HTMLElement, name: string) => {
  const row = within(panel)
    .getAllByRole('listitem')
    .find((li) => li.querySelector('.add-row-label')?.textContent === name);
  if (!row) throw new Error(`no row ${name}`);
  return row;
};

describe('Add a layer (F-481-1)', () => {
  it('starts with an empty column that asks for nothing and draws nothing', () => {
    show();
    expect(
      within(column()).getByText('No layers yet. Add one, or a group, with the plus above.'),
    ).toBeVisible();
    for (const name of ['Wells', 'Pipelines', 'Formations', 'Land sales'])
      expect(within(column()).queryByRole('button', { name: `Show ${name}` })).toBeNull();
    expect(host.current.features(PIPELINES_SOURCE)).toEqual([]);
    expect(host.current.features(WELLS_SOURCE)).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('lists every layer, those that can be added first, the rest not built yet and with no button', async () => {
    show();
    const panel = await openAdd();
    expect(
      within(panel).getByRole('searchbox', { name: 'Search layers or their fields' }),
    ).toHaveFocus();
    expect(within(panel).getByText('12 layers')).toBeVisible();
    const names = within(panel)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('.add-row-label')?.textContent);
    expect(names.slice(0, 4)).toEqual(['Formations', 'Land sales', 'Pipelines', 'Wells']);
    const rigs = rowOf(panel, 'Drilling rigs');
    expect(within(rigs).queryByRole('button')).toBeNull();
    expect(rigs).toHaveTextContent('Not built yet');
    // "Add & filter" on Wells only, the one layer with filters.
    expect(within(rowOf(panel, 'Pipelines')).queryByRole('button', { name: /filters/ })).toBeNull();
    expect(
      within(rowOf(panel, 'Wells')).getByRole('button', {
        name: 'Add Wells and choose its filters',
      }),
    ).toBeInTheDocument();
  });

  it('finds a layer by a field and says which; says when nothing matches', async () => {
    show();
    const panel = await openAdd();
    const box = within(panel).getByRole('searchbox', { name: 'Search layers or their fields' });
    await userEvent.type(box, '  OPERATOR ');
    expect(rowOf(panel, 'Wells')).toHaveTextContent('Field: Operator');
    expect(within(panel).getByText(/of 12 layers/)).toBeVisible();
    await userEvent.clear(box);
    await userEvent.type(box, 'no such layer');
    expect(within(panel).getByText('Nothing matches. Try another word.')).toBeVisible();
    expect(within(panel).getByText('0 of 12 layers')).toBeVisible();
  });

  it('adds a layer on, at the top of the column, draws it, keeps the panel open and counts it', async () => {
    show();
    const panel = await openAdd();
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Add Pipelines to your layers' }),
    );
    const eye = within(column()).getByRole('button', { name: 'Show Pipelines' });
    expect(eye).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      expect(host.current.features(PIPELINES_SOURCE).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('region', { name: 'Add a layer' })).toBeVisible();
    expect(within(panel).getByText('Pipelines added to your layers')).toBeInTheDocument();
    expect(rowOf(panel, 'Pipelines')).toHaveTextContent('1 already in your layers');
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Add Land sales to your layers' }),
    );
    // The last added on top (the board).
    const moves = within(column())
      .getAllByRole('button', { name: /^Move / })
      .map((b) => b.getAttribute('aria-label'));
    expect(moves).toEqual(['Move Land sales', 'Move Pipelines']);
    // The count is of the layers in the column, its eye off or not (F-481-1-D1-04).
    await userEvent.click(eye);
    expect(rowOf(panel, 'Pipelines')).toHaveTextContent('1 already in your layers');
    // Nothing else is drawn: the wells were not added.
    expect(host.current.features(WELLS_SOURCE)).toEqual([]);
    expect(screen.getByRole('button', { name: /^Save/ })).toBeInTheDocument();
  });

  it('a second Add of a layer says a second copy is not built, and changes nothing', async () => {
    show();
    const panel = await openAdd();
    await userEvent.click(within(panel).getByRole('button', { name: 'Add Wells to your layers' }));
    await userEvent.click(within(column()).getByRole('button', { name: 'Show Wells' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Add Wells to your layers' }));
    expect(screen.getByRole('status')).toHaveTextContent('A second Wells layer is not built yet.');
    // Its eye, turned off, stays off: nothing reset.
    expect(within(column()).getByRole('button', { name: 'Show Wells' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('Add & filter adds the Wells and shows Add a filter in the same place; back leads to the list', async () => {
    show();
    const panel = await openAdd();
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Add Wells and choose its filters' }),
    );
    expect(within(column()).getByRole('button', { name: 'Show Wells' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('region', { name: 'Add a layer' })).toBeNull();
    const heading = screen.getByRole('heading', { name: 'Add a filter' });
    expect(heading).toHaveFocus();
    expect(heading.closest('.edit-layer')).toHaveClass('attached');
    await userEvent.click(screen.getByRole('button', { name: 'Back to Add a layer' }));
    expect(screen.getByRole('region', { name: 'Add a layer' })).toBeVisible();
  });

  it('Add & filter with the Wells already added says a second copy is not built, and leaves their filters (F-481-1-R1-05)', async () => {
    show();
    const panel = await openAdd();
    await userEvent.click(within(panel).getByRole('button', { name: 'Add Wells to your layers' }));
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Add Wells and choose its filters' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('A second Wells layer is not built yet.');
    expect(screen.queryByRole('heading', { name: 'Add a filter' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Add a layer' })).toBeVisible();
  });

  it('Escape closes the panel and gives the focus back to the plus; hiding the column closes it', async () => {
    show();
    await openAdd();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Add a layer' })).toBeNull();
    expect(plus()).toHaveFocus();
    await openAdd();
    await userEvent.click(screen.getByRole('button', { name: 'Hide the layers' }));
    expect(screen.queryByRole('region', { name: 'Add a layer' })).toBeNull();
  });

  it('one panel at a time: a layer’s editor opened from its row closes Add a layer', async () => {
    show();
    const panel = await openAdd();
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Add Formations to your layers' }),
    );
    await userEvent.click(within(column()).getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(screen.queryByRole('region', { name: 'Add a layer' })).toBeNull();
  });

  it('a layer’s editor opened from its row stands against the column, and floats once the column is hidden (F-505)', async () => {
    show();
    const panel = await openAdd();
    await userEvent.click(within(panel).getByRole('button', { name: 'Add Wells to your layers' }));
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Add Formations to your layers' }),
    );
    for (const name of ['Wells', 'Formations']) {
      await userEvent.click(within(column()).getByRole('button', { name: `More for ${name}` }));
      await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
      const editor = screen.getByRole('heading', { name }).closest('.edit-layer');
      expect(editor).toHaveClass('attached');
      expect(editor).not.toHaveClass('glass');
    }
    await userEvent.click(screen.getByRole('button', { name: 'Hide the layers' }));
    const floating = screen.getByRole('heading', { name: 'Formations' }).closest('.edit-layer');
    expect(floating).toHaveClass('glass');
    expect(floating).not.toHaveClass('attached');
  });

  it('the map toolbar’s Add a layer opens the same panel, the column shown if it was hidden', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Hide the layers' }));
    await userEvent.click(
      within(screen.getByRole('toolbar', { name: 'Map tools' })).getByRole('button', {
        name: 'Add a layer',
      }),
    );
    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Add a layer' })).toBeVisible();
  });

  it('choosing an operator in the search adds the Wells, filtered to it, when not in the column', async () => {
    show();
    const first = MADE_UP_WELLS.find((w) => w.licensee);
    const operator = first?.licensee;
    if (!operator) throw new Error('no operator');
    await userEvent.type(
      screen.getByRole('combobox', { name: 'Search wells, licences and operators' }),
      operator,
    );
    await userEvent.keyboard('{ArrowDown}');
    const options = screen.getAllByRole('option');
    const at = options.findIndex((o) => o.textContent.startsWith(operator));
    for (let i = 1; i <= at; i += 1) await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{Enter}');
    expect(within(column()).getByRole('button', { name: 'Show Wells' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByText(`Wells added and filtered to the operator ${operator}`),
    ).toBeInTheDocument();
  });
});
