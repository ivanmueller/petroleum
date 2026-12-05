import { describe, expect, it } from 'vitest';

import { MADE_UP_OIL_MONTH, MADE_UP_WELLS } from './madeUp';
import {
  addMonths,
  madeUpProductionOf,
  madeUpProductionSource,
  oilWindow,
  productionShape,
  SHOWCASE,
  type ProductionAnswer,
  type ProductionMonth,
} from './production';

const row = (month: string, oil: number | null, gas: number | null = 1): ProductionMonth => ({
  month,
  oil,
  gas,
  water: null,
  condensate: null,
  hours: null,
});

const answer = (
  months: ProductionMonth[],
  extra: Partial<ProductionAnswer> = {},
  first: string | null = months[0]?.month ?? null,
  last: string | null = months[months.length - 1]?.month ?? null,
): ProductionAnswer => ({
  source: {
    name: 'Made-up production',
    loadedAt: '2026-11-30T16:00:00Z',
    firstMonth: first,
    lastMonth: last,
    revision: null,
  },
  units: { oil: 'm3', gas: 'e3m3', water: 'm3', condensate: 'm3' },
  months,
  notRead: [],
  ...extra,
});

const twelve = (oil: (i: number) => number | null) =>
  Array.from({ length: 12 }, (_, i) => row(addMonths('2025-11', i), oil(i)));

describe('months', () => {
  it('adds months across a year', () => {
    expect(addMonths('2025-11', 2)).toBe('2026-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-10', -11)).toBe('2025-11');
  });
});

describe('the window of an answer: the contract’s rules', () => {
  it('is the twelve months to the answer’s last month', () => {
    const w = oilWindow(answer(twelve((i) => i + 1)));
    expect(w.map((m) => m.month)).toEqual(
      Array.from({ length: 12 }, (_, i) => addMonths('2025-11', i)),
    );
    expect(w.every((m) => m.value.kind === 'known')).toBe(true);
  });

  it('a month not read is not read, even with a row; a null oil is not known, never 0', () => {
    const months = twelve((i) => (i === 7 ? null : 10));
    const w = oilWindow(answer(months, { notRead: ['2026-03'] }));
    expect(w.find((m) => m.month === '2026-03')?.value).toEqual({ kind: 'not-read' });
    expect(w.find((m) => m.month === '2026-06')?.value).toEqual({ kind: 'unknown' });
  });

  it('a month with no row between the first and last is not reported; outside them, not known', () => {
    const months = twelve(() => 5).filter((m) => m.month !== '2026-05' && m.month >= '2026-02');
    const w = oilWindow(answer(months, {}, '2026-02', '2026-10'));
    expect(w.find((m) => m.month === '2026-05')?.value).toEqual({ kind: 'not-reported' });
    expect(w.find((m) => m.month === '2025-12')?.value).toEqual({ kind: 'outside' });
  });

  it('marks preliminary only the months the answer names', () => {
    const w = oilWindow(
      answer(
        twelve(() => 1),
        { preliminary: ['2026-10'] },
      ),
    );
    expect(w.filter((m) => m.preliminary).map((m) => m.month)).toEqual(['2026-10']);
    const none = oilWindow(answer(twelve(() => 1)));
    expect(none.some((m) => m.preliminary)).toBe(false);
  });
});

describe('what the Production tab says (F-456-8-D1-02)', () => {
  it('"No production reported" for an answer with no month and none unread', () => {
    expect(productionShape(answer([], {}, null, null))).toBe('empty');
  });

  it('"No production reported" when every month is a known 0 of every product', () => {
    const none = twelve(() => 0).map((m) => ({ ...m, gas: 0, water: 0, condensate: 0 }));
    expect(productionShape(answer(none))).toBe('zeros');
  });

  it('zero oil with another product unknown is "no oil" too, never "no production"', () => {
    const unknownGas = twelve(() => 0).map((m) => ({ ...m, gas: null, water: 0, condensate: 0 }));
    expect(productionShape(answer(unknownGas))).toBe('oil-zeros');
  });

  it('zero oil with gas above 0 is "no oil", not "no production" (F-456-8-R1-05)', () => {
    expect(productionShape(answer(twelve(() => 0)))).toBe('oil-zeros');
  });

  it('never over a month not read, even when every row is 0', () => {
    const months = twelve(() => 0).filter((m) => m.month !== '2026-03');
    expect(productionShape(answer(months, { notRead: ['2026-03'] }))).toBe('chart');
  });

  it('never over months whose only line was not read', () => {
    expect(productionShape(answer([], { notRead: ['2026-03'] }, null, null))).toBe('chart');
  });

  it('never over a month whose oil is unknown though its gas is known', () => {
    expect(productionShape(answer(twelve((i) => (i === 3 ? null : 0))))).toBe('chart');
  });
});

describe('the made-up production (the contract, section 5)', () => {
  it('agrees with the table’s month of oil for every well (F-456-8-D1-01)', () => {
    for (const w of MADE_UP_WELLS) {
      const a = madeUpProductionOf(w.uwi);
      const last = a.months.find((m) => m.month === MADE_UP_OIL_MONTH.month);
      const table = MADE_UP_OIL_MONTH.oil.get(w.uwi) ?? null;
      expect(last?.oil ?? null).toBe(table);
      expect(last).toBeDefined();
    }
  });

  it('every well not producing reports 0 in each of its twelve months', () => {
    for (const w of MADE_UP_WELLS.filter((x) => x.statusClass !== 'producing'))
      expect(productionShape(madeUpProductionOf(w.uwi))).toBe('zeros');
  });

  it('marks the last two months preliminary, and uses units that are named', () => {
    const w = MADE_UP_WELLS.find((x) => x.statusClass === 'producing');
    const a = madeUpProductionOf(w?.uwi ?? '');
    expect(a.preliminary).toEqual(['2026-09', '2026-10']);
    expect(a.units.oil).toBe('m3');
  });

  it('shows each rule on some well: a month not read, a month not reported, an oil unknown', () => {
    const producing = MADE_UP_WELLS.filter((x) => x.statusClass === 'producing');
    const kinds = (place: number) =>
      oilWindow(madeUpProductionOf(producing[place - 1]?.uwi ?? '')).map((m) => m.value.kind);
    expect(kinds(SHOWCASE.notRead)).toContain('not-read');
    expect(kinds(SHOWCASE.notReported)).toContain('not-reported');
    expect(kinds(SHOWCASE.oilUnknown)).toContain('unknown');
  });

  it('identifiers only of the made-up wells; an unknown UWI holds no month', () => {
    const a = madeUpProductionOf('not a well');
    expect(a.months).toEqual([]);
    expect(productionShape(a)).toBe('empty');
  });

  it('a stopped request never answers', async () => {
    const c = new AbortController();
    const asked = madeUpProductionSource().wellProduction(MADE_UP_WELLS[0]?.uwi ?? '', c.signal);
    c.abort();
    await expect(asked).rejects.toMatchObject({ name: 'AbortError' });
  });
});
