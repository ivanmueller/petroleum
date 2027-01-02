import { describe, expect, it } from 'vitest';

import type { AroundWell, AroundWells } from '../api/around';
import { madeUpMonths, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { allLoaded, wellsNear } from './around';
import { askedFor, closestRead, drawnFrom, firstYearRead, listedRead, sideBySide } from './chosen';
import type { Column } from './ground';
import { rightsOver } from './ground';
import { wellsBox, zoneWellsBox } from './overviewBoxes';
import { middleRate } from './sources';

// The wells of other zones beside a parcel, all made up (F-569-5b).

const [VIKING, DUVERNAY] = [39, 68];
const at = madeUpWell(0).surface;
const circle = [{ at, km: 10.05 }];
/** So many wells, 100 m apart, from a number on. */
const some = (from: number, n: number, extra: Partial<AroundWell> = {}) =>
  Array.from({ length: n }, (_, i) =>
    madeUpWell(from + i, {
      ...{ surface: [at[0] + (from + i) * 0.0015, at[1]], path: null, poolName: 'VIKING A' },
      ...extra,
    }),
  );
const mix = (pools: string[] | null) => ({ poolName: 'COMMINGLED POOL 001', pools });
const around = (wells: AroundWell[], extra: Partial<AroundWells> = {}) => {
  const answer = madeUpWells({ wells, near: circle, productionFrom: '2022-01', ...extra });
  return { answer, wells: wellsNear(at, answer) };
};
const numbers = (wells: readonly { uwi: string }[]) => wells.map((w) => Number(w.uwi.slice(3, 5)));

describe('the wells whose production is asked for', () => {
  const wells = [
    ...some(1, 2, mix(['VIKING A', 'CARDIUM B'])),
    ...some(3, 1, { poolName: 'ZQX' }),
    ...some(4, 1, { fluid: 'Water' }),
    ...some(5, 1, { spudDate: '2015-01-01' }),
    ...some(6, 1, { spudDate: null }),
    ...some(7, 30),
    ...some(37, 5, { poolName: 'DUVERNAY A' }),
  ];

  it('are the closest 24, whatever they are, until wells near parcels are loaded', () => {
    const { answer, wells: near } = around(wells, { near: null });
    const first = Array.from({ length: 24 }, (_, i) => i + 1);
    expect(numbers(askedFor(near, answer, new Set([DUVERNAY])))).toEqual(first);
    expect(numbers(firstYearRead(near, answer, new Set([DUVERNAY])))).toEqual(first);
    // Of a zone, every one that makes oil or gas, an older one too.
    expect(numbers(sideBySide(near, answer))).toEqual(
      near.map((_, i) => i + 1).filter((n) => n !== 4),
    );
  });

  it('are then the closest 24 that can be compared, for each comparison', () => {
    const { answer, wells: near } = around(wells);
    expect(numbers(closestRead(near, answer))).toEqual([5, 6, ...range(7, 22)]);
    expect(numbers(firstYearRead(near, answer, new Set([DUVERNAY])))).toEqual(range(37, 5));
    expect(numbers(firstYearRead(near, answer, new Set([VIKING])))).toEqual(range(7, 24));
    expect(firstYearRead(near, answer, new Set())).toEqual([]);
    expect(numbers(askedFor(near, answer, new Set([DUVERNAY])))).toEqual([
      ...[5, 6, ...range(7, 22)],
      ...range(37, 5),
    ]);
    const viking = near.filter((w) => w.poolName === 'VIKING A');
    // The chart answers for those too old, or with no date, and not for the six further away.
    expect(numbers(drawnFrom(viking, answer))).toEqual([5, 6, ...range(7, 24)]);
    expect(numbers(sideBySide(viking, answer))).toEqual(range(7, 24));
    // The table lists the closest 24 whenever they started (F-575).
    expect(numbers(listedRead(viking, answer))).toEqual([5, 6, ...range(7, 22)]);
    expect(listedRead(viking, { ...answer, near: null })).toEqual(
      viking.filter((w) => w.type !== null),
    );
    // With no production loaded, no start is asked of them.
    expect(numbers(sideBySide(viking, { ...answer, productionFrom: null })).slice(0, 3)).toEqual([
      5, 6, 7,
    ]);
  });
});
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

it('takes the middle of one month, never of the last of each (F-569-5b-D1-01)', () => {
  const near = around(some(1, 4));
  const ending = (last: string, rate: number) => {
    const months = madeUpMonths(last, [rate * 31]);
    return { ...months, source: { ...months.source, lastMonth: last } };
  };
  const state = (fourth: string) => ({
    ...{ phase: 'ready' as const, ...near, failed: 0 },
    production: new Map(
      near.wells.map((w, i) => [
        w.uwi,
        ending(i === 0 ? '2026-08' : i === 3 ? fourth : '2026-10', i + 1),
      ]),
    ),
  });
  // The closest ends in August: it is in no middle of October, and gives it no name.
  expect(middleRate(state('2026-10'))).toMatchObject({ month: '2026-10', middle: 3 });
  expect(middleRate(state('2026-08'))).toBeNull();
  // Its own rate is still listed, with its own month.
  expect(wellsBox(state('2026-10'))?.list[0]?.at(-1)).toBe('1.0 m³/d, Aug 2026');
});

it('takes no mixed well into a middle', () => {
  const near = around([...some(1, 3, mix(['VIKING A'])), ...some(4, 2)]);
  const production = new Map(near.wells.map((w) => [w.uwi, madeUpMonths('2026-10', [310])]));
  const state = { phase: 'ready' as const, ...near, failed: 0, production };
  expect(middleRate(state)).toBeNull();
  const unread = { ...state, production: new Map([...production].slice(3)) };
  expect(wellsBox(unread)?.list.map((r) => r.at(-1))[0]).toBe('– not read');
});

describe('the wells counted by zone', () => {
  const spread = { middle: 1000, low: 1000, high: 1000 };
  const column: Column = {
    ...{ points: 1, onParcel: true },
    zones: [28, VIKING, 45, DUVERNAY].map((zone) => ({
      ...{ zone, name: `Mock ${String(zone)}`, depth: spread, thickness: spread, points: 1 },
    })),
  };
  const parcel = { ...madeUpParcel(5, JAN_13, null, '256'), centre: at };
  const rows = (wells: AroundWell[], extra: Partial<AroundWells> = {}) => {
    const near = around(wells, { plays: new Map(), ...extra });
    const rights = rightsOver(parcel, column, null, near);
    return { near, rights, said: rights.rows.map((r) => [r.wells, r.counted]) };
  };
  const NOT = [null, false];

  it('are all there are where the circle holds the whole search', () => {
    expect(rows([]).said).toEqual([0, 0, 0, 0].map((n) => [n, true]));
    expect(rows(some(1, 2)).said).toEqual([
      [0, true],
      [2, true],
      [0, true],
      [0, true],
    ]);
    const cut = [NOT, [2, false], NOT, NOT];
    expect(rows(some(1, 2), { truncated: true }).said).toEqual(cut);
    expect(rows(some(1, 2), { near: null }).said).toEqual(cut);
    // The sale is over: its circle is gone, and another's reaches only part of the land around.
    const other = [{ at: [at[0] + 0.05, at[1]] as [number, number], km: 10.05 }];
    expect(rows(some(1, 2), { near: other }).said).toEqual(cut);
    const small = {
      west: at[0] - 0.01,
      south: at[1] - 0.01,
      east: at[0] + 0.01,
      north: at[1] + 0.01,
    };
    expect(rows(some(1, 2), { asked: small }).said).toEqual(cut);
  });

  it('leave room for a mixed well only in the zones it could be in', () => {
    const mixed = (pools: string[] | null) => rows([...some(1, 2), ...some(3, 1, mix(pools))]).said;
    expect(mixed(['VIKING A', 'CARDIUM B'])).toEqual([NOT, [2, false], [0, true], [0, true]]);
    for (const pools of [['CARDIUM B', 'ZQX'], null])
      expect(mixed(pools)).toEqual([NOT, [2, false], NOT, NOT]);
    expect(rows([...some(1, 2), ...some(3, 1, { poolName: 'ZQX' })]).said).toEqual([
      ...[NOT, [2, false], NOT, NOT],
    ]);
  });

  it('are told apart from those that mix zones, and those not settled', () => {
    const { near, rights } = rows([
      ...[...some(1, 2), ...some(3, 1, mix(['CARDIUM B'])), ...some(4, 1, { poolName: 'ZQX' })],
    ]);
    const state = { phase: 'ready' as const, ...near, failed: 0, production: new Map() };
    const box = zoneWellsBox(state, rights, rights.rows.slice(1, 2), false);
    expect(box?.steps.map((s) => [s.name, s.value])).toEqual([
      ['Producing wells within 10 km', '4'],
      ['Mix zones, left out', '1'],
      ['Their zone not settled, left out', '1'],
      ['In the Mock 39', '2'],
    ]);
  });

  it('a play loaded whole counts its own zone where the others are not loaded', () => {
    const play = { near: [], plays: new Map([['duvernay', 'Duvernay']]) };
    const found = rows([], { ...play, dates: new Map([['duvernay', '2026-12-03']]) });
    expect(found.said).toEqual([NOT, NOT, NOT, [0, true]]);
    expect(allLoaded(at, found.near.answer)).toBe(false);
  });
});
