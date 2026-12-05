import { decodeParts, PIPELINE_LEVELS, tileBounds } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import {
  atLevel,
  MADE_UP_PIPELINES,
  madeUpPipelinesSource,
  segmentBox,
  squareAnswer,
  type MadeUpSegment,
} from './madeUp';

const ALL = { west: -120, south: 49, east: -110, north: 60 };

describe('the made-up pipelines (F-456-10)', () => {
  it('are the same on every load, with licences that cannot be real', () => {
    expect(MADE_UP_PIPELINES.length).toBeGreaterThan(20);
    for (const s of MADE_UP_PIPELINES) expect(s.licence).toMatch(/^X/);
    const again = squareAnswer(MADE_UP_PIPELINES, ALL, 'all');
    expect(squareAnswer(MADE_UP_PIPELINES, ALL, 'all')).toEqual(again);
  });

  it('lie in Alberta, and one of them is in two parts', () => {
    for (const s of MADE_UP_PIPELINES) {
      const b = segmentBox(s);
      expect(b).not.toBeNull();
      if (!b) continue;
      expect(b.west).toBeGreaterThan(-120);
      expect(b.east).toBeLessThan(-110);
      expect(b.south).toBeGreaterThan(49);
      expect(b.north).toBeLessThan(60);
    }
    expect(MADE_UP_PIPELINES.some((s) => decodeParts(s.path, s.breaks).length === 2)).toBe(true);
  });

  it('answer as the route: each list written once, a segment with no company -1', () => {
    const a = squareAnswer(MADE_UP_PIPELINES, ALL, 'all');
    expect(a.lines).toHaveLength(MADE_UP_PIPELINES.length);
    expect(new Set(a.statuses).size).toBe(a.statuses.length);
    expect(a.lines.some((l) => l[4] === -1)).toBe(true);
    for (const [, , status, substance, company] of a.lines) {
      expect(a.statuses[status]).toBeDefined();
      expect(a.substances[substance]).toBeDefined();
      if (company >= 0) expect(a.companies[company]).toBeDefined();
    }
  });

  it('send a segment at a level by its diameter or its length, as the Worker does (F-456-10-D1-01)', () => {
    const seg = (diameterMm: number | null, lengthKm: number | null) => ({ diameterMm, lengthKm });
    const far = PIPELINE_LEVELS.far;
    expect(atLevel(seg(far.minDiameterMm, 0.1), 'far')).toBe(true);
    expect(atLevel(seg(100, far.minLengthKm), 'far')).toBe(true);
    expect(atLevel(seg(100, 0.1), 'far')).toBe(false);
    expect(atLevel(seg(null, null), 'far')).toBe(false);
    // Every segment where both are 0, an unknown diameter and length included.
    expect(atLevel(seg(null, null), 'near')).toBe(true);
    expect(atLevel(seg(null, null), 'all')).toBe(true);
  });

  it('answer only the segments that meet the square', () => {
    const tile = { z: 9, x: 93, y: 167 };
    const box = tileBounds(tile);
    const a = squareAnswer(MADE_UP_PIPELINES, box, 'near');
    const ids = new Set(a.lines.map((l) => l[0]));
    for (const s of MADE_UP_PIPELINES) {
      const b = segmentBox(s);
      if (!b) continue;
      const meets =
        b.west <= box.east && b.east >= box.west && b.south <= box.north && b.north >= box.south;
      if (!meets) expect(ids.has(s.id)).toBe(false);
    }
  });

  it('are thinned far out, and cut to the limit with truncated', () => {
    const far = squareAnswer(MADE_UP_PIPELINES, ALL, 'far');
    for (const l of far.lines) expect(l[6].length).toBeGreaterThanOrEqual(4);
    const cut = squareAnswer(MADE_UP_PIPELINES, ALL, 'all', undefined, 3);
    expect(cut.lines).toHaveLength(3);
    expect(cut.truncated).toBe(true);
    // The largest first.
    const d = cut.lines.map((l) => l[5] ?? -1);
    expect([...d].sort((a, b) => b - a)).toEqual(d);
  });

  it('drop a segment with no part of two points once thinned', () => {
    const base = MADE_UP_PIPELINES[0];
    if (!base) throw new Error('no made-up segment');
    const tiny: MadeUpSegment = {
      ...base,
      id: 9,
      diameterMm: 500,
      path: [-11_400_000, 5_300_000],
      breaks: [],
    };
    expect(squareAnswer([tiny], ALL, 'far').lines).toEqual([]);
  });

  it('a stopped request is never answered', async () => {
    const c = new AbortController();
    const asked = madeUpPipelinesSource().square({ z: 6, x: 11, y: 20 }, 'far', c.signal);
    c.abort();
    await expect(asked).rejects.toMatchObject({ name: 'AbortError' });
  });
});
