import { describe, expect, it } from 'vitest';

import { MADE_UP_HOME as R, scatter } from './madeUp';
import { bestOf, byArea, dollars, fullDay, inBoe, ranked, shortDay, weekday } from './model';

describe('what the home page works out', () => {
  it('puts gas in boe by energy, 6 mcf to 1, and leaves oil as it is', () => {
    expect(inBoe({ value: 5_140, unit: 'mcf/d' })).toEqual({ value: 857, kind: 'gas' });
    expect(inBoe({ value: 412, unit: 'bbl/d' })).toEqual({ value: 412, kind: 'oil' });
  });

  it('orders by points, a tie by the parcel’s name, without touching the source', () => {
    const before = R.parcels.map((p) => p.id);
    const tied = R.parcels.slice(0, 3).map((p) => ({ ...p, points: 50 }));
    expect(ranked(tied, null).map((p) => p.id)).toEqual(['DEMO-014', 'DEMO-022', 'DEMO-031']);
    expect(ranked(R.parcels, 'demo-creek')[0]?.id).toBe('DEMO-022');
    expect(R.parcels.map((p) => p.id)).toEqual(before);
  });

  it('gives no best parcel where an area has none in a sale', () => {
    expect(bestOf(R.parcels, 'sale-2027-01-27', 'placeholder-hills')).toBeNull();
    expect(bestOf(R.parcels, 'sale-2027-01-13', null)?.id).toBe('DEMO-014');
  });

  it('groups the changes by area, the newest first, and leaves an empty area out', () => {
    const groups = byArea(R.changes, R.areas, null);
    expect(groups.map((g) => g.area.name)).toEqual([
      'Sample Lake',
      'Demo Creek',
      'Placeholder Hills',
    ]);
    expect(groups[0]?.changes.map((c) => c.id)).toEqual(['c2', 'c1', 'c3']);
    expect(byArea([], R.areas, null)).toEqual([]);
  });

  it('writes a calendar day as that day, in any time zone', () => {
    expect(shortDay('2027-01-13')).toBe('Jan\u00a013');
    expect(fullDay('2027-02-10')).toBe('Feb\u00a010, 2027');
    expect(weekday('2026-12-28')).toBe('Monday, Dec\u00a028');
    expect(dollars(491_520)).toBe('C$491,520');
  });
});

describe('the made-up records', () => {
  it('every parcel belongs to an area and a sale that are there', () => {
    for (const p of R.parcels) {
      expect(R.areas.some((a) => a.key === p.area)).toBe(true);
      expect(R.sales.some((s) => s.id === p.sale)).toBe(true);
    }
  });

  it('each sale draws as many parcels as it says it has', () => {
    for (const s of R.sales)
      expect(s.others.length + R.parcels.filter((p) => p.sale === s.id).length).toBe(s.total);
    expect(scatter(5, 20)).toEqual(scatter(5, 20));
  });
});
