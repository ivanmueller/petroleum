import { readFileSync } from 'node:fs';

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BASE_MAP_LIGHT, BASE_MAP_QUIET } from '../styles/tokens';
import { BaseMap, type MapHandle } from './BaseMap';

type Handler = (event?: unknown) => void;

/** A stand-in for Mapbox's map: it only remembers its handlers, and the test fires them. */
class FakeMap {
  static last: FakeMap | null = null;
  handlers = new Map<string, Handler[]>();
  removed = false;
  constructor(readonly options: { cooperativeGestures?: boolean } = {}) {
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
  addControl() {
    return this;
  }
  remove() {
    this.removed = true;
  }
  getLayer = vi.fn((): object | undefined => undefined);
  setPaintProperty = vi.fn();
  zoomIn = vi.fn();
  zoomOut = vi.fn();
  setStyle = vi.fn();
  resize = vi.fn();
  flyTo = vi.fn();
  fitBounds = vi.fn();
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

vi.mock('mapbox-gl', () => ({
  default: {
    Map: FakeMap,
    AttributionControl: vi.fn(),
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

/** The woods in green, and every other kind of land as the land. */
const WOODS = [
  'landuse',
  'fill-color',
  [
    ...['match', ['get', 'class'], ['wood', 'scrub', 'park']],
    ...[BASE_MAP_LIGHT.green, BASE_MAP_LIGHT.land],
  ],
];

describe('the base map', () => {
  it.each([
    ['the main map', {}, BASE_MAP_LIGHT, []],
    ['a map in a page', { embedded: true }, BASE_MAP_QUIET, []],
    ['a parcel’s own map', { embedded: true, soft: true }, BASE_MAP_LIGHT, [WOODS]],
  ])('%s has its own ground (F-561)', async (_, props, colours, more) => {
    render(<BaseMap token="pk.made-up" kind="light" onReady={vi.fn()} {...props} />);
    await vi.waitFor(() => {
      expect(FakeMap.last).not.toBeNull();
    });
    FakeMap.last?.getLayer.mockReturnValue({});
    FakeMap.last?.fire('style.load');
    expect(FakeMap.last?.setPaintProperty.mock.calls).toEqual([
      ['land', 'background-color', colours.land],
      ['landcover', 'fill-color', colours.green],
      ['national-park', 'fill-color', colours.green],
      ['water', 'fill-color', colours.water],
      ['waterway', 'line-color', colours.water],
      ...more,
    ]);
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
