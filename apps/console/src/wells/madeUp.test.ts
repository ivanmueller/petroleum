import { ST37_STATUS_CLASSES } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import type { WellRow } from './answer';
import { MADE_UP_COUNT, MADE_UP_OIL_MONTH, MADE_UP_WELLS, madeUpSource } from './madeUp';

const ALL = { west: -180, south: -90, east: 180, north: 90 };

describe('the made-up wells (F-451’s rule: nothing that could be real)', () => {
  it('every UWI has section 00 and meridian W0, every licence begins with X, each once', () => {
    expect(MADE_UP_WELLS).toHaveLength(MADE_UP_COUNT);
    for (const w of MADE_UP_WELLS) {
      expect(w.uwi).toMatch(/^100\/00-00-\d{3}-\d{2}W0\/00$/);
      expect(w.licenceNumber).toMatch(/^X\d{6}$/);
    }
    expect(new Set(MADE_UP_WELLS.map((w) => w.uwi)).size).toBe(MADE_UP_COUNT);
    expect(new Set(MADE_UP_WELLS.map((w) => w.licenceNumber)).size).toBe(MADE_UP_COUNT);
  });

  it('every one of the seven statuses is on show', () => {
    expect(new Set(MADE_UP_WELLS.map((w) => w.statusClass))).toEqual(new Set(ST37_STATUS_CLASSES));
  });

  it('a licensed well has no spud date and no depth', () => {
    for (const w of MADE_UP_WELLS.filter((x) => x.statusClass === 'licensed')) {
      expect(w.spudDate).toBeNull();
      expect(w.totalDepthM).toBeNull();
    }
  });

  it('the month has a line for every well: some producing wells unknown, the rest none reported', () => {
    expect(MADE_UP_OIL_MONTH.oil.size).toBe(MADE_UP_COUNT);
    for (const w of MADE_UP_WELLS) {
      const v = MADE_UP_OIL_MONTH.oil.get(w.uwi);
      if (w.statusClass === 'producing') expect(v === null || (v ?? 0) > 0).toBe(true);
      else expect(v).toBe(0);
    }
    expect([...MADE_UP_OIL_MONTH.oil.values()]).toContain(null);
  });

  it('answers the wells in the box, in the route’s shape', async () => {
    const answer = await madeUpSource().wellsInBox(
      { west: -113, south: 49, east: -110, north: 60 },
      new AbortController().signal,
    );
    expect(answer.truncated).toBe(false);
    expect(answer.source.sourceDate).toBe('2026-01-15');
    for (const w of answer.wells) {
      expect(w.surface?.[0]).toBeGreaterThanOrEqual(-113);
      expect(w.surface?.[0]).toBeLessThanOrEqual(-110);
    }
    expect(answer.wells.length).toBeGreaterThan(0);
    expect(answer.wells.length).toBeLessThan(MADE_UP_COUNT);
  });

  it('cuts an answer at the limit and says so', async () => {
    const answer = await madeUpSource(MADE_UP_WELLS, 10).wellsInBox(
      ALL,
      new AbortController().signal,
    );
    expect(answer.wells).toHaveLength(10);
    expect(answer.truncated).toBe(true);
  });

  it('a stopped request is refused, never answered', async () => {
    const c = new AbortController();
    const asked = madeUpSource().wellsInBox(ALL, c.signal);
    c.abort();
    await expect(asked).rejects.toMatchObject({ name: 'AbortError' });
    const late = new AbortController();
    late.abort();
    await expect(madeUpSource([] as WellRow[]).wellsInBox(ALL, late.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
