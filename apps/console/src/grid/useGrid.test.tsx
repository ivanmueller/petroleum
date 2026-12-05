import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { tileBounds, type GridLevel } from '@grain/domain';

import { FakeHost } from '../pipelines/testHost';
import { GRID_COLOUR } from '../styles/tokens';
import type { GridSource, GridSquareAnswer } from './answer';
import { madeUpGridShapes, madeUpGridSource } from './madeUp';
import { GRID_LAYER, GRID_SOURCE } from './mapLayer';
import { useGrid } from './useGrid';

// A made-up view in Alberta, at the zoom of the sections.
const NEAR = { west: -114.2, south: 53.4, east: -113.8, north: 53.6 };

/** A source the test answers by hand, square by square. */
function heldSource() {
  const asked: {
    resolve: (a: GridSquareAnswer) => void;
    reject: (e: unknown) => void;
    signal: AbortSignal;
    tile: { z: number; x: number; y: number };
    level: GridLevel;
  }[] = [];
  const source: GridSource = {
    madeUp: true,
    square: (tile, level, signal) =>
      new Promise((resolve, reject) => {
        asked.push({ resolve, reject, signal, tile, level });
      }),
  };
  const answer = (i: number) => {
    const a = asked[i];
    if (!a) throw new Error('nothing asked');
    a.resolve({
      type: 'FeatureCollection',
      features: madeUpGridShapes(a.level, tileBounds(a.tile)),
    });
  };
  return { source, asked, answer };
}

const edgesOn = (host: FakeHost) => {
  const [f] = host.features(GRID_SOURCE) as { geometry: { coordinates: unknown[] } }[];
  return f?.geometry.coordinates.length ?? 0;
};

describe('the Township grid layer’s keep rule (F-456-12)', () => {
  it('asks for nothing and draws nothing while off', () => {
    const host = new FakeHost();
    const square = vi.fn();
    const source = { madeUp: true, square };
    const { result } = renderHook(() => useGrid(host, source, false, 'light'));
    expect(result.current.state).toEqual({ phase: 'off' });
    expect(square).not.toHaveBeenCalled();
    expect(host.features(GRID_SOURCE)).toEqual([]);
  });

  it('waits for the map', () => {
    const source = madeUpGridSource();
    const { result } = renderHook(() => useGrid(null, source, true, 'light'));
    expect(result.current.state).toEqual({ phase: 'no-map' });
  });

  it('farther out than zoom 7 asks nothing and says to zoom in', () => {
    const host = new FakeHost();
    host.bounds = NEAR;
    host.zoom = 4.6;
    const square = vi.fn();
    const source = { madeUp: true, square };
    const { result } = renderHook(() => useGrid(host, source, true, 'light'));
    expect(result.current.state).toEqual({ phase: 'zoom-in' });
    expect(square).not.toHaveBeenCalled();
  });

  it('draws the view’s edges once every square has answered, with the level drawn', async () => {
    const host = new FakeHost();
    host.bounds = NEAR;
    host.zoom = 11;
    const held = heldSource();
    const { result } = renderHook(() => useGrid(host, held.source, true, 'light'));
    expect(result.current.state).toEqual({ phase: 'loading', level: 'section' });
    expect(held.asked.length).toBeGreaterThan(1);
    for (let i = 0; i < held.asked.length - 1; i += 1) held.answer(i);
    await act(async () => {
      await Promise.resolve();
    });
    expect(edgesOn(host)).toBe(0);
    held.answer(held.asked.length - 1);
    await waitFor(() => {
      expect(result.current.state).toMatchObject({ phase: 'ready', level: 'section' });
    });
    expect(edgesOn(host)).toBeGreaterThan(0);
  });

  it('a move stops the earlier requests and never draws their answers', async () => {
    const host = new FakeHost();
    host.bounds = NEAR;
    host.zoom = 9;
    const held = heldSource();
    const { result } = renderHook(() => useGrid(host, held.source, true, 'light'));
    const first = held.asked.length;
    act(() => {
      host.move({ west: -113.2, south: 52.4, east: -112.8, north: 52.6 }, 9);
    });
    expect(held.asked.slice(0, first).every((a) => a.signal.aborted)).toBe(true);
    for (let i = 0; i < first; i += 1) held.answer(i);
    await act(async () => {
      await Promise.resolve();
    });
    expect(edgesOn(host)).toBe(0);
    expect(result.current.state.phase).toBe('loading');
    for (let i = first; i < held.asked.length; i += 1) held.answer(i);
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    expect(edgesOn(host)).toBeGreaterThan(0);
  });

  it('one failed square fails the view: nothing drawn, the others stopped; Try again asks afresh', async () => {
    const host = new FakeHost();
    host.bounds = NEAR;
    host.zoom = 11;
    const held = heldSource();
    const { result } = renderHook(() => useGrid(host, held.source, true, 'light'));
    const n = held.asked.length;
    held.answer(0);
    held.asked[1]?.reject(new Error('the made-up square failed'));
    await waitFor(() => {
      expect(result.current.state).toEqual({ phase: 'failed' });
    });
    expect(held.asked.slice(0, n).every((a) => a.signal.aborted)).toBe(true);
    expect(edgesOn(host)).toBe(0);
    act(() => {
      result.current.retry();
    });
    expect(held.asked.length).toBe(2 * n);
  });

  it('switched off: stops, drops and clears; on again asks afresh', async () => {
    const host = new FakeHost();
    host.bounds = NEAR;
    host.zoom = 11;
    const source = madeUpGridSource();
    const spy = vi.spyOn(source, 'square');
    const { result, rerender } = renderHook(({ on }) => useGrid(host, source, on, 'light'), {
      initialProps: { on: true },
    });
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    const asked = spy.mock.calls.length;
    rerender({ on: false });
    expect(result.current.state).toEqual({ phase: 'off' });
    expect(edgesOn(host)).toBe(0);
    rerender({ on: true });
    expect(spy.mock.calls.length).toBe(2 * asked);
    await waitFor(() => {
      expect(edgesOn(host)).toBeGreaterThan(0);
    });
  });

  it('a change of map type draws what is kept in the new colour, asking for nothing', async () => {
    const host = new FakeHost();
    host.bounds = NEAR;
    host.zoom = 11;
    const source = madeUpGridSource();
    const spy = vi.spyOn(source, 'square');
    const { result, rerender } = renderHook(({ kind }) => useGrid(host, source, true, kind), {
      initialProps: { kind: 'light' as 'light' | 'satellite' },
    });
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    const asked = spy.mock.calls.length;
    const drawn = edgesOn(host);
    rerender({ kind: 'satellite' });
    act(() => {
      host.restyle();
    });
    expect(spy.mock.calls.length).toBe(asked);
    expect(edgesOn(host)).toBe(drawn);
    expect((host.layers.get(GRID_LAYER)?.paint as Record<string, unknown>)['line-color']).toBe(
      GRID_COLOUR.satellite,
    );
  });

  it('unmounted (sign-out): stops and clears', async () => {
    const host = new FakeHost();
    host.bounds = NEAR;
    host.zoom = 11;
    const held = heldSource();
    const { unmount } = renderHook(() => useGrid(host, held.source, true, 'light'));
    unmount();
    expect(held.asked.every((a) => a.signal.aborted)).toBe(true);
    expect(host.moveListeners.size).toBe(0);
    expect(host.styledListeners.size).toBe(0);
    held.answer(0);
    await act(async () => {
      await Promise.resolve();
    });
    expect(edgesOn(host)).toBe(0);
  });
});
