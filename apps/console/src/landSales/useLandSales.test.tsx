// The Land sales layer's keep rule (F-456-11): dots far out, kept through moves; outlines close in,
// asked for per view; crossing the zoom drops and asks for the other form. Made-up records only.

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FakeHost } from '../pipelines/testHost';
import type { LandSalesAnswer, LandSalesSource } from './answer';
import {
  MADE_UP_LAND_SALES_META,
  MADE_UP_PARCELS,
  madeUpLandSalesSource,
  parcelDots,
  parcelsInBox,
} from './madeUp';
import { LAND_DOTS_SOURCE, LAND_SALES_SOURCE } from './mapLayer';
import { mergeLandAnswers, MixedLandLoads, OUTLINES_FROM, useLandSales } from './useLandSales';

const WIDE = { west: -120, south: 49, east: -110, north: 60 };
const CLOSE = OUTLINES_FROM + 1;
const FAR = OUTLINES_FROM - 3;

interface Asked {
  form: 'dots' | 'box';
  resolve: (a: LandSalesAnswer) => void;
  reject: (e: unknown) => void;
  signal: AbortSignal;
}

/** A source the test answers by hand. */
function heldSource() {
  const asked: Asked[] = [];
  const hold = (form: Asked['form'], signal: AbortSignal) =>
    new Promise<LandSalesAnswer>((resolve, reject) => {
      asked.push({ form, resolve, reject, signal });
    });
  const source: LandSalesSource = {
    madeUp: true,
    inBox: (_box, signal) => hold('box', signal),
    dots: (signal) => hold('dots', signal),
  };
  const answer = (i: number, meta = MADE_UP_LAND_SALES_META) => {
    const a = asked[i];
    if (!a) throw new Error('nothing asked');
    act(() => {
      a.resolve(
        a.form === 'dots'
          ? parcelDots(MADE_UP_PARCELS, meta)
          : parcelsInBox(MADE_UP_PARCELS, WIDE, meta),
      );
    });
  };
  return { source, asked, answer };
}

const hostAt = (zoom: number) => {
  const host = new FakeHost();
  host.bounds = WIDE;
  host.zoom = zoom;
  return host;
};

describe('the Land sales layer’s keep rule (F-456-11)', () => {
  it('asks for nothing and draws nothing while off', () => {
    const host = hostAt(FAR);
    const inBox = vi.fn();
    const dots = vi.fn();
    const source = { madeUp: true, inBox, dots };
    const { result } = renderHook(() => useLandSales(host, source, false));
    expect(result.current.state).toEqual({ phase: 'off' });
    expect(inBox).not.toHaveBeenCalled();
    expect(dots).not.toHaveBeenCalled();
    expect(host.features(LAND_DOTS_SOURCE)).toEqual([]);
  });

  it('waits for the map', () => {
    const source = madeUpLandSalesSource();
    const { result } = renderHook(() => useLandSales(null, source, true));
    expect(result.current.state).toEqual({ phase: 'no-map' });
  });

  it('far out, asks for the dots once and keeps them through moves', async () => {
    const host = hostAt(FAR);
    const { source, asked, answer } = heldSource();
    const { result } = renderHook(() => useLandSales(host, source, true));
    expect(result.current.state.phase).toBe('loading');
    answer(0);
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    expect(host.features(LAND_DOTS_SOURCE)).toHaveLength(MADE_UP_PARCELS.length);
    act(() => {
      host.move({ west: -115, south: 50, east: -112, north: 52 }, FAR + 1);
    });
    expect(asked).toHaveLength(1);
    expect(host.features(LAND_DOTS_SOURCE)).toHaveLength(MADE_UP_PARCELS.length);
    const ready = result.current.state;
    expect(ready.phase === 'ready' && ready.form).toBe('dots');
  });

  it('close in, asks per view and drops the answer before', async () => {
    const host = hostAt(CLOSE);
    const { source, asked, answer } = heldSource();
    const { result } = renderHook(() => useLandSales(host, source, true));
    expect(asked[0]?.form).toBe('box');
    answer(0);
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    expect(host.features(LAND_SALES_SOURCE).length).toBeGreaterThan(0);
    act(() => {
      host.move(WIDE, CLOSE);
    });
    expect(asked).toHaveLength(2);
    expect(host.features(LAND_SALES_SOURCE)).toEqual([]);
    expect(result.current.state.phase).toBe('loading');
  });

  it('crossing the zoom drops what is kept and asks for the other form; a stale answer is never drawn', async () => {
    const host = hostAt(FAR);
    const { source, asked, answer } = heldSource();
    const { result } = renderHook(() => useLandSales(host, source, true));
    act(() => {
      host.move(WIDE, CLOSE);
    });
    expect(asked.map((a) => a.form)).toEqual(['dots', 'box']);
    expect(asked[0]?.signal.aborted).toBe(true);
    answer(0);
    expect(host.features(LAND_DOTS_SOURCE)).toEqual([]);
    answer(1);
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    expect(host.features(LAND_SALES_SOURCE).length).toBeGreaterThan(0);
    act(() => {
      host.move(WIDE, FAR);
    });
    expect(asked[2]?.form).toBe('dots');
    expect(host.features(LAND_SALES_SOURCE)).toEqual([]);
  });

  it('a view whose boxes come from different loads fails', () => {
    const later = { ...MADE_UP_LAND_SALES_META, loadedAt: '2026-04-01T08:00:00Z' };
    expect(() =>
      mergeLandAnswers([parcelDots(MADE_UP_PARCELS), parcelDots(MADE_UP_PARCELS, later)]),
    ).toThrow(MixedLandLoads);
    const one = mergeLandAnswers([parcelDots(MADE_UP_PARCELS), parcelDots(MADE_UP_PARCELS)]);
    expect(one.parcels).toHaveLength(MADE_UP_PARCELS.length);
  });

  it('a failure clears the map and says so; Try again asks afresh, far out too', async () => {
    const host = hostAt(FAR);
    const { source, asked, answer } = heldSource();
    const { result } = renderHook(() => useLandSales(host, source, true));
    act(() => {
      asked[0]?.reject(new Error('refused'));
    });
    await waitFor(() => {
      expect(result.current.state.phase).toBe('failed');
    });
    expect(host.features(LAND_DOTS_SOURCE)).toEqual([]);
    act(() => {
      host.move(WIDE, FAR);
    });
    expect(asked).toHaveLength(2);
    act(() => {
      result.current.retry();
    });
    expect(asked).toHaveLength(3);
    expect(asked[1]?.signal.aborted).toBe(true);
    answer(2);
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
  });

  it('switched off or unmounted: the request stopped, the map cleared', async () => {
    const host = hostAt(FAR);
    const { source, asked, answer } = heldSource();
    const { result, rerender, unmount } = renderHook(({ on }) => useLandSales(host, source, on), {
      initialProps: { on: true },
    });
    answer(0);
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    rerender({ on: false });
    expect(result.current.state).toEqual({ phase: 'off' });
    expect(host.features(LAND_DOTS_SOURCE)).toEqual([]);
    rerender({ on: true });
    expect(asked).toHaveLength(2);
    unmount();
    expect(asked[1]?.signal.aborted).toBe(true);
    expect(host.moveListeners.size).toBe(0);
  });

  it('a change of map type draws what is kept again, asking nothing', async () => {
    const host = hostAt(FAR);
    const { source, asked, answer } = heldSource();
    const { result } = renderHook(() => useLandSales(host, source, true));
    answer(0);
    await waitFor(() => {
      expect(result.current.state.phase).toBe('ready');
    });
    act(() => {
      host.restyle();
    });
    expect(asked).toHaveLength(1);
    expect(host.features(LAND_DOTS_SOURCE)).toHaveLength(MADE_UP_PARCELS.length);
  });
});
