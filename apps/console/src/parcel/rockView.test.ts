import { expect, it } from 'vitest';

import type { GroundLayers } from '../api/ground';
import { ROCK_BANDS } from '../styles/tokens';
import { madeUpLayers } from '../test/around';
import { bandColours, bandsOf, rockView, valuesOf } from './rockView';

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

it('takes the roundest step that needs no more than the six colours', () => {
  expect(bandsOf(3000, 3080)).toEqual({ from: 3000, step: 20, count: 4 });
  expect(bandsOf(2418, 2523)).toEqual({ from: 2400, step: 25, count: 5 });
  expect(bandsOf(40, 40)).toEqual({ from: 40, step: 1, count: 1 });
  expect(bandColours(6)).toEqual(ROCK_BANDS);
  expect(bandColours(2)).toEqual([ROCK_BANDS[0], ROCK_BANDS[5]]);
});

it('covers all of the land once, with one whole line where a band ends', () => {
  const layers = tilted(10);
  const view = rockView(layers, DUVERNAY, 'depth');
  expect(view?.bands.map((b) => [b.from, b.to])).toEqual([
    [3000, 3020],
    [3020, 3040],
    [3040, 3060],
    [3060, 3080],
  ]);
  const [w, h] = [8 * layers.lonStep, 8 * layers.latStep];
  const covered = (view?.bands ?? []).reduce((sum, b) => sum + area(b.shape), 0);
  expect(covered).toBeCloseTo(w * h, 6);
  // A line on the model's own points, and one between them, are each whole.
  for (const slope of [10, 7]) {
    const lines = rockView(tilted(slope), DUVERNAY, 'depth')?.lines ?? [];
    expect(new Set(lines.map((l) => l.metres)).size).toBe(lines.length);
    for (const { path } of lines) {
      const ys = path.map(([, y]) => y);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(h, 6);
    }
  }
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
