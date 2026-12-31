import { expect, it } from 'vitest';

import type { OnGround } from '../api/onGround';
import { madeUpGround } from '../test/around';
import { madeUpParcel } from '../test/landSales';
import { groundNear, kmInside, noneSeen, placeOf, seenText } from './onGround';
import { spanOf } from './usePicture';

const parcel = madeUpParcel(5, '2027-01-13', null, null);
const near = (extra: Partial<OnGround> = {}) => {
  const found = groundNear(parcel, madeUpGround(extra));
  if (!found) throw new Error('no parcel');
  return found;
};

it('finds the nearest road of each kind, the sites with and without wells, and the reserves', () => {
  const { mapped, unmapped, sites, reserves, whole, here, around, seen } = near();
  expect(mapped?.km).toBeGreaterThan(0);
  expect(mapped?.inside).toBe(0);
  expect(unmapped?.km).toBe(0);
  expect(unmapped?.inside).toBeGreaterThan(0);
  expect(sites.unlisted.map((s) => s.km)).toEqual([0]);
  expect(sites.listed.map((s) => s.wells)).toEqual([3]);
  expect(reserves.map((r) => r.name)).toEqual(['Made-up Reserve 1']);
  expect([whole, here, around]).toEqual([true, 1, 1]);
  expect(seen).toEqual({ from: '2026-08-16', to: '2026-08-16' });
});

it('joins one reserve’s pieces, and leaves out what is too far', () => {
  const [one] = madeUpGround().reserves;
  if (!one) throw new Error('no reserve');
  const far = one.shape.map((p) => p.map((r) => r.map(([x, y]): [number, number] => [x + 3, y])));
  const { reserves } = near({ reserves: [one, { ...one }, { ...one, name: 'FAR', shape: far }] });
  expect(reserves).toHaveLength(1);
  expect(reserves[0]?.shape).toHaveLength(2 * one.shape.length);
});

it('knows what was not loaded from what was not read', () => {
  const { squares } = madeUpGround();
  expect(near({ squares: [] })).toMatchObject({ whole: false, here: 0, seen: null });
  const blank = near({ squares: squares.map((s) => ({ ...s, seen: null, read: 0 })) });
  expect(blank).toMatchObject({ whole: true, here: 0, around: 0, seen: null });
  expect([1, 0.5, 0].map(noneSeen)).toEqual(['None', 'None seen', 'Not read']);
});

it('dates each thing by its own picture, and the whole by every picture around the parcel', () => {
  const { squares } = madeUpGround();
  const { seen, sites, unmapped, clear } = near({
    squares: squares.map((s, i) => ({ ...s, seen: i === 78 ? '2026-08-16' : '2026-07-15' })),
  });
  expect(seen).toEqual({ from: '2026-07-15', to: '2026-08-16' });
  expect(clear).toBe(true);
  expect(sites.listed[0]?.seen).toBe('2026-07-15');
  expect(unmapped?.seen).toBe('2026-08-16');
});

it('measures the part of a line inside a shape', () => {
  const box: [number, number][] = [
    [0, 0],
    [0.01, 0],
    [0.01, 0.01],
    [0, 0.01],
    [0, 0],
  ];
  const line: [number, number][] = [
    [-0.01, 0.005],
    [0.02, 0.005],
  ];
  expect(kmInside([[box]], [line])).toBeCloseTo(1.11, 1);
});

it('lays the squares where they belong, and says two days when there are two', () => {
  const { x, y, across, down, corners } = spanOf([
    { x: 1501, y: 2601, jpeg: 'A' },
    { x: 1500, y: 2600, jpeg: 'A' },
  ]);
  expect([x, y, across, down]).toEqual([1500, 2600, 2, 2]);
  expect(corners).toEqual([
    placeOf([1500, 2600]),
    placeOf([1502, 2600]),
    placeOf([1502, 2602]),
    placeOf([1500, 2602]),
  ]);
  expect(placeOf([0, 4096])).toEqual([-180, 0]);
  expect(seenText({ from: '2026-07-15', to: '2026-08-16' })).toMatch(
    /^Jul\s15,\s2026 to Aug\s16,\s2026$/,
  );
});
