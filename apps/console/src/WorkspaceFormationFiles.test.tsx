// The Formations layer on its real source (F-475-5c, G7): the workspace asks the outline files kept
// with the app, with a stand-in for the base map and for the fetch. The files' contents are made up.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import { FORMATION_ZONES_SOURCE, FORMATIONS_SOURCE } from './formations/mapLayer';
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

const OVAL = [
  [-112, 52],
  [-112, 53],
  [-111, 53],
  [-112, 52],
];
const FILE = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [OVAL] } },
  ],
};

const show = () => {
  render(<Workspace me={me} onSignOut={() => undefined} mapboxToken="pk.made-up" />);
};

describe('the Formations layer on the files (F-475-5c)', () => {
  it('asks the file address of the app for the Duvernay once switched on, and draws it with no zones', async () => {
    fetchSpy.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(FILE))));
    show();
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    expect(fetchSpy).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('switch', { name: 'Show Formations' }));
    await waitFor(() => {
      expect(host.current.features(FORMATIONS_SOURCE)).toHaveLength(1);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/outlines/duvernay.geojson');
    expect(host.current.features(FORMATION_ZONES_SOURCE)).toHaveLength(0);
    expect(screen.queryByText('Outlines and zones made up')).toBeNull();
    // No load-date or caveat wording on the layer (the owner, 2026-12-06, F-483).
    expect(screen.queryByText(/load date|full extent|Version 4/)).toBeNull();
  });

  it('draws nothing of a file that is refused, and says it could not be loaded', async () => {
    fetchSpy.mockImplementation(() => Promise.resolve(new Response('', { status: 404 })));
    show();
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Show Formations' }));
    await waitFor(() => {
      expect(screen.getAllByText('Could not be loaded').length).toBeGreaterThan(0);
    });
    expect(host.current.features(FORMATIONS_SOURCE)).toEqual([]);
  });
});
