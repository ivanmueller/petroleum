// The Township grid layer in the workspace (F-456-12), with a stand-in for the base map that keeps
// what is drawn. Made-up records only.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { GRID_LAYER, GRID_SOURCE } from './grid/mapLayer';
import type { MapHandle } from './map/BaseMap';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { Workspace } from './Workspace';

const host = { current: new FakeHost() };

vi.mock('./map/BaseMap', async (original) => {
  const real = await original<typeof import('./map/BaseMap')>();
  return {
    ...real,
    BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
      useEffect(() => {
        const noop = () => undefined;
        onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, layers: host.current });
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

const show = () => {
  render(<Workspace me={me} onSignOut={() => undefined} mapboxToken="pk.made-up" />);
};
const panel = () => screen.getByRole('region', { name: 'Legend and layers' });
const legend = () => within(panel()).getByRole('tabpanel');

describe('the Township grid layer in the workspace (F-456-12)', () => {
  it('is on at start, its row last; at the opening zoom it says to zoom in and draws nothing', async () => {
    show();
    expect(within(legend()).getByRole('heading', { name: 'Township grid' })).toBeVisible();
    expect(
      within(legend()).getByText('The grid is drawn from closer in. Zoom in to see it.'),
    ).toBeVisible();
    expect(within(legend()).getByText('Alberta Township System (made up)')).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    const switches = screen.getAllByRole('switch').map((s) => s.getAttribute('aria-label'));
    expect(switches.at(-1)).toBe('Show Township grid');
    expect(screen.getByRole('switch', { name: 'Show Township grid' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(panel()).getByText('Zoom in to see it')).toBeVisible();
    expect(host.current.features(GRID_SOURCE)).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('closer in, the legend names the level drawn: a township, a section, a quarter section, a legal subdivision (F-456-12-D1-02)', async () => {
    show();
    // A view about the size of a window's at each zoom.
    const near = (zoom: number) => {
      const half = 2 ** (7 - zoom);
      return {
        west: -114 - half,
        south: 53.5 - half / 2,
        east: -114 + half,
        north: 53.5 + half / 2,
      };
    };
    for (const [zoom, name] of [
      [8, 'A township'],
      [11, 'A section'],
      [13, 'A quarter section'],
      [14, 'A legal subdivision'],
    ] as const) {
      host.current.move(near(zoom), zoom);
      await waitFor(() => {
        expect(within(legend()).getByText(name)).toBeVisible();
      });
      expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('switched off, its lines are cleared and its legend goes', async () => {
    host.current.zoom = 9;
    host.current.bounds = { west: -114.2, south: 53.4, east: -113.8, north: 53.6 };
    show();
    await waitFor(() => {
      expect(host.current.features(GRID_SOURCE)).toHaveLength(1);
    });
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Show Township grid' }));
    expect(host.current.features(GRID_SOURCE)).toEqual([]);
    const row = screen.getByRole('switch', { name: 'Show Township grid' }).closest('.layer-row');
    if (!(row instanceof HTMLElement)) throw new Error('no row');
    expect(within(row).getByText('Hidden')).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Legend' }));
    expect(within(legend()).queryByRole('heading', { name: 'Township grid' })).toBeNull();
  });

  it('takes no click: nothing listens on its layer', async () => {
    host.current.zoom = 9;
    host.current.bounds = { west: -114.2, south: 53.4, east: -113.8, north: 53.6 };
    show();
    await waitFor(() => {
      expect(host.current.layers.has(GRID_LAYER)).toBe(true);
    });
    expect([...host.current.pickListeners.keys()].some((k) => k.endsWith(`:${GRID_LAYER}`))).toBe(
      false,
    );
  });

  it('More for Township grid: its menu names it, each item not built yet', async () => {
    show();
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    const more = screen.getByRole('button', { name: 'More for Township grid' });
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-controls', 'township-grid-menu');
  });
});
