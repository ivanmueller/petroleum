// Show where I am in the workspace (F6; F-456-13), with a stand-in for the base map that hands the
// move on to the layers as Mapbox would, and a stand-in for the browser's position. Made-up
// positions only.

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { MapHandle } from './map/BaseMap';
import { WHERE_I_AM_ZOOM } from './map/whereIAm';
import { ME } from './test/fakeAuth';
import { Workspace } from './Workspace';

const noop = () => undefined;
type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const emit = (event: string) => {
  for (const listener of listeners.get(event) ?? []) listener();
};
/** The map's view after a move: a box around where the map went. */
let view: { west: number; south: number; east: number; north: number } | null = null;
const zoomTo = vi.fn<MapHandle['zoomTo']>((lon, lat) => {
  view = { west: lon - 0.2, south: lat - 0.1, east: lon + 0.2, north: lat + 0.1 };
  emit('moveend');
});
const handle: MapHandle = {
  zoomIn: noop,
  zoomOut: noop,
  zoomTo,
  layers: {
    gl: {
      getBounds: () =>
        view && {
          getWest: () => view?.west ?? 0,
          getSouth: () => view?.south ?? 0,
          getEast: () => view?.east ?? 0,
          getNorth: () => view?.north ?? 0,
        },
      getZoom: () => (view ? WHERE_I_AM_ZOOM : 5),
      on: (event: string, listener: Listener) => {
        const set = listeners.get(event) ?? new Set<Listener>();
        set.add(listener);
        listeners.set(event, set);
      },
      off: (event: string, listener: Listener) => {
        listeners.get(event)?.delete(listener);
      },
      hasImage: () => false,
      addImage: noop,
      getSource: () => undefined,
      addSource: noop,
      getLayer: () => undefined,
      addLayer: noop,
      setLayoutProperty: noop,
      setFilter: () => undefined,
      setPaintProperty: () => undefined,
    },
    pick: {
      on: noop,
      off: noop,
      getCanvas: () => ({ style: { cursor: '' } }),
      queryRenderedFeatures: () => [],
    },
    isStyled: () => false,
    onStyled: () => noop,
  },
};

vi.mock('./map/BaseMap', async (original) => {
  const real = await original<typeof import('./map/BaseMap')>();
  return {
    ...real,
    BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
      useEffect(() => {
        onReady(handle);
      }, [onReady]);
      return <div className="map" tabIndex={-1} />;
    },
  };
});

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

type Ok = (position: GeolocationPosition) => void;
type Fail = (error: GeolocationPositionError) => void;
/** The browser's answer, given when the test says. */
let answer: { ok: Ok; fail: Fail } | null = null;
const getCurrentPosition = vi.fn((ok: Ok, fail: Fail) => {
  answer = { ok, fail };
});
const at = (longitude: number, latitude: number) =>
  ({ coords: { longitude, latitude } }) as GeolocationPosition;

const fetchSpy = vi.fn();
beforeEach(() => {
  listeners.clear();
  view = null;
  answer = null;
  zoomTo.mockClear();
  getCurrentPosition.mockClear();
  fetchSpy.mockReset();
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('XMLHttpRequest', vi.fn());
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition },
  });
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 10, 10),
  ] as unknown as DOMRectList);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const show = () => render(<Workspace me={me} onSignOut={noop} mapboxToken="pk.made-up" />);
const button = () => screen.getByRole('button', { name: 'Show where I am' });

describe('Show where I am in the workspace (F-456-13)', () => {
  it('asks nothing on load; a click asks once and moves the map there, and nothing reaches the Worker', async () => {
    show();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await userEvent.click(button());
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(button()).toHaveAttribute('aria-busy', 'true');
    act(() => {
      answer?.ok(at(-113.25, 53.75));
    });
    expect(zoomTo).toHaveBeenCalledTimes(1);
    const [lon, lat, padding, zoom] = zoomTo.mock.calls[0] ?? [];
    expect([lon, lat, zoom]).toEqual([-113.25, 53.75, WHERE_I_AM_ZOOM]);
    expect(padding).toEqual(expect.objectContaining({ top: 0 }));
    expect(screen.getByRole('status')).toHaveTextContent('The map shows where you are.');
    expect(button()).toHaveAttribute('aria-busy', 'false');
    // The move went through the layers, as any move does, and nothing was asked of the Worker.
    expect(listeners.get('moveend')?.size ?? 0).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(XMLHttpRequest).not.toHaveBeenCalled();
    // Nothing of the position is kept in the page's storage or its address.
    for (const store of [localStorage, sessionStorage])
      for (let i = 0; i < store.length; i += 1)
        expect(store.getItem(store.key(i) ?? '')).not.toContain('53.75');
    expect(window.location.href).not.toContain('53.75');
  });

  it('a second click while the browser has not answered asks nothing more', async () => {
    show();
    await userEvent.click(button());
    await userEvent.click(button());
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it('a refusal says so and leaves the map where it is; a click after asks again', async () => {
    show();
    await userEvent.click(button());
    act(() => {
      answer?.fail({ code: 1 } as GeolocationPositionError);
    });
    expect(zoomTo).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your browser did not share your position.',
    );
    await userEvent.click(button());
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });

  it('an answer after the workspace is gone (sign-out) moves nothing', async () => {
    const { unmount } = show();
    await userEvent.click(button());
    unmount();
    expect(() => {
      answer?.ok(at(-113.25, 53.75));
    }).not.toThrow();
    expect(zoomTo).not.toHaveBeenCalled();
  });

  it('the layer’s editor and the Layers panel are kept clear of the point (F-456-13-D1-01)', async () => {
    show();
    const rect = (left: number, width: number) => new DOMRect(left, 0, width, 600);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('map')) return rect(56, 844);
      if (this.classList.contains('layers-panel')) return rect(68, 284);
      if (this.classList.contains('edit-layer')) return rect(364, 288);
      return rect(0, 0);
    });
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Wells' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(document.querySelector('.stage .edit-layer')).not.toBeNull();
    await userEvent.click(button());
    act(() => {
      answer?.ok(at(-113.25, 53.75));
    });
    // A 900 pixel window: the editor spans 308 to 596 of the map's 844; the point goes right of it.
    expect(zoomTo.mock.calls[0]?.[2]).toEqual({ top: 0, bottom: 0, left: 596, right: 0 });
  });
});
