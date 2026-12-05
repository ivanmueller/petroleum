import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PipelineSquareAnswer, PipelinesSource } from './answer';
import {
  MADE_UP_PIPELINE_LOAD,
  MADE_UP_PIPELINES,
  madeUpPipelinesSource,
  squareAnswer,
} from './madeUp';
import { PIPELINES_SOURCE } from './mapLayer';
import { FakeHost } from './testHost';
import { usePipelines } from './usePipelines';
import { tileBounds } from '@grain/domain';

const WIDE = { west: -120, south: 49, east: -110, north: 60 };

/** A source the test answers by hand, square by square. */
function heldSource() {
  const asked: {
    resolve: (a: PipelineSquareAnswer) => void;
    reject: (e: unknown) => void;
    signal: AbortSignal;
    tile: { z: number; x: number; y: number };
  }[] = [];
  const source: PipelinesSource = {
    madeUp: true,
    square: (tile, _level, signal) =>
      new Promise((resolve, reject) => {
        asked.push({ resolve, reject, signal, tile });
      }),
  };
  const answer = (i: number, load = MADE_UP_PIPELINE_LOAD) => {
    const a = asked[i];
    if (!a) throw new Error('nothing asked');
    a.resolve(squareAnswer(MADE_UP_PIPELINES, tileBounds(a.tile), 'far', load));
  };
  return { source, asked, answer };
}

describe('the Pipelines layer’s keep rule (F-456-10)', () => {
  it('asks for nothing and draws nothing while off', () => {
    const host = new FakeHost();
    const square = vi.fn();
    const source = { madeUp: true, square };
    const { result } = renderHook(() => usePipelines(host, source, false));
    expect(result.current.state).toEqual({ phase: 'off' });
    expect(square).not.toHaveBeenCalled();
    expect(host.features(PIPELINES_SOURCE)).toEqual([]);
  });

  it('waits for the map', () => {
    const source = madeUpPipelinesSource();
    const { result } = renderHook(() => usePipelines(null, source, true));
    expect(result.current.state).toEqual({ phase: 'no-map' });
  });

  it('draws the view’s lines once every square has answered, with the load', async () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    const source = madeUpPipelinesSource();
    const { result } = renderHook(() => usePipelines(host, source, true));
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    const s = result.current.state;
    if (s.phase !== 'ready') return;
    expect(s.load).toEqual(MADE_UP_PIPELINE_LOAD);
    expect(s.lines.length).toBeGreaterThan(0);
    expect(host.features(PIPELINES_SOURCE)).toHaveLength(s.lines.length);
  });

  it('a move clears the view before at once, and its late answer is never drawn', () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    const held = heldSource();
    const { result } = renderHook(() => usePipelines(host, held.source, true));
    const before = held.asked.length;
    act(() => {
      host.move(WIDE, 5.5);
    });
    expect(held.asked[0]?.signal.aborted).toBe(true);
    expect(result.current.state.phase).toBe('loading');
    act(() => {
      for (let i = 0; i < before; i += 1) held.answer(i);
    });
    expect(host.features(PIPELINES_SOURCE)).toEqual([]);
  });

  it('switched off: the request stopped and the map cleared', async () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    const held = heldSource();
    const { result, rerender } = renderHook(({ on }) => usePipelines(host, held.source, on), {
      initialProps: { on: true },
    });
    rerender({ on: false });
    expect(held.asked.every((a) => a.signal.aborted)).toBe(true);
    expect(result.current.state).toEqual({ phase: 'off' });
    await Promise.resolve();
    expect(host.features(PIPELINES_SOURCE)).toEqual([]);
  });

  it('one square failing fails the view, stops the others, and Try again asks afresh', async () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    const held = heldSource();
    const { result } = renderHook(() => usePipelines(host, held.source, true));
    expect(held.asked.length).toBeGreaterThan(1);
    await act(async () => {
      held.asked[0]?.reject(new Error('refused'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.state).toEqual({ phase: 'failed' });
    expect(held.asked.slice(1).every((a) => a.signal.aborted)).toBe(true);
    const count = held.asked.length;
    act(() => {
      result.current.retry();
    });
    expect(held.asked.length).toBeGreaterThan(count);
    expect(result.current.state.phase).toBe('loading');
  });

  it('squares of two loads fail the view: nothing drawn under one date (F-456-10-D1-04)', async () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    const held = heldSource();
    const { result } = renderHook(() => usePipelines(host, held.source, true));
    await act(async () => {
      held.asked.forEach((_a, i) => {
        held.answer(
          i,
          i === 0
            ? { ...MADE_UP_PIPELINE_LOAD, loadedAt: '2025-12-16T10:15:00Z' }
            : MADE_UP_PIPELINE_LOAD,
        );
      });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.state).toEqual({ phase: 'failed' });
    expect(host.features(PIPELINES_SOURCE)).toEqual([]);
  });

  it('a view outside Alberta asks nothing; a view too wide says so', () => {
    const host = new FakeHost();
    host.bounds = { west: 10, south: 40, east: 12, north: 42 };
    const square = vi.fn();
    const source = { madeUp: true, square };
    const { result } = renderHook(() => usePipelines(host, source, true));
    expect(result.current.state).toEqual({ phase: 'no-view' });
    act(() => {
      host.move(WIDE, 12);
    });
    expect(result.current.state).toEqual({ phase: 'too-wide' });
    expect(square).not.toHaveBeenCalled();
  });

  it('a change of map type draws the kept lines again, asking for nothing', async () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    const source = madeUpPipelinesSource();
    const spy = vi.spyOn(source, 'square');
    const { result } = renderHook(() => usePipelines(host, source, true));
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    const n = host.features(PIPELINES_SOURCE).length;
    const asked = spy.mock.calls.length;
    act(() => {
      host.restyle();
    });
    expect(host.features(PIPELINES_SOURCE)).toHaveLength(n);
    expect(spy.mock.calls.length).toBe(asked);
  });

  it('nothing is written to the map while its style loads, and the answer is drawn once it has', async () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    host.styled = false;
    const source = madeUpPipelinesSource();
    const { result } = renderHook(() => usePipelines(host, source, true));
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    expect(host.sources.size).toBe(0);
    act(() => {
      host.styled = true;
      for (const l of host.styledListeners) l();
    });
    expect(host.features(PIPELINES_SOURCE).length).toBeGreaterThan(0);
  });

  it('unmounted (sign-out): the request stopped and the map cleared', () => {
    const host = new FakeHost();
    host.bounds = WIDE;
    host.zoom = 5;
    const held = heldSource();
    const { unmount } = renderHook(() => usePipelines(host, held.source, true));
    unmount();
    expect(held.asked.every((a) => a.signal.aborted)).toBe(true);
    expect(host.moveListeners.size).toBe(0);
    expect(host.features(PIPELINES_SOURCE)).toEqual([]);
  });
});
