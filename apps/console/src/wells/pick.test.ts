import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  DETAIL_GONE,
  HOVER_BOTTOM,
  HOVER_LINE,
  HOVER_PLANNED,
  HOVER_SURFACE,
  LEGS_BOTTOM,
  LEGS_LINE,
  LEGS_PLANNED,
  LEGS_SURFACE,
  NONE_LIT,
  WELLS_HIT_LAYERS,
  WELLS_LAYER,
  type LayerEvent,
  type LayerHost,
} from './mapLayer';
import { usePickOnMap, uwiOf, wellAt, wellUnder } from './pick';

type Listener = (e: LayerEvent) => void;

/** A stand-in map: what is drawn at the pointer is set by the test, layer by layer. */
function fakeHost() {
  const listeners = new Map<string, Listener>();
  const canvas = { style: { cursor: '' } };
  const drawn = new Map<string, string[]>();
  const filters = new Map<string, unknown>();
  const layers = new Set<string>(WELLS_HIT_LAYERS);
  for (const l of [HOVER_LINE, HOVER_PLANNED, HOVER_BOTTOM, HOVER_SURFACE]) layers.add(l);
  const asked: string[][] = [];
  /** The map's zoom: above the zoom where the legs begin, unless a test moves it. */
  const view = { zoom: 10 };
  const host = {
    isStyled: () => true,
    gl: {
      getZoom: () => view.zoom,
      getLayer: (id: string) => (layers.has(id) ? {} : undefined),
      setFilter: (id: string, f: unknown) => {
        filters.set(id, f);
      },
    },
    pick: {
      on: (type: string, layer: string, l: Listener) => {
        listeners.set(`${type}:${layer}`, l);
      },
      off: (type: string, layer: string) => {
        listeners.delete(`${type}:${layer}`);
      },
      getCanvas: () => canvas,
      queryRenderedFeatures: (_p: unknown, o: { layers: string[] }) => {
        asked.push(o.layers);
        return o.layers.flatMap((l) =>
          (drawn.get(l) ?? []).map((uwi) => ({ properties: { uwi } })),
        );
      },
    },
  } as unknown as LayerHost;
  const fire = (type: string, layer: string, e: LayerEvent = {}) => {
    listeners.get(`${type}:${layer}`)?.(e);
  };
  return { host, listeners, canvas, drawn, filters, layers, asked, fire, view };
}

const at = (originalEvent?: object): LayerEvent => ({
  point: { x: 1, y: 2 },
  ...(originalEvent ? { originalEvent } : {}),
});

describe('picking a well on the map (F-456-8, F-475-3)', () => {
  it('reads the UWI of the first feature, and nothing else', () => {
    expect(uwiOf({ features: [{ properties: { uwi: '100/00-00-001-01W0/00' } }] })).toBe(
      '100/00-00-001-01W0/00',
    );
    expect(uwiOf({ features: [{ properties: { uwi: 7 } }] })).toBeNull();
    expect(uwiOf({ features: [{ properties: null }] })).toBeNull();
    expect(uwiOf({ features: [] })).toBeNull();
    expect(uwiOf({})).toBeNull();
  });

  it('a mark is the well at a point before a line, whatever layer the event came from', () => {
    const { host, drawn } = fakeHost();
    drawn.set(LEGS_LINE, ['line-well']);
    expect(wellAt(host, at())).toBe('line-well');
    drawn.set(LEGS_SURFACE, ['mark-well']);
    expect(wellAt(host, at())).toBe('mark-well');
    drawn.set(WELLS_LAYER, ['dot-well']);
    expect(wellAt(host, at())).toBe('dot-well');
    drawn.clear();
    expect(wellAt(host, at())).toBeNull();
  });

  it('a lateral is no hit up to the zoom where the legs begin, itself included, picked or not (F-514-D1-03)', () => {
    const { host, drawn, view } = fakeHost();
    drawn.set(LEGS_LINE, ['line-well']);
    view.zoom = DETAIL_GONE;
    expect(wellAt(host, at())).toBeNull();
    expect(wellUnder(host, at())).toBe(false);
    view.zoom = DETAIL_GONE + 0.01;
    expect(wellAt(host, at())).toBe('line-well');
    expect(wellUnder(host, at())).toBe(true);
  });

  it('a layer that is not drawn is never asked, and the lit layers are never a hit', () => {
    const { host, layers, asked } = fakeHost();
    layers.delete(LEGS_BOTTOM);
    wellAt(host, at());
    expect(asked.flat()).not.toContain(LEGS_BOTTOM);
    expect(asked.flat()).not.toContain(HOVER_LINE);
    expect(asked.flat()).not.toContain(HOVER_SURFACE);
  });

  it('a click names its well once however many layers it reaches', () => {
    const { host, drawn, fire } = fakeHost();
    const onPick = vi.fn();
    renderHook(() => {
      usePickOnMap(host, onPick);
    });
    drawn.set(LEGS_SURFACE, ['a']);
    drawn.set(LEGS_LINE, ['b']);
    const click = {};
    fire('click', LEGS_SURFACE, at(click));
    fire('click', LEGS_LINE, at(click));
    expect(onPick).toHaveBeenCalledTimes(1);
    // One point, one well: the mark's, whichever layer's handler ran first (D1-02).
    expect(onPick).toHaveBeenCalledWith('a');
    fire('click', LEGS_LINE, at({}));
    expect(onPick).toHaveBeenCalledTimes(2);
    drawn.clear();
    fire('click', WELLS_LAYER, at({}));
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it('the pointer is a hand and the leg is lit over a well; leaving clears both', () => {
    const { host, canvas, drawn, filters, fire } = fakeHost();
    renderHook(() => {
      usePickOnMap(host, () => undefined);
    });
    drawn.set(LEGS_LINE, ['a']);
    fire('mousemove', LEGS_LINE, at());
    expect(canvas.style.cursor).toBe('pointer');
    // Each lit layer keeps its role, so a path's bottom hole is never lit at its surface (D1-03).
    expect(filters.get(HOVER_LINE)).toEqual([
      'all',
      ['==', ['get', 'role'], 'path'],
      ['==', ['get', 'uwi'], 'a'],
    ]);
    expect(filters.get(HOVER_BOTTOM)).toEqual([
      'all',
      ['==', ['get', 'role'], 'bottom'],
      ['==', ['get', 'uwi'], 'a'],
    ]);
    expect(filters.get(HOVER_SURFACE)).toEqual([
      'all',
      ['==', ['get', 'role'], 'surface'],
      ['==', ['get', 'uwi'], 'a'],
    ]);
    expect(filters.get(HOVER_PLANNED)).toEqual([
      'all',
      ['==', ['get', 'role'], 'planned'],
      ['==', ['get', 'uwi'], 'a'],
    ]);
    drawn.clear();
    fire('mouseleave', LEGS_LINE, at());
    expect(canvas.style.cursor).toBe('');
    for (const l of [HOVER_LINE, HOVER_PLANNED, HOVER_BOTTOM, HOVER_SURFACE])
      expect(filters.get(l)).toEqual(NONE_LIT);
  });

  it('moving from a line onto a mark of the same well keeps it lit; onto another well, lights that', () => {
    const { host, canvas, drawn, filters, fire } = fakeHost();
    renderHook(() => {
      usePickOnMap(host, () => undefined);
    });
    drawn.set(LEGS_LINE, ['a']);
    fire('mousemove', LEGS_LINE, at());
    drawn.set(LEGS_SURFACE, ['a']);
    // The pointer leaves the line for the mark: the line's leave sees the mark still under it.
    fire('mouseleave', LEGS_LINE, at());
    expect(canvas.style.cursor).toBe('pointer');
    expect(filters.get(HOVER_SURFACE)).not.toEqual(NONE_LIT);
    drawn.set(LEGS_SURFACE, ['b']);
    fire('mousemove', LEGS_SURFACE, at());
    expect(JSON.stringify(filters.get(HOVER_SURFACE))).toContain('"b"');
  });

  it('a lit leg that is no longer drawn is not lit again from an old event (D1-03)', () => {
    const { host, drawn, filters, fire } = fakeHost();
    renderHook(() => {
      usePickOnMap(host, () => undefined);
    });
    // The planned line went (Planned lines off); only the surface dot of the same well remains.
    drawn.set(LEGS_PLANNED, []);
    drawn.set(LEGS_SURFACE, ['a']);
    fire('mousemove', LEGS_PLANNED, at());
    expect(filters.get(HOVER_PLANNED)).toEqual([
      'all',
      ['==', ['get', 'role'], 'planned'],
      ['==', ['get', 'uwi'], 'a'],
    ]);
    // The filter keeps the role: with no planned feature in the source, nothing of it is shown.
  });

  it('stops listening when the map goes', () => {
    const { host, listeners, canvas, drawn, fire } = fakeHost();
    const { unmount } = renderHook(() => {
      usePickOnMap(host, () => undefined);
    });
    drawn.set(LEGS_LINE, ['a']);
    fire('mousemove', LEGS_LINE, at());
    expect(canvas.style.cursor).toBe('pointer');
    unmount();
    expect(listeners.size).toBe(0);
    expect(canvas.style.cursor).toBe('');
  });

  it('wellUnder is true for any feature of the wells at the point, mark or leg', () => {
    const { host, drawn } = fakeHost();
    expect(wellUnder(host, at())).toBe(false);
    drawn.set(LEGS_PLANNED, ['a']);
    expect(wellUnder(host, at())).toBe(true);
    expect(wellUnder(host, {})).toBe(false);
  });
});
