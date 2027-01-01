import { expect, it } from 'vitest';

import type { GroundLayers } from '../api/ground';
import { ROCK_BANDS } from '../styles/tokens';
import { madeUpLayers } from '../test/around';
import { bandsOf, rockView, valuesOf } from './rockView';

const DUVERNAY = 68;
/** The made-up column, its Duvernay deeper by `slope` metres a column to the east. */
const tilted = (slope: number): GroundLayers => {
  const flat = madeUpLayers([-115, 54]);
  return {
    ...flat,
    zones: flat.zones.map((z) =>
      z.zone === DUVERNAY
        ? {
            ...z,
            tops: z.tops.map((t, i) => (t === null ? null : t - slope * (i % flat.columns))),
            bases: z.bases.map((b, i) => (b === null ? null : b - slope * (i % flat.columns))),
          }
        : z,
    ),
  };
};
const area = (shape: readonly (readonly (readonly [number, number])[])[][]) =>
  shape.flat().reduce((sum, ring) => {
    const twice = ring
      .slice(1)
      .reduce((s, [x, y], i) => s + (ring[i]?.[0] ?? 0) * y - x * (ring[i]?.[1] ?? 0), 0);
    return sum + Math.abs(twice) / 2;
  }, 0);

it('counts depth from the model’s ground, thickness from top to base', () => {
  const layers = tilted(10);
  expect(valuesOf(layers, DUVERNAY, 'depth').slice(0, 3)).toEqual([3000, 3010, 3020]);
  expect(valuesOf(layers, DUVERNAY, 'thickness').slice(0, 2)).toEqual([40, 40]);
  expect(valuesOf(layers, 7, 'depth').every((v) => v === null)).toBe(true);
});

it('cuts the least to the most in six equal bands, and one where they are the same', () => {
  const six = bandsOf(3000, 3120);
  expect(six.map((b) => [b.from, b.to])).toEqual(
    [0, 20, 40, 60, 80, 100].map((n) => [3000 + n, 3020 + n]),
  );
  expect(six.map((b) => b.colour)).toEqual(ROCK_BANDS);
  expect(bandsOf(2418, 2523).at(-1)?.to).toBe(2523);
  expect(bandsOf(40, 40)).toEqual([{ colour: ROCK_BANDS[2], from: 40, to: 40 }]);
});

it('covers all of the land once, whether or not a band ends on the model’s own points', () => {
  for (const slope of [15, 10, 7]) {
    const layers = tilted(slope);
    const view = rockView(layers, DUVERNAY, 'depth');
    expect(view?.bands).toHaveLength(6);
    expect([view?.bands[0]?.from, view?.bands.at(-1)?.to]).toEqual([3000, 3000 + 8 * slope]);
    const covered = (view?.bands ?? []).reduce((sum, b) => sum + area(b.shape), 0);
    expect(covered).toBeCloseTo(8 * layers.lonStep * 8 * layers.latStep, 6);
  }
  // As thick everywhere: one colour over all of it.
  expect(rockView(tilted(10), DUVERNAY, 'thickness')?.bands).toHaveLength(1);
});

it('leaves blank what the model does not have, and says nothing of a zone that is not there', () => {
  const layers = tilted(10);
  const holed = {
    ...layers,
    zones: layers.zones.map((z) => ({ ...z, tops: z.tops.map((t, i) => (i === 40 ? null : t)) })),
  };
  const whole = rockView(layers, DUVERNAY, 'depth')?.bands ?? [];
  const cut = rockView(holed, DUVERNAY, 'depth')?.bands ?? [];
  const sum = (bands: typeof whole) => bands.reduce((s, b) => s + area(b.shape), 0);
  // The four squares about the missing point.
  expect((sum(whole) - sum(cut)) / (layers.lonStep * layers.latStep)).toBeCloseTo(4, 6);
  expect(rockView(layers, 7, 'depth')).toBeNull();
  expect(rockView({ ...layers, zones: [] }, DUVERNAY, 'depth')).toBeNull();
});
