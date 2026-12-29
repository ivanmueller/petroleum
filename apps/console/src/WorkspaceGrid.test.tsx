// The Township grid in the workspace (F-456-12), a map setting since F-468, with a stand-in for the
// base map that keeps what is drawn. Made-up records only.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { GridSource } from './grid/answer';
import { madeUpGridSource } from './grid/madeUp';
import { GRID_LAYER, GRID_SOURCE } from './grid/mapLayer';
import type { LandSalesSource } from './landSales/answer';
import { madeUpLandSalesSource } from './landSales/madeUp';
import type { MapHandle } from './map/BaseMap';
import type { PipelinesSource } from './pipelines/answer';
import { madeUpPipelinesSource } from './pipelines/madeUp';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import type { WellsSource } from './wells/answer';
import { madeUpSource } from './wells/madeUp';
import { Workspace } from './Workspace';
import { FOUR_ROWS } from './test/rows';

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
  // The opening view's zoom (map/baseMap.ts).
  host.current.zoom = 4.6;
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

/** The four layers' sources, the made-up records behind a count of every call (F-468-D1-03). */
function counted(grid: GridSource = madeUpGridSource()) {
  const wells = madeUpSource();
  const pipes = madeUpPipelinesSource();
  const sales = madeUpLandSalesSource();
  const calls = { wellsInBox: 0, allWells: 0, pipes: 0, salesInBox: 0, salesDots: 0, grid: 0 };
  const sources = {
    wellsSource: {
      ...wells,
      wellsInBox: (box, signal) => {
        calls.wellsInBox += 1;
        return wells.wellsInBox(box, signal);
      },
      allWells: () => {
        calls.allWells += 1;
        const all = wells.allWells?.();
        if (!all) throw new Error('the made-up wells hold the whole layer');
        return all;
      },
    } satisfies WellsSource,
    pipelinesSource: {
      madeUp: pipes.madeUp,
      square: (tile, level, signal) => {
        calls.pipes += 1;
        return pipes.square(tile, level, signal);
      },
    } satisfies PipelinesSource,
    landSalesSource: {
      madeUp: sales.madeUp,
      inBox: (box, signal) => {
        calls.salesInBox += 1;
        return sales.inBox(box, signal);
      },
      dots: (signal) => {
        calls.salesDots += 1;
        return sales.dots(signal);
      },
    } satisfies LandSalesSource,
    gridSource: {
      madeUp: grid.madeUp,
      square: (tile, level, signal) => {
        calls.grid += 1;
        return grid.square(tile, level, signal);
      },
    } satisfies GridSource,
  };
  return { calls, sources };
}

const show = (sources: Partial<ReturnType<typeof counted>['sources']> = {}) => {
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken="pk.made-up"
      {...sources}
    />,
  );
};
const column = () => screen.getByRole('complementary', { name: 'Layers' });
const legend = () => screen.getByRole('region', { name: 'Legend' });
const settingsButton = () => screen.getByRole('button', { name: 'Map settings' });
const settings = () => screen.getByRole('group', { name: 'Map settings' });
const gridSwitch = () => within(settings()).getByRole('switch', { name: 'Township grid' });
/** A view the grid draws: about a window's width at zoom 9, in Alberta. */
const closeIn = () => {
  host.current.zoom = 9;
  host.current.bounds = { west: -114.2, south: 53.4, east: -113.8, north: 53.6 };
};

describe('the Township grid, a map setting (F-468)', () => {
  it('is on at start, in Map settings under Light and Satellite, and is neither in Layers nor in the Legend', async () => {
    show();
    expect(within(column()).queryByText(/Township grid/)).toBeNull();
    expect(within(column()).queryByRole('switch', { name: /Township grid/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(within(legend()).queryByText(/Township grid/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(settingsButton()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(settingsButton());
    expect(settingsButton()).toHaveAttribute('aria-expanded', 'true');
    // In the order Tab takes them.
    const parts = [...settings().querySelectorAll('button')].map(
      (b) => b.getAttribute('aria-label') ?? b.textContent,
    );
    expect(parts).toEqual(['Light', 'Satellite', 'Township grid']);
    expect(gridSwitch()).toHaveAttribute('aria-checked', 'true');
    // At the opening zoom the grid is drawn from closer in.
    expect(within(settings()).getByText('Zoom in to see it')).toBeVisible();
    expect(host.current.features(GRID_SOURCE)).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('at the opening view, no layer’s source is asked for anything; Search alone reads the whole made-up layer (F-468-D1-03)', async () => {
    const { calls, sources } = counted();
    show(sources);
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    await waitFor(() => {
      expect(
        within(legend()).getByText('No layer is on. Show one in the layers column, or add one.'),
      ).toBeVisible();
    });
    expect(calls).toMatchObject({ wellsInBox: 0, pipes: 0, salesInBox: 0, salesDots: 0, grid: 0 });
    // The whole layer, held in memory, for Search and the table's All (Workspace.tsx).
    expect(calls.allWells).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('in a view the grid draws, only the grid’s squares are asked for and drawn (F-468-D1-03)', async () => {
    closeIn();
    const { calls, sources } = counted();
    show(sources);
    await waitFor(() => {
      expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    });
    expect(calls.grid).toBeGreaterThan(0);
    expect(calls).toMatchObject({ wellsInBox: 0, pipes: 0, salesInBox: 0, salesDots: 0 });
    await userEvent.click(settingsButton());
    expect(within(settings()).getByText('Alberta Township System (made up)')).toBeVisible();
  });

  it('switched off in Map settings its lines are cleared and it says Hidden; on again, they come back', async () => {
    closeIn();
    show();
    await waitFor(() => {
      expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    });
    await userEvent.click(settingsButton());
    await userEvent.click(gridSwitch());
    // The switch leaves Map settings open.
    expect(gridSwitch()).toHaveAttribute('aria-checked', 'false');
    expect(host.current.features(GRID_SOURCE)).toEqual([]);
    expect(within(settings()).getByText('Hidden')).toBeVisible();
    await userEvent.click(gridSwitch());
    await waitFor(() => {
      expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    });
  });

  it('a view that failed says so in Map settings, and Try again asks again and draws', async () => {
    closeIn();
    const made = madeUpGridSource();
    let fail = true;
    const flaky: GridSource = {
      madeUp: made.madeUp,
      square: (tile, level, signal) =>
        fail ? Promise.reject(new Error('refused')) : made.square(tile, level, signal),
    };
    show({ gridSource: flaky });
    await userEvent.click(settingsButton());
    await waitFor(() => {
      expect(within(settings()).getByText('Could not be loaded')).toBeVisible();
    });
    expect(host.current.features(GRID_SOURCE)).toEqual([]);
    fail = false;
    // With the keyboard: the focus stays in Map settings, on the grid's switch (F-468-R1-01).
    within(settings()).getByRole('button', { name: 'Try again' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(gridSwitch()).toHaveFocus();
    await waitFor(() => {
      expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    });
    expect(within(settings()).queryByRole('button', { name: 'Try again' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Map settings' })).toBeNull();
    expect(settingsButton()).toHaveFocus();
  });

  it('a switch of workspace keeps its lines and asks for nothing more', async () => {
    closeIn();
    const { calls, sources } = counted();
    show(sources);
    await waitFor(() => {
      expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    });
    const asked = calls.grid;
    await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
    expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    expect(calls.grid).toBe(asked);
  });

  it('the keyboard: the focus goes to the base map chosen, Tab reaches Satellite and the grid; Escape, or a base map chosen, closes it with the focus back on Map settings (F-468-D1-02)', async () => {
    show();
    settingsButton().focus();
    await userEvent.keyboard('{Enter}');
    expect(within(settings()).getByRole('button', { name: 'Light' })).toHaveFocus();
    await userEvent.tab();
    expect(within(settings()).getByRole('button', { name: 'Satellite' })).toHaveFocus();
    await userEvent.tab();
    expect(gridSwitch()).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(gridSwitch()).toHaveAttribute('aria-checked', 'false');
    expect(gridSwitch()).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Map settings' })).toBeNull();
    expect(settingsButton()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('group', { name: 'Map settings' })).toBeNull();
    expect(settingsButton()).toHaveFocus();
    expect(document.querySelector('.app')).toHaveClass('sat');
    // Opened again, the focus goes to Satellite, now chosen.
    await userEvent.keyboard('{Enter}');
    expect(within(settings()).getByRole('button', { name: 'Satellite' })).toHaveFocus();
  });

  it('takes no click: nothing listens on its layer', async () => {
    closeIn();
    show();
    await waitFor(() => {
      expect(host.current.layers.has(GRID_LAYER)).toBe(true);
    });
    expect([...host.current.pickListeners.keys()].some((k) => k.endsWith(`:${GRID_LAYER}`))).toBe(
      false,
    );
  });
});
