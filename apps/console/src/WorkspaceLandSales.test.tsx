// The Land sales layer in the workspace (F-456-11), with a stand-in for the base map that keeps
// what is drawn and fires clicks on its layers. Made-up records only.

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { MapHandle } from './map/BaseMap';
import { LAND_DOTS_SOURCE, LAND_SALES_DOTS, LAND_SALES_FILL } from './landSales/mapLayer';
import { MADE_UP_PARCELS } from './landSales/madeUp';
import { PIPELINES_LAYER } from './pipelines/mapLayer';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { day } from './wells/format';
import { WELLS_LAYER } from './wells/mapLayer';
import { MADE_UP_WELLS } from './wells/madeUp';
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
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken="pk.made-up"
    />,
  );
};

/** Switches the layer on and waits for its dots (the map starts far out). */
async function switchOn() {
  await userEvent.click(screen.getByRole('button', { name: 'Show Land sales' }));
  await waitFor(() => {
    expect(host.current.features(LAND_DOTS_SOURCE).length).toBeGreaterThan(0);
  });
}

const clickParcel = (id: string, layer = LAND_SALES_DOTS) => {
  act(() => {
    host.current.fire('click', layer, {
      features: [{ properties: { id } }],
      point: { x: 1, y: 1 },
    });
  });
};

// A parcel from a sale older than the load's newest (F-456-11-R1-01).
const exact = MADE_UP_PARCELS.find((p) => !p.inexact && p.saleDate !== '2026-03-11');
const placed = MADE_UP_PARCELS.find((p) => p.inexact);
if (!exact || !placed) throw new Error('the made-up parcels lack a kind');
const LAST = 'Sale of 11 Mar 2026, loaded 12 Mar 2026 (made up)';
const PLACED = 'Placed on the grid by its land, not drawn by the publisher.';

describe('the Land sales layer in the workspace (F-456-11)', () => {
  it('starts off, asks nothing and draws nothing; its row comes last, the map’s order (F-491-2)', async () => {
    show();
    const column = screen.getByRole('complementary', { name: 'Layers' });
    const eyes = within(column)
      .getAllByRole('button', { name: /^Show (?!the )/ })
      .map((s) => s.getAttribute('aria-label'));
    // The Township grid is a map setting, not a layer (F-468).
    expect(eyes).toEqual(['Show Wells', 'Show Pipelines', 'Show Formations', 'Show Land sales']);
    expect(screen.getByRole('button', { name: 'Show Land sales' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(host.current.features(LAND_DOTS_SOURCE)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(screen.queryByRole('heading', { name: 'Land sales' })).toBeNull();
  });

  it('switched on: its dots drawn under the wells, its date in its legend, its row its name alone (F-503)', async () => {
    show();
    await switchOn();
    expect(host.current.order.indexOf(LAND_SALES_DOTS)).toBeLessThan(
      host.current.order.indexOf(WELLS_LAYER),
    );
    const column = screen.getByRole('complementary', { name: 'Layers' });
    expect(within(column).queryByText(LAST)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    const group = screen.getByRole('heading', { name: 'Land sales' }).parentElement;
    if (!group) throw new Error('no legend group');
    expect(within(group).getByText(LAST)).toBeVisible();
    expect(within(group).getByText('A parcel offered')).toBeVisible();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('with Land sales the only layer on, the legend shows it and no “no layer” line (F-456-11-D1-01)', async () => {
    show();
    await switchOn();
    // Wells is off at start (F-468).
    expect(screen.getByRole('button', { name: 'Show Wells' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(screen.getByRole('heading', { name: 'Land sales' })).toBeVisible();
    expect(screen.queryByText(/No layer is (on|shown)/)).toBeNull();
  });

  it('More for Land sales: its menu is the one its button controls (F-456-11-D1-03); each item not built yet', async () => {
    show();
    const opener = screen.getByRole('button', { name: 'More for Land sales' });
    await userEvent.click(opener);
    const menu = screen.getByRole('menu', { name: 'More for Land sales' });
    const controls = opener.getAttribute('aria-controls');
    expect(controls).toMatch(/^\S+$/);
    expect(document.getElementById(controls ?? '')).toBe(menu);
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Edit the layer' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Editing the Land sales layer is not built yet.',
    );
  });

  it('a click on a parcel opens it, coming soon, with its own sale’s date and its load’s, not the newest sale (F-456-11-R1-01); Escape closes it', async () => {
    show();
    await switchOn();
    clickParcel(exact.id);
    const panel = screen.getByRole('region', { name: exact.contractNo });
    expect(within(panel).getByText('Land sale parcel')).toBeVisible();
    expect(within(panel).getByText('Coming soon.')).toBeVisible();
    expect(within(panel).getByText(`Sale of ${day(exact.saleDate)}`)).toBeVisible();
    expect(within(panel).getByText('Loaded 12 Mar 2026 (made up)')).toBeVisible();
    expect(within(panel).queryByText(LAST)).toBeNull();
    expect(within(panel).getByText('Made-up records')).toBeVisible();
    expect(within(panel).queryByText(PLACED)).toBeNull();
    expect(document.getElementById('other-panel-title')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: exact.contractNo })).toBeNull();
    expect(screen.getByRole('region', { name: 'Map' })).toHaveFocus();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a parcel placed by its land says so (F13)', async () => {
    show();
    await switchOn();
    clickParcel(placed.id);
    const panel = screen.getByRole('region', { name: placed.contractNo });
    expect(within(panel).getByText(PLACED)).toBeVisible();
    await userEvent.click(within(panel).getByRole('button', { name: 'Close the parcel' }));
    expect(screen.queryByRole('region', { name: placed.contractNo })).toBeNull();
  });

  it('a click naming a parcel not held, or one with a well or a pipeline over it, opens nothing', async () => {
    show();
    await switchOn();
    clickParcel('999999');
    expect(document.getElementById('other-panel-title')).toBeNull();
    // A well's mark over the parcel, zoomed in where it is drawn (far out only the shading is,
    // F-514).
    host.current.zoom = 9;
    host.current.rendered.set(WELLS_LAYER, 1);
    clickParcel(exact.id, LAND_SALES_FILL);
    expect(document.getElementById('other-panel-title')).toBeNull();
    // Far out under the shading the same well is not drawn, so the parcel takes the click.
    host.current.zoom = 5;
    clickParcel(exact.id, LAND_SALES_FILL);
    expect(screen.getByRole('region', { name: exact.contractNo })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    host.current.rendered.set(WELLS_LAYER, 0);
    clickParcel(exact.id, LAND_SALES_FILL);
    expect(screen.getByRole('region', { name: exact.contractNo })).toBeVisible();
  });

  it('the parcel, the segment and the well share one place: picking one closes the other', async () => {
    show();
    await switchOn();
    await userEvent.click(screen.getByRole('button', { name: 'Show Pipelines' }));
    clickParcel(exact.id);
    expect(screen.getByRole('region', { name: exact.contractNo })).toBeVisible();
    const well = MADE_UP_WELLS[0];
    if (!well) throw new Error('no made-up well');
    act(() => {
      host.current.fire('click', WELLS_LAYER, { features: [{ properties: { uwi: well.uwi } }] });
    });
    expect(screen.queryByRole('region', { name: exact.contractNo })).toBeNull();
    clickParcel(placed.id);
    expect(screen.queryByRole('region', { name: well.uwi })).toBeNull();
    expect(screen.getByRole('region', { name: placed.contractNo })).toBeVisible();
    expect(host.current.order.indexOf(LAND_SALES_DOTS)).toBeLessThan(
      host.current.order.indexOf(PIPELINES_LAYER),
    );
  });
});
