import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { AskAround, PlayMonths } from '../api/around';
import { answeringAround, madeUpMonths, madeUpWell, madeUpWells } from '../test/around';
import { madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import { useZoneWells } from './useZoneWells';
import type { ZoneWells } from './wellsPage';

const at = madeUpParcel(5, '2027-01-13', null, null).shape[0]?.[0]?.[0] ?? [0, 0];
const { surface } = madeUpWell(0);
const list = madeUpWells();
const zoneOf = (zone: number, n: number, play: string | null = null): ZoneWells => {
  const wells = Array.from({ length: n }, (_, i) =>
    madeUpWell(i, { uwi: `00/${String(zone)}-${String(i).padStart(3, '0')}W0/0`, surface }),
  );
  return {
    ...{ zone, name: `Mock ${String(zone)}`, count: String(n), whole: true, play },
    wells: wellsNear(at, { ...list, wells }),
  };
};
const months = (revision = '5') => {
  const answer = madeUpMonths('2026-08', [310, 300, 310]);
  return { ...answer, source: { ...answer.source, revision } };
};
const LINE = { wells: 0, left: 0, months: [] };
const playOf = (revision = '5'): PlayMonths => ({ revision, oil: LINE, gas: LINE });
const answers = (revisionOf: (uwi: string) => string = () => '5') =>
  vi.fn<AskAround['productions']>((uwis) =>
    Promise.resolve(new Map(uwis.map((uwi) => [uwi, months(revisionOf(uwi))]))),
  );
const ALONE: Parameters<typeof useZoneWells>[4] = { production: null, retry: () => undefined };
const hook = (ask: AskAround, zone: ZoneWells | null, opened = true, beside = ALONE) =>
  renderHook(
    (p: { zone: ZoneWells | null; opened: boolean; list: typeof list }) =>
      useZoneWells(ask, p.opened, p.list, p.zone, beside),
    { initialProps: { zone, opened, list } },
  );

describe('the production the Wells page compares (F-558-9)', () => {
  it('asks for all the zone’s wells, fifty at a time and two requests at once, shown together', async () => {
    const waiting: (() => void)[] = [];
    const productions = vi.fn<AskAround['productions']>(
      (uwis) =>
        new Promise((done) => {
          waiting.push(() => {
            done(new Map(uwis.map((uwi) => [uwi, months()])));
          });
        }),
    );
    const zone = zoneOf(68, 120);
    const { result } = hook(answeringAround({ productions }), zone);
    expect(productions.mock.calls.map(([uwis]) => uwis.length)).toEqual([50, 50]);
    expect(productions.mock.calls[0]?.[0][0]).toBe(zone.wells[0]?.uwi);
    await act(async () => {
      waiting[0]?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(productions.mock.calls.map(([uwis]) => uwis.length)).toEqual([50, 50, 20]);
    });
    expect(result.current.production).toEqual({ phase: 'loading' });
    act(() => {
      waiting.slice(1).forEach((done) => {
        done();
      });
    });
    await waitFor(() => {
      expect(result.current.production?.phase).toBe('ready');
    });
    const { production } = result.current;
    expect(production?.phase === 'ready' && production.answer.size).toBe(120);
  });

  it('asks for nothing before the part is opened, nor without a well that makes oil or gas', () => {
    const [productions, playMonths] = [answers(), vi.fn()];
    const ask = answeringAround({ productions, playMonths });
    hook(ask, zoneOf(68, 2, 'duvernay'), false);
    hook(ask, null);
    const other = zoneOf(68, 1, 'duvernay');
    const { result } = hook(ask, {
      ...other,
      wells: other.wells.map((w) => ({ ...w, type: null })),
    });
    expect(result.current).toMatchObject({ production: null, play: null });
    expect(productions).not.toHaveBeenCalled();
    expect(playMonths).not.toHaveBeenCalled();
  });

  it('a zone with no well to compare says so at once, and its wells’ rates are asked for (F-569-5b-R1-01, F-575)', async () => {
    for (const spudDate of ['2015-01-01', null]) {
      const [productions, playMonths] = [answers(), vi.fn()];
      const zone = zoneOf(68, 30, 'duvernay');
      const wells = zone.wells.map((w) => ({ ...w, spudDate }));
      const loaded = { ...list, near: [], productionFrom: '2022-01' };
      const ask = answeringAround({ productions, playMonths });
      const { result } = renderHook(() =>
        useZoneWells(ask, true, loaded, { ...zone, wells }, ALONE),
      );
      const nothing = { production: { phase: 'ready', answer: new Map() }, play: null };
      expect(result.current).toMatchObject({ ...nothing, listed: { phase: 'loading' } });
      await waitFor(() => {
        expect(result.current.listed?.phase).toBe('ready');
      });
      expect(result.current).toMatchObject({ ...nothing, comparing: 0 });
      expect([...(result.current.asked ?? [])]).toEqual(wells.slice(0, 24).map((w) => w.uwi));
      // The play's own middle has no chart to stand in (F-575-D1-02).
      expect(playMonths).not.toHaveBeenCalled();
    }
  });

  it('the older wells listed are in none of what is compared (F-575-D1-01)', async () => {
    const productions = answers();
    const zone = zoneOf(39, 4);
    const wells = zone.wells.map((w, i) => ({
      ...w,
      spudDate: i < 2 ? '2015-01-01' : '2024-05-01',
    }));
    const loaded = { ...list, near: [], productionFrom: '2022-01' };
    const { result } = renderHook(() =>
      useZoneWells(answeringAround({ productions }), true, loaded, { ...zone, wells }, ALONE),
    );
    await waitFor(() => {
      expect(result.current.listed?.phase).toBe('ready');
    });
    const uwis = wells.map((w) => w.uwi);
    const of = (found: typeof result.current.listed) =>
      found?.phase === 'ready' ? [...found.answer.keys()] : null;
    expect(productions.mock.calls.map(([asked]) => asked)).toEqual([uwis]);
    expect(of(result.current.listed)).toEqual(uwis);
    expect(of(result.current.production)).toEqual(uwis.slice(2));
    expect(result.current.comparing).toBe(2);
  });

  it('one request refused, or two loads, is failed until Try again', async () => {
    let refusing = true;
    const full = answers();
    const productions = vi.fn<AskAround['productions']>((uwis, signal) =>
      refusing && uwis.length < 50 ? Promise.resolve(null) : full(uwis, signal),
    );
    const { result } = hook(answeringAround({ productions }), zoneOf(68, 60));
    await waitFor(() => {
      expect(result.current.production).toEqual({ phase: 'failed' });
    });
    expect(productions).toHaveBeenCalledTimes(2);
    refusing = false;
    act(() => {
      result.current.retry();
    });
    expect(result.current.production).toEqual({ phase: 'loading' });
    await waitFor(() => {
      expect(result.current.production?.phase).toBe('ready');
    });
    const mixed = answers((uwi) => (uwi.includes('-059') ? '6' : '5'));
    const two = hook(answeringAround({ productions: mixed }), zoneOf(68, 60));
    await waitFor(() => {
      expect(two.result.current.production).toEqual({ phase: 'failed' });
    });
  });

  it('the play’s own middle failing leaves the rest; of another load, neither is shown', async () => {
    const zone = zoneOf(68, 2, 'duvernay');
    const playMonths = vi.fn<AskAround['playMonths']>(() => Promise.resolve(null));
    const ask = answeringAround({ productions: answers(), playMonths });
    const { result } = hook(ask, zone);
    await waitFor(() => {
      expect(result.current.production?.phase).toBe('ready');
      expect(result.current.play).toEqual({ phase: 'failed' });
    });
    expect(playMonths).toHaveBeenCalledWith('duvernay', expect.anything());
    playMonths.mockResolvedValue(playOf('6'));
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current).toMatchObject({
        production: { phase: 'failed' },
        play: { phase: 'failed' },
      });
    });
    playMonths.mockResolvedValue(playOf());
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current).toMatchObject({
        production: { phase: 'ready' },
        play: { phase: 'ready' },
      });
    });
  });

  it('production of another load than the table’s is not shown beside it', async () => {
    const retry = vi.fn();
    const productions = answers(() => '6');
    const ask = answeringAround({ productions });
    const zone = zoneOf(68, 2);
    const older = { production: new Map([['a well', months('5')]]), retry };
    const { result } = hook(ask, zone, true, older);
    await waitFor(() => {
      expect(result.current.production).toEqual({ phase: 'failed' });
    });
    // Both are asked for again, by the page's own wells: not the chart's alone.
    act(() => {
      result.current.retry();
    });
    expect(retry).toHaveBeenCalledOnce();
    expect(productions).toHaveBeenCalledOnce();
    const same = { production: new Map([['a well', months('6')]]), retry };
    const two = hook(ask, zone, true, same);
    await waitFor(() => {
      expect(two.result.current.production?.phase).toBe('ready');
    });
  });

  it('keeps a zone read, stops one left, and drops all of it when the list of wells is a new one', async () => {
    const signals: AbortSignal[] = [];
    const slow = zoneOf(39, 1);
    const full = answers();
    let held = true;
    const productions = vi.fn<AskAround['productions']>((uwis, signal) => {
      signals.push(signal);
      return held && uwis[0]?.startsWith('00/39')
        ? new Promise(() => undefined)
        : full(uwis, signal);
    });
    const ask = answeringAround({ productions });
    const first = zoneOf(68, 1);
    const { result, rerender } = hook(ask, slow);
    rerender({ zone: first, opened: true, list });
    expect(signals[0]?.aborted).toBe(true);
    await waitFor(() => {
      expect(result.current.production?.phase).toBe('ready');
    });
    held = false;
    rerender({ zone: slow, opened: true, list });
    expect(result.current.production).toEqual({ phase: 'loading' });
    await waitFor(() => {
      expect(result.current.production?.phase).toBe('ready');
    });
    rerender({ zone: first, opened: true, list });
    expect(result.current.production?.phase).toBe('ready');
    expect(productions).toHaveBeenCalledTimes(3);
    // The list was asked for again, from wherever on the page.
    rerender({ zone: first, opened: true, list: madeUpWells() });
    expect(result.current.production).toEqual({ phase: 'loading' });
    await waitFor(() => {
      expect(result.current.production?.phase).toBe('ready');
    });
    expect(productions).toHaveBeenCalledTimes(4);
  });
});
