// The wells drawn as legs in the workspace (F-475-3), with a stand-in for the base map that keeps
// what is drawn and answers what is under a point. Made-up records only.

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { MapHandle } from './map/BaseMap';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { MADE_UP_WELLS } from './wells/madeUp';
import {
  HOVER_LINE,
  LEGS_LINE,
  LEGS_SURFACE,
  NONE_LIT,
  WELLS_LEGS_SOURCE,
  WELLS_SOURCE,
} from './wells/mapLayer';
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

const legWell = MADE_UP_WELLS.find((w) => w.path);
if (!legWell) throw new Error('the made-up wells have no path');

/** Wells on, then Legs chosen in Edit the layer. */
const legs = async () => {
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken="pk.made-up"
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
  await waitFor(() => {
    expect(host.current.features(WELLS_SOURCE).length).toBeGreaterThan(0);
  });
  await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
  await userEvent.click(screen.getByRole('switch', { name: 'Show the laterals' }));
};

describe('the wells as legs in the workspace (F-475-3)', () => {
  it('Laterals draws the legs from the wells held, asks for nothing more, and off draws the marks back', async () => {
    await legs();
    const asked = fetchSpy.mock.calls.length;
    await waitFor(() => {
      expect(host.current.features(WELLS_LEGS_SOURCE).length).toBeGreaterThan(0);
    });
    expect(host.current.features(WELLS_SOURCE)).toHaveLength(0);
    const roles = (
      host.current.features(WELLS_LEGS_SOURCE) as { properties: { role: string } }[]
    ).map((f) => f.properties.role);
    expect(roles).toContain('path');
    expect(roles).toContain('planned');
    // The legend lists the planned lines drawn, by their geometry.
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(screen.getByText('Planned line')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Hide the laterals' }));
    expect(host.current.features(WELLS_LEGS_SOURCE)).toHaveLength(0);
    expect(host.current.features(WELLS_SOURCE).length).toBeGreaterThan(0);
    expect(fetchSpy.mock.calls).toHaveLength(asked);
  });

  it('Planned legs off takes the planned lines out and keeps every surface hole', async () => {
    await legs();
    await userEvent.click(screen.getByRole('checkbox', { name: /Planned legs, dashed/ }));
    await waitFor(() => {
      const roles = (
        host.current.features(WELLS_LEGS_SOURCE) as { properties: { role: string } }[]
      ).map((f) => f.properties.role);
      expect(roles).not.toContain('planned');
      expect(roles.filter((r) => r === 'surface').length).toBe(
        MADE_UP_WELLS.filter((w) => w.surface).length,
      );
    });
  });

  it('a click on a leg opens its well’s panel, and the pointer over it lights only that leg', async () => {
    await legs();
    // Zoomed in where the laterals are drawn: far out a leg is no hit (F-514-D1-03).
    host.current.zoom = 9;
    host.current.gl.addLayer({ id: LEGS_LINE });
    host.current.pick.queryRenderedFeatures = (_p, { layers }) =>
      layers.includes(LEGS_LINE) ? [{ properties: { uwi: legWell.uwi } }] : [];
    act(() => {
      host.current.fire('mousemove', LEGS_LINE, { point: { x: 1, y: 1 } });
    });
    expect(host.current.canvas.style.cursor).toBe('pointer');
    expect(host.current.layers.get(HOVER_LINE)?.filter).not.toEqual(NONE_LIT);
    act(() => {
      host.current.fire('click', LEGS_LINE, { point: { x: 1, y: 1 }, originalEvent: {} });
    });
    expect(await screen.findByRole('heading', { name: legWell.uwi })).toBeInTheDocument();
    expect(LEGS_SURFACE).toBeTruthy();
  });
});
