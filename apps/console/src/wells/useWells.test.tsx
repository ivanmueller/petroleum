import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Box, WellRow, WellsAnswer, WellsSource } from './answer';
import type { AppliedFilter, WellFilter } from './filters';
import { MADE_UP_SOURCE_META } from './madeUp';
import {
  WELLS_LAYER,
  WELLS_SOURCE,
  type LayerHost,
  type WellsDisplay,
  type WellsMap,
} from './mapLayer';
import { DEFAULT_HOLES_LOOK } from './look';
import { mergeAnswers, useWells } from './useWells';

const well = (uwi: string, lon = -114): WellRow => ({
  uwi,
  licenceNumber: `X${uwi}`,
  wellName: null,
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  spudDate: null,
  totalDepthM: null,
  surface: [lon, 54],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
});

const answer = (wells: WellRow[], truncated = false): WellsAnswer => ({
  source: MADE_UP_SOURCE_META,
  formations: [],
  truncated,
  wells,
});

/** A stand-in for the map: it keeps what is written to it, and the test moves it. */
class FakeHost implements LayerHost {
  styled = true;
  bounds = { west: -120, south: 49, east: -110, north: 60 };
  moveListeners = new Set<() => void>();
  styledListeners = new Set<() => void>();
  images = new Set<string>();
  data: { features: unknown[] } | null = null;
  layer = false;
  layers = new Set<string>();
  others = new Map<string, { features: unknown[] }>();
  /** The marks' size as last set (F-456-8). */
  size: unknown = null;
  zoom = 5;
  zoomListeners = new Set<() => void>();
  /** A step of a zoom gesture, before its moveend. */
  zoomStep(z: number) {
    this.zoom = z;
    for (const l of this.zoomListeners) l();
  }
  pick: LayerHost['pick'] = {
    on: () => undefined,
    off: () => undefined,
    getCanvas: () => ({ style: { cursor: '' } }),
    queryRenderedFeatures: () => [],
  };
  gl: WellsMap = {
    getBounds: () => ({
      getWest: () => this.bounds.west,
      getSouth: () => this.bounds.south,
      getEast: () => this.bounds.east,
      getNorth: () => this.bounds.north,
    }),
    getZoom: () => this.zoom,
    on: (t, l) => (t === 'zoom' ? this.zoomListeners : this.moveListeners).add(l),
    off: (t, l) => (t === 'zoom' ? this.zoomListeners : this.moveListeners).delete(l),
    hasImage: (id) => this.images.has(id),
    addImage: (id) => {
      this.images.add(id);
    },
    getSource: (id) =>
      id === WELLS_SOURCE
        ? this.data
          ? {
              setData: (d: { features: unknown[] }) => {
                this.data = d;
              },
            }
          : undefined
        : this.others.has(id)
          ? {
              setData: (d: { features: unknown[] }) => {
                this.others.set(id, d);
              },
            }
          : undefined,
    addSource: (id, s) => {
      if (id === WELLS_SOURCE) this.data = s.data as { features: unknown[] };
      else this.others.set(id, s.data as { features: unknown[] });
    },
    getLayer: (id: string) => (this.layers.has(id) ? {} : undefined),
    addLayer: (layer) => {
      this.layers.add(layer.id as string);
      this.layer = true;
      if (layer.id === WELLS_LAYER)
        this.size = (layer.layout as Record<string, unknown>)['icon-size'];
    },
    setLayoutProperty: (layer, name, value) => {
      if (layer === WELLS_LAYER && name === 'icon-size') this.size = value;
    },
    setFilter: () => undefined,
    setPaintProperty: () => undefined,
  };
  isStyled = () => this.styled;
  onStyled(l: () => void) {
    this.styledListeners.add(l);
    return () => {
      this.styledListeners.delete(l);
    };
  }
  move(bounds: typeof this.bounds) {
    this.bounds = bounds;
    for (const l of this.moveListeners) l();
  }
  /** A change of map type: everything on the map goes, then the new style loads. */
  restyle() {
    this.styled = false;
    this.images.clear();
    this.data = null;
    this.layer = false;
    this.layers.clear();
    this.others.clear();
  }
  styleLoaded() {
    this.styled = true;
    for (const l of this.styledListeners) l();
  }
  drawn() {
    return this.data?.features.length ?? 0;
  }
}

/** A source whose answers the test releases one by one. */
function heldSource() {
  const asked: {
    box: Box;
    signal: AbortSignal;
    resolve: (a: WellsAnswer) => void;
    reject: (e: unknown) => void;
  }[] = [];
  const source: WellsSource = {
    madeUp: true,
    wellsInBox: (box, signal) =>
      new Promise((resolve, reject) => {
        asked.push({ box, signal, resolve, reject });
      }),
  };
  return { source, asked };
}

const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

describe('what the wells layer keeps (the plan’s one rule)', () => {
  it('without a map asks nothing', () => {
    const { source, asked } = heldSource();
    const { result } = renderHook(() => useWells(null, source, true));
    expect(result.current.state.phase).toBe('no-map');
    expect(asked).toHaveLength(0);
  });

  it('a change of look with a symbol off draws the wells again, the map not moved (F-510-3b-D1-01)', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const symbol: WellsDisplay = {
      holes: true,
      laterals: false,
      planned: true,
      shade: false,
      hiddenSymbols: ['unclassified'],
    };
    const status: WellsDisplay = {
      ...symbol,
      holesLook: { ...DEFAULT_HOLES_LOOK, colour: 'status' },
    };
    const { rerender } = renderHook(
      ({ display }) => useWells(host, source, true, undefined, null, display),
      { initialProps: { display: symbol } },
    );
    asked[0]?.resolve(answer([well('a'), well('b')]));
    await flush();
    // Both wells are Not classified (no fluid given), switched off.
    expect(host.drawn()).toBe(0);
    rerender({ display: status });
    expect(host.drawn()).toBe(2);
    rerender({ display: symbol });
    expect(host.drawn()).toBe(0);
    expect(asked).toHaveLength(1);
  });

  it('asks for the view once the map is there, and draws the answer', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result } = renderHook(() => useWells(host, source, true));
    expect(result.current.state.phase).toBe('loading');
    expect(asked).toHaveLength(1);
    asked[0]?.resolve(answer([well('a'), well('b')]));
    await flush();
    expect(result.current.state.phase).toBe('ready');
    expect(host.drawn()).toBe(2);
    // The seven status marks, the lit leg’s square and the fifteen symbols of the default look.
    expect(host.images.size).toBe(23);
  });

  it('a move clears the view before at once, and its late answer is never drawn (D1-01)', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result } = renderHook(() => useWells(host, source, true));
    asked[0]?.resolve(answer([well('a')]));
    await flush();
    expect(host.drawn()).toBe(1);
    act(() => {
      host.move({ west: -119, south: 50, east: -111, north: 59 });
    });
    expect(asked[1]).toBeDefined();
    expect(result.current.state.phase).toBe('loading');
    expect(host.drawn()).toBe(0);
    // A third view while the second is pending: the second is stopped, its late answer dropped.
    act(() => {
      host.move({ west: -118, south: 50, east: -112, north: 59 });
    });
    expect(asked[1]?.signal.aborted).toBe(true);
    asked[1]?.resolve(answer([well('old1'), well('old2')]));
    await flush();
    expect(result.current.state.phase).toBe('loading');
    expect(host.drawn()).toBe(0);
    asked[2]?.resolve(answer([well('new')]));
    await flush();
    expect(result.current.state).toMatchObject({ phase: 'ready', wells: [{ uwi: 'new' }] });
  });

  it('a view that gives no box clears what was shown and asks nothing', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result } = renderHook(() => useWells(host, source, true));
    act(() => {
      host.move({ west: 10, south: 0, east: 10, north: 5 });
    });
    expect(asked[0]?.signal.aborted).toBe(true);
    asked[0]?.resolve(answer([well('a')]));
    await flush();
    expect(result.current.state.phase).toBe('no-view');
    expect(asked).toHaveLength(1);
    expect(host.drawn()).toBe(0);
  });

  it('a view across 180° asks for both boxes and merges them, each well once (D1-02)', async () => {
    const host = new FakeHost();
    host.bounds = { west: 170, south: 40, east: 265, north: 65 };
    const { source, asked } = heldSource();
    const { result } = renderHook(() => useWells(host, source, true));
    expect(asked.map((a) => a.box)).toEqual([
      { west: 170, south: 40, east: 180, north: 65 },
      { west: -180, south: 40, east: -95, north: 65 },
    ]);
    asked[0]?.resolve(answer([well('a', 175)]));
    asked[1]?.resolve(answer([well('b'), well('a', 175)]));
    await flush();
    expect(result.current.state).toMatchObject({ phase: 'ready' });
    expect(host.drawn()).toBe(2);
  });

  it('a failure clears the points and says so; Try again asks again', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result } = renderHook(() => useWells(host, source, true));
    asked[0]?.resolve(answer([well('a')]));
    await flush();
    act(() => {
      host.move({ west: -119, south: 50, east: -111, north: 59 });
    });
    asked[1]?.reject(new Error('down'));
    await flush();
    expect(result.current.state.phase).toBe('failed');
    expect(host.drawn()).toBe(0);
    act(() => {
      result.current.retry();
    });
    expect(asked).toHaveLength(3);
  });

  it('switched off: stops, drops and clears; switched on: asks afresh', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result, rerender } = renderHook(({ on }) => useWells(host, source, on), {
      initialProps: { on: true },
    });
    asked[0]?.resolve(answer([well('a')]));
    await flush();
    rerender({ on: false });
    expect(result.current.state.phase).toBe('off');
    expect(host.drawn()).toBe(0);
    act(() => {
      host.move({ west: -119, south: 50, east: -111, north: 59 });
    });
    expect(asked).toHaveLength(1);
    rerender({ on: true });
    expect(asked).toHaveLength(2);
  });

  it('an answer arriving while the map type changes is drawn when the new style loads (D1-03)', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result } = renderHook(() => useWells(host, source, true));
    host.restyle();
    asked[0]?.resolve(answer([well('a'), well('b')]));
    await flush();
    expect(result.current.state.phase).toBe('ready');
    expect(host.drawn()).toBe(0);
    act(() => {
      host.styleLoaded();
    });
    expect(host.drawn()).toBe(2);
    expect(asked).toHaveLength(1);
  });

  it('unmounted (as at sign-out): the request is stopped and nothing is kept on the map', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { unmount } = renderHook(() => useWells(host, source, true));
    asked[0]?.resolve(answer([well('a')]));
    await flush();
    act(() => {
      host.move({ west: -119, south: 50, east: -111, north: 59 });
    });
    unmount();
    expect(asked[1]?.signal.aborted).toBe(true);
    expect(host.drawn()).toBe(0);
    expect(host.moveListeners.size).toBe(0);
    expect(host.styledListeners.size).toBe(0);
  });
});

describe('one answer from a view’s boxes', () => {
  it('keeps each well once and at most the limit, and says when cut', () => {
    const many = Array.from({ length: 20_001 }, (_, i) => well(String(i)));
    const merged = mergeAnswers([answer(many.slice(0, 15_000)), answer(many.slice(10_000))]);
    expect(merged.wells).toHaveLength(20_000);
    expect(merged.truncated).toBe(true);
    expect(mergeAnswers([answer([well('a')]), answer([well('a')], true)])).toMatchObject({
      truncated: true,
      wells: [{ uwi: 'a' }],
    });
  });
});

describe('the filters on the wells layer (F-456-6)', () => {
  const suspended: WellFilter[] = [{ kind: 'status', values: ['suspended'] }];
  const mixed = () => [well('a'), { ...well('b'), statusClass: 'suspended' as const }, well('c')];

  it('a change of the filters redraws from memory and asks for nothing', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result, rerender } = renderHook(
      ({ filters }: { filters: WellFilter[] }) => useWells(host, source, true, filters),
      { initialProps: { filters: [] as WellFilter[] } },
    );
    asked[0]?.resolve(answer(mixed()));
    await flush();
    expect(host.drawn()).toBe(3);
    rerender({ filters: suspended });
    expect(host.drawn()).toBe(1);
    expect(asked).toHaveLength(1);
    // The state keeps every well; the panel filters them with the same function.
    expect(result.current.state.phase === 'ready' && result.current.state.wells).toHaveLength(3);
    rerender({ filters: [] });
    expect(host.drawn()).toBe(3);
    expect(asked).toHaveLength(1);
  });

  it('a move keeps the filters, and the new answer is drawn filtered', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    renderHook(() => useWells(host, source, true, suspended));
    asked[0]?.resolve(answer(mixed()));
    await flush();
    expect(host.drawn()).toBe(1);
    act(() => {
      host.move({ west: -119, south: 50, east: -111, north: 59 });
    });
    expect(host.drawn()).toBe(0);
    asked[1]?.resolve(answer([...mixed(), { ...well('d'), statusClass: 'suspended' as const }]));
    await flush();
    expect(host.drawn()).toBe(2);
  });

  it('a new style draws the filtered wells, with no request', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    renderHook(() => useWells(host, source, true, suspended));
    asked[0]?.resolve(answer(mixed()));
    await flush();
    host.restyle();
    act(() => {
      host.styleLoaded();
    });
    expect(host.drawn()).toBe(1);
    expect(asked).toHaveLength(1);
  });

  it('a filter changed while the layer is off draws nothing and asks nothing', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { rerender } = renderHook(
      ({ filters }: { filters: WellFilter[] }) => useWells(host, source, false, filters),
      { initialProps: { filters: [] as WellFilter[] } },
    );
    rerender({ filters: suspended });
    await flush();
    expect(asked).toHaveLength(0);
    expect(host.drawn()).toBe(0);
  });
});

describe('the picked well on the map (F-456-8)', () => {
  it('is drawn larger, and a change of the pick redraws from memory, asking for nothing', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { rerender } = renderHook(
      ({ picked }: { picked: string | null }) => useWells(host, source, true, [], picked),
      { initialProps: { picked: null as string | null } },
    );
    asked[0]?.resolve(answer([well('a'), well('b')]));
    await flush();
    expect(host.size).toBe(1);
    rerender({ picked: 'b' });
    expect(host.size).toEqual(['case', ['==', ['get', 'uwi'], 'b'], 1.6, 1]);
    expect(asked).toHaveLength(1);
    rerender({ picked: null });
    expect(host.size).toBe(1);
  });

  it('a new style draws the picked well larger again', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    renderHook(() => useWells(host, source, true, [], 'a'));
    asked[0]?.resolve(answer([well('a')]));
    await flush();
    host.restyle();
    host.size = null;
    act(() => {
      host.styleLoaded();
    });
    expect(host.size).toEqual(['case', ['==', ['get', 'uwi'], 'a'], 1.6, 1]);
  });
});

describe('how the wells are drawn (F-475-3)', () => {
  it('a change of the way redraws from memory and asks for nothing', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { result, rerender } = renderHook(
      ({ display }: { display: WellsDisplay }) => useWells(host, source, true, [], null, display),
      { initialProps: { display: { holes: true, laterals: false, planned: true, shade: true } } },
    );
    asked[0]?.resolve(answer([well('a'), well('b')]));
    await flush();
    expect(host.drawn()).toBe(2);
    expect(result.current.legs).toEqual({ paths: 0, planned: 0, omitted: 0 });
    rerender({ display: { holes: true, laterals: true, planned: true, shade: true } });
    // The dots layer's source is emptied and the legs source holds a dot per well.
    expect(host.drawn()).toBe(0);
    expect(host.others.get('wells-legs')?.features).toHaveLength(2);
    expect(asked).toHaveLength(1);
    rerender({ display: { holes: true, laterals: false, planned: true, shade: true } });
    expect(host.drawn()).toBe(2);
    expect(asked).toHaveLength(1);
  });

  it('the shading switch and the base map redraw from memory and ask for nothing (F-475-4)', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const { rerender } = renderHook(
      ({ display, backdrop }: { display: WellsDisplay; backdrop: 'light' | 'satellite' }) =>
        useWells(host, source, true, [], null, display, backdrop),
      {
        initialProps: {
          display: { holes: true, laterals: false, planned: true, shade: true },
          backdrop: 'light' as 'light' | 'satellite',
        },
      },
    );
    asked[0]?.resolve(answer([well('a'), well('b')]));
    await flush();
    expect(host.others.get('wells-shade')?.features).toHaveLength(2);
    rerender({
      display: { holes: true, laterals: false, planned: true, shade: false },
      backdrop: 'light',
    });
    expect(host.others.get('wells-shade')?.features).toHaveLength(0);
    rerender({
      display: { holes: true, laterals: false, planned: true, shade: true },
      backdrop: 'satellite',
    });
    expect(host.others.get('wells-shade')?.features).toHaveLength(2);
    expect(asked).toHaveLength(1);
  });

  it('a look’s change sets its paint alone, drawing no wells again (F-502-2b)', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const base: WellsDisplay = { holes: true, laterals: false, planned: true, shade: true };
    // The same filters from render to render, as the workspace's are (memoized).
    const none: AppliedFilter[] = [];
    const { rerender } = renderHook(
      ({ display }: { display: WellsDisplay }) => useWells(host, source, true, none, null, display),
      { initialProps: { display: base } },
    );
    asked[0]?.resolve(answer([well('a'), well('b')]));
    await flush();
    const data = host.data;
    expect(host.size).toBe(1);
    const look = {
      colour: 'one' as const,
      one: 'teal' as const,
      size: 13,
      auto: false,
      opacity: 50,
      label: 'none' as const,
    };
    rerender({ display: { ...base, holesLook: look } });
    expect(host.data).toBe(data);
    expect(host.size).toBe(1);
    expect(host.images.has('well-producing-teal')).toBe(true);
    // A change of the way still draws the wells again, the look kept.
    rerender({ display: { ...base, shade: false, holesLook: look } });
    expect(host.data).not.toBe(data);
    expect(host.drawn()).toBe(2);
    expect(host.size).toBe(1);
    expect(asked).toHaveLength(1);
  });

  it('reports the map’s zoom after each move and as a gesture crosses 7.3, and none while off (F-502-2b-R1-01, R2-01)', () => {
    const host = new FakeHost();
    const { source } = heldSource();
    const { result, rerender } = renderHook(
      ({ on }: { on: boolean }) => useWells(host, source, on),
      { initialProps: { on: true } },
    );
    expect(result.current.zoom).toBe(5);
    // A gesture's step that crosses the laterals' zoom (7.3) is reported before its moveend;
    // one that does not cross changes nothing (F-502-2b-R2-01).
    act(() => {
      host.zoomStep(7.2);
    });
    expect(result.current.zoom).toBe(5);
    act(() => {
      host.zoomStep(7.5);
    });
    expect(result.current.zoom).toBe(7.5);
    act(() => {
      host.zoomStep(7.3);
    });
    expect(result.current.zoom).toBe(7.3);
    rerender({ on: false });
    expect(host.zoomListeners.size).toBe(0);
    expect(result.current.zoom).toBeNull();
  });

  it('the legs’ summary is dropped when the layer goes off', async () => {
    const host = new FakeHost();
    const { source, asked } = heldSource();
    const display: WellsDisplay = { holes: true, laterals: true, planned: true, shade: true };
    const { result, rerender } = renderHook(
      ({ on }: { on: boolean }) => useWells(host, source, on, [], null, display),
      { initialProps: { on: true } },
    );
    asked[0]?.resolve(answer([well('a')]));
    await flush();
    expect(result.current.legs).not.toBeNull();
    rerender({ on: false });
    expect(result.current.legs).toBeNull();
  });
});
