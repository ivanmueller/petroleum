// What the Formations layer lets through to the map (F-475-5a): made-up rings only.

import { describe, expect, it } from 'vitest';

import type { FormationAnswer, Ring } from './answer';
import {
  checkAnswer,
  isRing,
  MAX_OUTLINE_VERTICES,
  MAX_ZONE_VERTICES,
  MAX_ZONES,
  toOutlineFeatures,
  toZoneFeatures,
} from './shapes';

const square = (x: number, y: number, s = 1): Ring => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
  [x, y],
];
/** A closed ring of exactly n points (n >= 4). */
const ringOf = (n: number): Ring => {
  const r: Ring = [];
  for (let i = 0; i < n - 1; i += 1)
    r.push([-115 + (i % 50) * 0.01, 52 + Math.floor(i / 50) * 0.01]);
  r.push([-115, 52]);
  return r;
};
const ok = (over: Record<string, unknown> = {}) => ({
  outline: [[square(-115, 52)]],
  zones: null,
  zonesDate: null,
  ...over,
});

describe('the rings the layer accepts (F-475-5a)', () => {
  it('wants a closed ring of four points in range', () => {
    expect(isRing(square(-115, 52))).toBe(true);
    expect(isRing(square(-115, 52).slice(0, 3))).toBe(false);
    expect(
      isRing([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]),
    ).toBe(false); // not closed: no edge is invented
    expect(
      isRing([
        [0, 0],
        [1, 0],
        [1, 1],
        [200, 1],
        [0, 0],
      ]),
    ).toBe(false);
    expect(
      isRing([
        [0, 0],
        [1, 0],
        [1, Number.NaN],
        [0, 0],
      ]),
    ).toBe(false);
    expect(isRing('ring')).toBe(false);
  });

  it('keeps a valid answer, and an answer with no zones or empty zones as they are', () => {
    expect(checkAnswer(ok())).toEqual(ok());
    expect(checkAnswer(ok({ zones: [] }))?.zones).toEqual([]);
    const zones = [{ wells: 3, ring: square(-115, 52, 0.2) }];
    expect(checkAnswer(ok({ zones, zonesDate: '2026-12-03' }))?.zones).toEqual(zones);
  });

  it('refuses what is not valid, whole', () => {
    expect(checkAnswer(null)).toBeNull();
    expect(checkAnswer('x')).toBeNull();
    expect(checkAnswer(ok({ outline: [] }))).toBeNull();
    expect(checkAnswer(ok({ outline: [[]] }))).toBeNull();
    expect(checkAnswer(ok({ outline: [[square(-115, 52).slice(0, 3)]] }))).toBeNull();
    expect(checkAnswer(ok({ zones: 'none' }))).toBeNull();
    expect(checkAnswer(ok({ zones: [{ wells: -1, ring: square(0, 0) }] }))).toBeNull();
    expect(checkAnswer(ok({ zones: [{ wells: 1.5, ring: square(0, 0) }] }))).toBeNull();
    expect(checkAnswer(ok({ zones: [{ wells: 1, ring: [[0, 0]] }] }))).toBeNull();
    expect(checkAnswer(ok({ zonesDate: 5 }))).toBeNull();
    expect(checkAnswer({ outline: [[square(0, 0)]] })).toBeNull(); // zones and date absent
  });

  it('counts the budget over the whole answer, holes included, and refuses rather than cuts', () => {
    // 19,995 points in the outer ring + a five-point hole = 20,000: kept whole.
    const exactly = ok({
      outline: [[ringOf(MAX_OUTLINE_VERTICES - 5), square(-114.9, 52.1, 0.01)]],
    });
    expect(checkAnswer(exactly)).not.toBeNull();
    // One more point and the whole answer is refused: the hole is never dropped with the outer ring kept.
    const over = ok({ outline: [[ringOf(MAX_OUTLINE_VERTICES - 4), square(-114.9, 52.1, 0.01)]] });
    expect(checkAnswer(over)).toBeNull();
    expect(
      checkAnswer(
        ok({
          zones: Array.from({ length: MAX_ZONES + 1 }, () => ({ wells: 1, ring: square(0, 0) })),
        }),
      ),
    ).toBeNull();
    expect(
      checkAnswer(ok({ zones: [{ wells: 1, ring: ringOf(MAX_ZONE_VERTICES + 1) }] })),
    ).toBeNull();
  });
});

describe('the features drawn (F-475-5a)', () => {
  const held = new Map<string, FormationAnswer>([
    [
      'duvernay',
      {
        outline: [[square(-115, 52), square(-114.8, 52.2, 0.1)]],
        zones: [{ wells: 2, ring: square(-114.9, 52.1, 0.3) }],
        zonesDate: null,
      },
    ],
    ['cardium', { outline: [[square(-113, 51)]], zones: null, zonesDate: null }],
  ]);

  it('gives each outline its key, holes kept', () => {
    const c = toOutlineFeatures(held);
    expect(c.features.map((f) => f.properties.key)).toEqual(['duvernay', 'cardium']);
    expect(c.features[0]?.geometry.coordinates[0]).toHaveLength(2);
  });

  it('gives a zone only where the source has zones, and none for an answer without them', () => {
    const z = toZoneFeatures(held);
    expect(z.features).toHaveLength(1);
    expect(z.features[0]?.properties.key).toBe('duvernay');
    expect(toZoneFeatures(new Map()).features).toEqual([]);
  });
});
