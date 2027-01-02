import { describe, expect, it } from 'vitest';

import { boxHolds, countsWhole, coveredBy, placeOfWell, type WellPlace } from './nearWells';
import { kilometresApart } from './st37';

// Made-up places and wells only (F-569-5).

const AT = [-116, 54] as const;
/** So many kilometres north of AT. */
const north = (km: number) => [AT[0], AT[1] + km / 111.195] as const;
const WIDE = { west: -116.2, south: 53.88, east: -115.8, north: 54.12 };

describe('where every producing well is loaded', () => {
  it('is where the whole search lies in one circle, not its middle alone', () => {
    const circle = (km: number) => [{ at: north(km), km: 10.05 }];
    expect(coveredBy(circle(0), WIDE, AT, 10)).toBe(true);
    expect(coveredBy(circle(0.049), WIDE, AT, 10)).toBe(true);
    expect(coveredBy(circle(0.051), WIDE, AT, 10)).toBe(false);
    expect(coveredBy(circle(5), WIDE, AT, 10)).toBe(false);
    expect(coveredBy(circle(5), WIDE, AT, 5)).toBe(true);
    // Two that hold it together hold it in neither.
    expect(coveredBy([...circle(2), ...circle(-2)], WIDE, AT, 10)).toBe(false);
    expect(coveredBy([], WIDE, AT, 10)).toBe(false);
  });

  it('is not where the box asked for leaves part of the search out (F-569-5-D1-01)', () => {
    const circles = [{ at: AT, km: 10.05 }];
    const small = { west: -116.015, south: 53.991, east: -115.985, north: 54.009 };
    expect(coveredBy(circles, small, AT, 10)).toBe(false);
    expect(coveredBy(circles, { ...WIDE, west: -116.1 }, AT, 10)).toBe(false);
    expect(coveredBy(circles, { ...WIDE, north: 54.08 }, AT, 10)).toBe(false);
  });

  it('a box holds a circle only when it holds its every point', () => {
    const up = 10 / 111.1949;
    const across = (lat: number) => up / Math.cos((lat * Math.PI) / 180);
    const box = (by: number) => ({
      ...{ west: AT[0] - by, east: AT[0] + by, south: 53.9, north: 54.1 },
    });
    // Its widest is toward the pole: the width at its middle's latitude is a little short.
    expect(boxHolds(box(across(54)), AT, 10)).toBe(false);
    expect(boxHolds(box(across(54.1)), AT, 10)).toBe(true);
    const edge = [AT[0] + across(54.1), 54.0001] as const;
    expect(kilometresApart(AT, edge)).toBeGreaterThan(10);
    expect(boxHolds({ west: -180, east: 180, south: -90, north: 90 }, [0, 90], 10)).toBe(false);
  });
});

describe("a zone's wells", () => {
  const [VIKING, DUVERNAY] = [39, 68];
  const present = new Set([28, VIKING, 45, DUVERNAY]);
  const place = (poolName: string | null, pools: string[] | null = null, poolCode = 1) =>
    placeOfWell({ poolCode, poolName, pools }, present);

  it('takes a commingled pool as mixed before any zone rule', () => {
    expect(place('VIKING A')).toEqual({ kind: 'zone', zone: VIKING });
    expect(place('ANY', null, 728001)).toEqual({ kind: 'zone', zone: DUVERNAY });
    expect(place('COMMINGLED POOL 001', ['VIKING A', 'CARDIUM B'], 728001)).toEqual({
      ...{ kind: 'mixed', zones: [28, VIKING], whole: true },
    });
    expect(place('COMMINGLED POOL 001', ['VIKING A', 'ZQX']).kind).toBe('mixed');
    expect(place('COMMINGLED POOL 001')).toEqual({ kind: 'mixed', zones: [], whole: false });
    expect(place(null)).toEqual({ kind: 'unsettled' });
    expect(place('ZQX A')).toEqual({ kind: 'unsettled' });
  });

  it('are all counted only where no other well could be one of them', () => {
    const viking: WellPlace = { kind: 'zone', zone: VIKING };
    const mixed = (zones: number[], whole = true): WellPlace => ({ kind: 'mixed', zones, whole });
    expect(countsWhole([], VIKING, true)).toBe(true);
    expect(countsWhole([viking, viking], VIKING, true)).toBe(true);
    expect(countsWhole([viking], DUVERNAY, true)).toBe(true);
    expect(countsWhole([viking, mixed([28, DUVERNAY])], VIKING, true)).toBe(true);
    expect(countsWhole([viking, mixed([28, VIKING])], VIKING, true)).toBe(false);
    expect(countsWhole([mixed([28], false)], VIKING, true)).toBe(false);
    expect(countsWhole([viking, { kind: 'unsettled' }], VIKING, true)).toBe(false);
    expect(countsWhole([viking], VIKING, false)).toBe(false);
  });
});
