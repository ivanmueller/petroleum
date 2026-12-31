import { readFileSync } from 'node:fs';

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BASE_MAP_LIGHT, BASE_MAP_TERRAIN as T } from '../styles/tokens';
import { BaseMap, type MapHandle } from './BaseMap';

type Handler = (event?: unknown) => void;

/** A stand-in for Mapbox's map: it only remembers its handlers, and the test fires them. */
class FakeMap {
  static last: FakeMap | null = null;
  handlers = new Map<string, Handler[]>();
  removed = false;
  constructor(readonly options: { cooperativeGestures?: boolean; style?: string } = {}) {
    FakeMap.last = this;
  }
  setCooperativeGestures = vi.fn<(on: boolean) => void>();
  canvases = document.createElement('div');
  getCanvasContainer = () => this.canvases;
  on(event: string, handler: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }
  once(event: string, handler: Handler) {
    return this.on(event, handler);
  }
  fire(event: string) {
    for (const handler of this.handlers.get(event) ?? []) handler({});
  }
  addControl = vi.fn();
  remove() {
    this.removed = true;
  }
  getLayer = vi.fn((): object | undefined => undefined);
  setPaintProperty = vi.fn();
  setLayoutProperty = vi.fn();
  setLayerZoomRange = vi.fn();
  setFilter = vi.fn();
  zoomIn = vi.fn();
  zoomOut = vi.fn();
  setStyle = vi.fn();
  resize = vi.fn();
  flyTo = vi.fn();
  fitBounds = vi.fn();
  /** A map turned a little: a corner is not straight over another. */
  unproject = ([x, y]: [number, number]) => ({ lng: x + y / 10, lat: x / 10 - y });
  zoom = 6;
  getZoom = () => this.zoom;
}

/** A stand-in for the browser's ResizeObserver: the test says when the box changed. */
class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  watched: Element[] = [];
  constructor(private readonly callback: () => void) {
    FakeResizeObserver.all.push(this);
  }
  observe(el: Element) {
    this.watched.push(el);
  }
  disconnect() {
    this.watched = [];
  }
  changed() {
    if (this.watched.length > 0) this.callback();
  }
}

const credit = vi.hoisted(() => vi.fn());
vi.mock('mapbox-gl', () => ({
  default: {
    Map: FakeMap,
    AttributionControl: credit,
    ScaleControl: vi.fn(),
  },
}));
vi.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}));

beforeEach(() => {
  FakeMap.last = null;
  FakeResizeObserver.all = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function drawn(onReady: (handle: MapHandle | null) => void) {
  render(<BaseMap token="pk.made-up" kind="light" onReady={onReady} />);
  await vi.waitFor(() => {
    expect(FakeMap.last).not.toBeNull();
  });
  const map = FakeMap.last;
  if (!map) throw new Error('no map');
  return map;
}

describe('the base map', () => {
  async function styled(props: { embedded?: boolean; kind?: 'light' | 'satellite' }) {
    const { kind = 'light', ...more } = props;
    render(<BaseMap token="pk.made-up" kind={kind} onReady={vi.fn()} {...more} />);
    await vi.waitFor(() => {
      expect(FakeMap.last).not.toBeNull();
    });
    const map = FakeMap.last;
    if (!map) throw new Error('no map');
    map.getLayer.mockReturnValue({});
    map.fire('style.load');
    return { map };
  }

  it('the main map: the Light map in the board’s colours, its credit open', async () => {
    const { map } = await styled({});
    expect(map.options.style).toBe('mapbox://styles/mapbox/light-v11');
    expect(map.setPaintProperty.mock.calls).toEqual([
      ['land', 'background-color', BASE_MAP_LIGHT.land],
      ['landcover', 'fill-color', BASE_MAP_LIGHT.green],
      ['national-park', 'fill-color', BASE_MAP_LIGHT.green],
      ['water', 'fill-color', BASE_MAP_LIGHT.water],
      ['waterway', 'line-color', BASE_MAP_LIGHT.water],
    ]);
    expect(map.setLayoutProperty).not.toHaveBeenCalled();
    expect(credit).toHaveBeenLastCalledWith({ compact: false });
    expect(map.addControl.mock.calls.map((c) => c[1] as string)).toEqual([
      'bottom-left',
      'bottom-left',
    ]);
  });

  it('a map in a page: Streets, with its hills, in calmer colours at every zoom (F-562)', async () => {
    const { map } = await styled({ embedded: true });
    expect(map.options.style).toBe('mapbox://styles/mapbox/streets-v12');
    const calls = map.setPaintProperty.mock.calls;
    const of = (layer: string, property: string) =>
      calls.filter((c) => c[0] === layer && c[1] === property).map((c) => c[2] as unknown);
    const kind = ['match', ['get', 'class']];
    expect(of('land', 'background-color')).toEqual([T.bare]);
    expect(of('landcover', 'fill-color')).toEqual([
      [...kind, 'wood', T.wood, 'crop', T.open, 'snow', T.snow, T.grass],
    ]);
    expect(of('landcover', 'fill-opacity')).toEqual([1]);
    expect(of('landuse', 'fill-color')).toEqual([
      [
        ...[...kind, 'wood', T.wood, ['scrub', 'grass', 'park', 'cemetery', 'pitch'], T.grass],
        ...['agriculture', T.open, 'glacier', T.snow, T.bare],
      ],
    ]);
    expect(of('water', 'fill-color')).toEqual([T.water]);
    expect(of('waterway', 'line-color')).toEqual([T.water]);
    expect(of('road-motorway-trunk', 'line-color')).toEqual([T.road]);
    expect(of('road-primary', 'line-color')).toEqual([T.road]);
    // The hills keep Mapbox's own shading.
    expect(calls.some((c) => c[0] === 'hillshade')).toBe(false);
    expect(map.setLayerZoomRange.mock.calls).toEqual([['landcover', 0, 24]]);
    expect(map.setFilter.mock.calls).toEqual([['landcover', null]]);
    expect(map.setLayoutProperty.mock.calls).toEqual(
      ['poi-label', 'transit-label', 'water-depth'].map((l) => [l, 'visibility', 'none']),
    );
  });

  it('a map in a page: its credit is the “i” at the bottom right, the scale stays (F-562)', async () => {
    const { map } = await styled({ embedded: true });
    expect(credit).toHaveBeenLastCalledWith({ compact: true });
    expect(map.addControl.mock.calls.map((c) => c[1] as string)).toEqual([
      'bottom-right',
      'bottom-left',
    ]);
  });

  it('a map in a page goes to Satellite unpainted, and back to its own style, painted', async () => {
    const props = { token: 'pk.made-up', embedded: true, onReady: vi.fn() };
    const view = render(<BaseMap {...props} kind="light" />);
    await vi.waitFor(() => {
      expect(FakeMap.last).not.toBeNull();
    });
    const map = FakeMap.last;
    if (!map) throw new Error('no map');
    map.getLayer.mockReturnValue({});
    map.fire('style.load');
    const painted = map.setPaintProperty.mock.calls.length;
    expect(painted).toBeGreaterThan(0);
    map.setPaintProperty.mockClear();

    view.rerender(<BaseMap {...props} kind="satellite" />);
    expect(map.setStyle).toHaveBeenLastCalledWith('mapbox://styles/mapbox/satellite-streets-v12', {
      diff: false,
    });
    map.fire('style.load');
    expect(map.setPaintProperty).not.toHaveBeenCalled();

    view.rerender(<BaseMap {...props} kind="light" />);
    expect(map.setStyle).toHaveBeenLastCalledWith('mapbox://styles/mapbox/streets-v12', {
      diff: false,
    });
    map.fire('style.load');
    expect(map.setPaintProperty).toHaveBeenCalledTimes(painted);
    // The same map throughout.
    expect(FakeMap.last).toBe(map);
    expect(map.removed).toBe(false);
  });

  it.each([
    ['a mouse', false],
    ['a finger', true],
  ])(
    'in a page that scrolls, %s: only a finger is left to the page, until the map is free (F-548)',
    async (_, touch) => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: touch && q === '(pointer: coarse)' }));
      const props = {
        token: 'pk.made-up',
        kind: 'light',
        embedded: true,
        onReady: vi.fn(),
      } as const;
      const { rerender } = render(<BaseMap {...props} />);
      await vi.waitFor(() => {
        expect(FakeMap.last).not.toBeNull();
      });
      const map = FakeMap.last;
      expect(map?.options.cooperativeGestures).toBe(touch);
      const left = () => [
        map?.setCooperativeGestures.mock.lastCall?.[0],
        map?.canvases.classList.contains('mapboxgl-scrollable-page'),
      ];
      expect(left()).toEqual([touch, touch]);
      rerender(<BaseMap {...props} free />);
      expect(left()).toEqual([false, false]);
      rerender(<BaseMap {...props} />);
      expect(left()).toEqual([touch, touch]);
    },
  );

  it('follows its own box, not only the window: the table opening resizes it (F-456-7-D1-01)', async () => {
    const map = await drawn(vi.fn());
    const watch = FakeResizeObserver.all[0];
    expect(watch?.watched).toEqual([screen.getByRole('region', { name: 'Map' })]);
    watch?.changed();
    expect(map.resize).toHaveBeenCalledOnce();
  });

  it('tells the workspace when it cannot start (F-456-7-R1-03)', async () => {
    const onFailed = vi.fn();
    render(<BaseMap token="pk.made-up" kind="light" onReady={vi.fn()} onFailed={onFailed} />);
    await vi.waitFor(() => {
      expect(FakeMap.last).not.toBeNull();
    });
    act(() => {
      FakeMap.last?.fire('error');
    });
    expect(onFailed).toHaveBeenCalledOnce();
    expect(
      screen.getByText('The map could not be loaded. Reload the page to try again.'),
    ).toBeVisible();
  });

  it('stops following its box when it goes', async () => {
    const map = await drawn(vi.fn());
    const watch = FakeResizeObserver.all[0];
    cleanup();
    watch?.changed();
    expect(map.resize).not.toHaveBeenCalled();
  });

  it('Zoom to well flies to the well, never further out than the map already is (F-456-8)', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    act(() => {
      map.fire('load');
    });
    const handle = onReady.mock.lastCall?.[0] as MapHandle;
    handle.zoomTo(-114.5, 54.25);
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [-114.5, 54.25], zoom: 13 });
    map.zoom = 15;
    handle.zoomTo(-114.5, 54.25);
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [-114.5, 54.25], zoom: 15 });
    const padding = { top: 0, bottom: 0, left: 0, right: 332 };
    handle.zoomTo(-114.5, 54.25, padding);
    // Not kept for later moves, once the panel has gone (F-456-8-R2-01).
    expect(map.flyTo).toHaveBeenLastCalledWith({
      center: [-114.5, 54.25],
      zoom: 15,
      padding,
      retainPadding: false,
    });
  });

  it('says where the four corners of the screen are on the ground, turned or not (F-558-7)', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    act(() => {
      map.fire('load');
    });
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(50);
    const corners = (onReady.mock.lastCall?.[0] as MapHandle).corners?.();
    width.mockRestore();
    height.mockRestore();
    expect(corners).toEqual([
      [5, -50],
      [105, -40],
      [100, 10],
      [0, 0],
    ]);
  });

  it('another zoom may be asked for (Show where I am, F-456-13), never further out', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    act(() => {
      map.fire('load');
    });
    const handle = onReady.mock.lastCall?.[0] as MapHandle;
    const padding = { top: 0, bottom: 0, left: 296, right: 0 };
    handle.zoomTo(-113.5, 53.5, padding, 11);
    expect(map.flyTo).toHaveBeenLastCalledWith({
      center: [-113.5, 53.5],
      zoom: 11,
      padding,
      retainPadding: false,
    });
    map.zoom = 14;
    handle.zoomTo(-113.5, 53.5, undefined, 11);
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [-113.5, 53.5], zoom: 14 });
  });

  it('the map, and the note in its place, can take focus (F-456-8-D1-05)', async () => {
    await drawn(vi.fn());
    expect(screen.getByRole('region', { name: 'Map' })).toHaveAttribute('tabindex', '-1');
    cleanup();
    render(<BaseMap token={null} kind="light" onReady={vi.fn()} />);
    expect(screen.getByRole('note')).toHaveAttribute('tabindex', '-1');
  });

  it('without a token, says so and loads nothing from Mapbox', () => {
    render(<BaseMap token={null} kind="light" onReady={vi.fn()} />);
    expect(screen.getByText('The map cannot be shown: no map token.')).toBeVisible();
    expect(FakeMap.last).toBeNull();
  });

  it('the controls work only once the first style has loaded', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    expect(onReady).not.toHaveBeenCalledWith(expect.anything());
    act(() => {
      map.fire('load');
    });
    const handle = onReady.mock.lastCall?.[0] as MapHandle | null | undefined;
    expect(typeof handle?.zoomIn).toBe('function');
  });

  it('the layers may write to the map only while a style is loaded (F-456-5-D1-03)', async () => {
    const onReady = vi.fn();
    const { rerender } = render(<BaseMap token="pk.made-up" kind="light" onReady={onReady} />);
    await vi.waitFor(() => {
      expect(FakeMap.last).not.toBeNull();
    });
    const map = FakeMap.last;
    if (!map) throw new Error('no map');
    act(() => {
      map.fire('style.load');
      map.fire('load');
    });
    const handle = onReady.mock.lastCall?.[0] as MapHandle;
    const styled = vi.fn();
    const stop = handle.layers.onStyled(styled);
    expect(handle.layers.isStyled()).toBe(true);
    rerender(<BaseMap token="pk.made-up" kind="satellite" onReady={onReady} />);
    // A whole reload, never a diff, so the style's load always comes (F-456-5-R1-01).
    expect(map.setStyle).toHaveBeenCalledExactlyOnceWith(expect.any(String), { diff: false });
    expect(handle.layers.isStyled()).toBe(false);
    act(() => {
      map.fire('style.load');
    });
    expect(handle.layers.isStyled()).toBe(true);
    expect(styled).toHaveBeenCalledOnce();
    stop();
    act(() => {
      map.fire('style.load');
    });
    expect(styled).toHaveBeenCalledOnce();
  });

  it('a style refused before it loads says the map could not be loaded (F-456-4-R1-03)', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    act(() => {
      map.fire('error');
    });
    expect(
      screen.getByText('The map could not be loaded. Reload the page to try again.'),
    ).toBeVisible();
    expect(map.removed).toBe(true);
    expect(onReady).not.toHaveBeenCalledWith(expect.anything());
  });

  it('a tile that fails once the style is in, before the first load, leaves the map (F-456-4-R2-02)', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    act(() => {
      map.fire('style.load');
      map.fire('error');
    });
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(map.removed).toBe(false);
    act(() => {
      map.fire('load');
    });
    const handle = onReady.mock.lastCall?.[0] as MapHandle | null | undefined;
    expect(typeof handle?.zoomIn).toBe('function');
  });

  it('a tile that fails after the map loaded leaves the map as it is', async () => {
    const map = await drawn(vi.fn());
    act(() => {
      map.fire('load');
      map.fire('error');
    });
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(map.removed).toBe(false);
  });

  it('keeps its place over Mapbox’s own style sheet, which loads after the app’s (F-456-5)', () => {
    // Mapbox's style sheet sets .mapboxgl-map to position: relative, which left the map with no
    // height and its credit unseen; the app's rule names both classes, so it outranks Mapbox's.
    const css = readFileSync('src/styles/app.css', 'utf8');
    expect(css).toMatch(/\.map\.mapboxgl-map\s*\{\s*position: absolute;\s*inset: 0;/);
  });
});

describe('a box shown whole (F-540)', () => {
  it('fits the map to it, no closer than asked', async () => {
    const ready = vi.fn<(handle: MapHandle | null) => void>();
    const map = await drawn(ready);
    act(() => {
      map.fire('load');
    });
    ready.mock.calls[0]?.[0]?.fit({ west: -118, south: 53, east: -117, north: 54 }, 11);
    expect(map.fitBounds).toHaveBeenCalledWith(
      [
        [-118, 53],
        [-117, 54],
      ],
      { padding: { top: 40, right: 40, bottom: 40, left: 40 }, maxZoom: 11 },
    );
  });
});
