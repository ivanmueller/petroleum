import { describe, expect, it } from 'vitest';

import * as waterflood from './waterflood';
import {
  SURFACE_RATIO_LABEL,
  WaterfloodInputError,
  waterfloodMonthIndex,
  waterfloodMonthOf,
  waterfloodSeries,
  type WaterfloodInput,
  type WaterfloodVolume,
  type WaterfloodWellMonth,
} from './waterflood';

// Made-up wells and volumes only (F-523-1): no real well, pool or operator.
const k = (m3: number): WaterfloodVolume => ({ thousandths: Math.round(m3 * 1000), why: null });
const blank: WaterfloodVolume = { thousandths: null, why: 'blank' };
const unknownStatus: WaterfloodVolume = { thousandths: null, why: 'status_unknown' };

const prod = (
  well: string,
  month: string,
  oil: number | WaterfloodVolume,
  water: number | WaterfloodVolume,
  gas: number | WaterfloodVolume = 1,
  extra: Partial<WaterfloodWellMonth> = {},
): WaterfloodWellMonth => ({
  well,
  month,
  oil: typeof oil === 'number' ? k(oil) : oil,
  gas: typeof gas === 'number' ? k(gas) : gas,
  water: typeof water === 'number' ? k(water) : water,
  injectedWater: blank,
  hours: null,
  waterBasis: 'including_load_water',
  provisional: false,
  ...extra,
});

const inj = (well: string, month: string, m3: number | WaterfloodVolume): WaterfloodWellMonth => ({
  well,
  month,
  oil: blank,
  gas: blank,
  water: blank,
  injectedWater: typeof m3 === 'number' ? k(m3) : m3,
  hours: 720,
  waterBasis: 'including_load_water',
  provisional: false,
});

const base = (over: Partial<WaterfloodInput> = {}): WaterfloodInput => ({
  rows: [
    prod('P1', '2020-01', 100, 50, 2),
    prod('P2', '2020-01', 60, 40, 1),
    prod('P1', '2020-02', 90, 60, 2),
    prod('P2', '2020-02', 50, 50, 1),
    inj('I1', '2020-02', 300),
  ],
  spans: [
    { well: 'P1', role: 'producer', first: '2020-01', last: '2020-02' },
    { well: 'P2', role: 'producer', first: '2020-01', last: '2020-02' },
    { well: 'I1', role: 'producer', first: '2020-01', last: '2020-01' },
    { well: 'I1', role: 'injector', first: '2020-02', last: '2020-02' },
  ],
  firstInjection: '2020-02',
  excluded: [],
  interventions: [],
  ...over,
});

/** The item at an index, or a failed test. */
const at = <T>(list: readonly T[], i: number): T => {
  const item = list[i];
  if (item === undefined) throw new Error(`nothing at ${String(i)}`);
  return item;
};

const refusal = (input: WaterfloodInput) => {
  try {
    waterfloodSeries(input);
  } catch (e) {
    expect(e).toBeInstanceOf(WaterfloodInputError);
    return (e as Error).message;
  }
  throw new Error('not refused');
};

describe('waterfloodSeries', () => {
  it('sums the group exactly, month by month and cumulatively', () => {
    const s = waterfloodSeries(base());
    expect(s.group.map((g) => g.month)).toEqual(['2020-01', '2020-02']);
    const jan = at(s.group, 0);
    const feb = at(s.group, 1);
    // I1 has no row in 2020-01, a month it was expected to report as a producer.
    expect(jan.totals.oil).toEqual({
      thousandths: 160_000,
      expectedWells: 3,
      unknownWells: 1,
      complete: false,
    });
    expect(feb.totals.oil).toEqual({
      thousandths: 140_000,
      expectedWells: 2,
      unknownWells: 0,
      complete: true,
    });
    expect(feb.totals.injectedWater).toEqual({
      thousandths: 300_000,
      expectedWells: 1,
      unknownWells: 0,
      complete: true,
    });
    expect(feb.cumulative.oil).toEqual({
      thousandths: 300_000,
      incompleteMonths: 1,
      complete: false,
    });
    expect(feb.cumulative.injectedWater).toEqual({
      thousandths: 300_000,
      incompleteMonths: 0,
      complete: true,
    });
    expect(feb.fromFirstInjection).toBe(true);
    expect(jan.fromFirstInjection).toBe(false);
  });

  it('gives water cut, WOR, GOR and the surface ratio from complete totals only', () => {
    const group = waterfloodSeries(base()).group;
    const jan = at(group, 0);
    const feb = at(group, 1);
    expect(jan.waterCut).toBeNull();
    expect(jan.waterOilRatio).toBeNull();
    expect(jan.gasOilRatio).toBeNull();
    expect(feb.waterCut).toBeCloseTo(110 / 250, 12);
    expect(feb.waterOilRatio).toBeCloseTo(110 / 140, 12);
    // Gas 3 e3m3 = 3000 m3 over 140 m3 of oil.
    expect(feb.gasOilRatio).toBeCloseTo(3000 / 140, 12);
    expect(feb.surfaceInjectionWithdrawalRatio).toBeCloseTo(300 / 250, 12);
    // January's oil is incomplete, so the cumulative ratio stays unknown after it.
    expect(feb.cumulativeSurfaceInjectionWithdrawalRatio).toBeNull();
  });

  it('gives the cumulative surface ratio once every term is complete so far', () => {
    const input = base({
      rows: [...base().rows, prod('I1', '2020-01', 10, 5, 0)],
    });
    const feb = at(waterfloodSeries(input).group, 1);
    expect(feb.cumulative.oil.complete).toBe(true);
    expect(feb.cumulativeSurfaceInjectionWithdrawalRatio).toBeCloseTo(300 / (310 + 205), 12);
  });

  it('never reads an unknown volume as zero, for a well or the group', () => {
    const input = base({
      rows: [
        prod('P1', '2020-01', unknownStatus, unknownStatus, unknownStatus),
        prod('P2', '2020-01', 60, 40, 1),
        prod('I1', '2020-01', 1, 1, 0),
        prod('P1', '2020-02', 90, 60, 2),
        prod('P2', '2020-02', 50, 50, 1),
        inj('I1', '2020-02', 300),
      ],
    });
    const s = waterfloodSeries(input);
    const p1jan = s.wells.find((w) => w.well === 'P1' && w.month === '2020-01');
    expect(p1jan?.volumes.oil).toEqual(unknownStatus);
    expect(p1jan?.waterCut).toBeNull();
    expect(p1jan?.gasOilRatio).toBeNull();
    expect(p1jan?.cumulative.oil).toEqual({ thousandths: 0, incompleteMonths: 1, complete: false });
    const p1feb = s.wells.find((w) => w.well === 'P1' && w.month === '2020-02');
    expect(p1feb?.cumulative.oil).toEqual({
      thousandths: 90_000,
      incompleteMonths: 1,
      complete: false,
    });
    expect(at(s.group, 0).totals.oil.complete).toBe(false);
    expect(at(s.group, 0).waterCut).toBeNull();
  });

  it('counts a missing first or last expected month as not reported (F-523-1-D1-03)', () => {
    const input = base({
      rows: [prod('P1', '2020-02', 90, 60), prod('P2', '2020-01', 60, 40), inj('I1', '2020-02', 1)],
      spans: [
        { well: 'P1', role: 'producer', first: '2020-01', last: '2020-02' },
        { well: 'P2', role: 'producer', first: '2020-01', last: '2020-02' },
        { well: 'I1', role: 'injector', first: '2020-02', last: '2020-02' },
      ],
    });
    const s = waterfloodSeries(input);
    expect(at(s.group, 0).totals.oil).toMatchObject({
      expectedWells: 2,
      unknownWells: 1,
      complete: false,
    });
    expect(at(s.group, 1).totals.oil).toMatchObject({
      expectedWells: 2,
      unknownWells: 1,
      complete: false,
    });
    const p2feb = s.wells.find((w) => w.well === 'P2' && w.month === '2020-02');
    expect(p2feb?.volumes.oil).toEqual({ thousandths: null, why: 'not_reported' });
    expect(at(s.group, 1).surfaceInjectionWithdrawalRatio).toBeNull();
  });

  it('leaves the surface ratio unknown when an expected injector is not known', () => {
    const input = base({
      rows: [
        ...base().rows.filter((r) => r.well !== 'I1'),
        prod('I1', '2020-01', 1, 1, 0),
        inj('I1', '2020-02', blank),
      ],
    });
    const feb = at(waterfloodSeries(input).group, 1);
    expect(feb.totals.injectedWater).toMatchObject({ unknownWells: 1, complete: false });
    expect(feb.surfaceInjectionWithdrawalRatio).toBeNull();
  });

  it('gives no ratio for a zero divisor', () => {
    const input = base({
      rows: [
        prod('P1', '2020-01', 0, 0, 0),
        prod('P2', '2020-01', 0, 5, 1),
        prod('I1', '2020-01', 0, 0, 0),
        prod('P1', '2020-02', 0, 0, 0),
        prod('P2', '2020-02', 0, 0, 0),
        inj('I1', '2020-02', 0),
      ],
    });
    const group = waterfloodSeries(input).group;
    const jan = at(group, 0);
    const feb = at(group, 1);
    expect(jan.waterCut).toBe(1);
    expect(jan.waterOilRatio).toBeNull();
    expect(jan.gasOilRatio).toBeNull();
    expect(feb.waterCut).toBeNull();
    expect(feb.surfaceInjectionWithdrawalRatio).toBeNull();
  });

  it('keeps thousandths exact where floating point would drift', () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      prod(`P${String(i)}`, '2020-01', 0.1, 0.2, 0),
    );
    const spans = rows.map((r) => ({
      well: r.well,
      role: 'producer' as const,
      first: '2020-01',
      last: '2020-01',
    }));
    const g = at(waterfloodSeries(base({ rows, spans })).group, 0);
    expect(g.totals.oil.thousandths).toBe(1000);
    expect(g.totals.water.thousandths).toBe(2000);
  });

  it('refuses a sum past the exact integer range (F-523-1-D1-06)', () => {
    const big: WaterfloodVolume = { thousandths: Number.MAX_SAFE_INTEGER - 1, why: null };
    const rows = [prod('P1', '2020-01', big, 0, 0), prod('P2', '2020-01', big, 0, 0)];
    const spans = rows.map((r) => ({
      well: r.well,
      role: 'producer' as const,
      first: '2020-01',
      last: '2020-01',
    }));
    expect(refusal(base({ rows, spans }))).toBe('sums: a sum passes the exact integer range');
  });

  it('flags provisional and excluded months and keeps them in the totals', () => {
    const input = base({
      rows: base().rows.map((r) => (r.month === '2020-02' ? { ...r, provisional: true } : r)),
      excluded: [{ first: '2020-01', last: '2020-01', reason: 'an outage' }],
    });
    const group = waterfloodSeries(input).group;
    const jan = at(group, 0);
    const feb = at(group, 1);
    expect(jan.excluded).toBe('an outage');
    expect(jan.totals.oil.thousandths).toBe(160_000);
    expect(feb.excluded).toBeNull();
    expect(feb.provisional).toBe(true);
    expect(jan.provisional).toBe(false);
  });

  it('gives the same result whatever the order of rows and spans', () => {
    const a = waterfloodSeries(base());
    const b = waterfloodSeries(
      base({ rows: [...base().rows].reverse(), spans: [...base().spans].reverse() }),
    );
    expect(b).toEqual(a);
  });

  it('refuses an input that breaks the contract, by list, index and fixed words', () => {
    const cases: [WaterfloodInput, string][] = [
      [base({ firstInjection: '2020-13' }), 'firstInjection: not a month'],
      [base({ spans: [] }), 'spans: no well expected'],
      [
        base({
          spans: [{ well: 'P1', role: 'driller' as never, first: '2020-01', last: '2020-01' }],
        }),
        'spans[0]: not a role',
      ],
      [
        base({
          spans: [
            ...base().spans,
            { well: 'P1', role: 'producer', first: '2020-02', last: '2020-03' },
          ],
        }),
        'spans[4]: overlaps another span of its well',
      ],
      [
        base({ spans: [{ well: 'P1', role: 'producer', first: '2020-03', last: '2020-01' }] }),
        'spans[0]: first after last',
      ],
      [
        base({ rows: [...base().rows, prod('P1', '2020-01', 1, 1)] }),
        'rows[5]: a second row for its well and month',
      ],
      [base({ rows: [prod('P1', '2020-1', 1, 1)] }), 'rows[0]: not a month'],
      [base({ rows: [prod('', '2020-01', 1, 1)] }), 'rows[0]: no well'],
      [base({ rows: [prod('P9', '2020-01', 1, 1)] }), 'rows[0]: outside its well’s spans'],
      [base({ rows: [prod('P1', '2020-03', 1, 1)] }), 'rows[0]: outside its well’s spans'],
      [
        base({ rows: [prod('P1', '2020-01', { thousandths: -1, why: null }, 1)] }),
        'rows[0]: oil not a volume',
      ],
      [
        base({ rows: [prod('P1', '2020-01', { thousandths: 1.5, why: null }, 1)] }),
        'rows[0]: oil not a volume',
      ],
      [
        base({ rows: [prod('P1', '2020-01', { thousandths: 0, why: 'blank' } as never, 1)] }),
        'rows[0]: oil not a volume',
      ],
      [
        base({ rows: [prod('P1', '2020-01', { thousandths: null, why: 'zero' } as never, 1)] }),
        'rows[0]: oil not a volume',
      ],
      [
        base({ rows: [prod('P1', '2020-01', 1, 1, 1, { hours: -1 })] }),
        'rows[0]: hours not a number of hours',
      ],
      [
        base({
          rows: [
            prod('P1', '2020-01', 1, 1),
            prod('P2', '2020-01', 1, 1, 1, { waterBasis: 'excluding_load_water' }),
          ],
        }),
        'rows[1]: water basis differs from another row',
      ],
      [
        base({ rows: [{ ...prod('P1', '2020-01', 1, 1), injectedWater: k(5) }] }),
        'rows[0]: injectedWater above zero outside a span that expects it',
      ],
      [
        base({ rows: [{ ...inj('I1', '2020-02', 5), oil: k(1) }] }),
        'rows[0]: oil above zero outside a span that expects it',
      ],
      [
        base({
          rows: [prod('P1', '2020-01', 1, 1)],
          firstInjection: '2020-02',
          spans: [
            { well: 'P1', role: 'producer', first: '2019-12', last: '2019-12' },
            { well: 'P1', role: 'injector', first: '2020-01', last: '2020-02' },
          ],
        }),
        'rows[0]: oil above zero outside a span that expects it',
      ],
      [
        base({
          rows: [inj('I1', '2020-01', 5)],
          spans: [{ well: 'I1', role: 'injector', first: '2020-01', last: '2020-02' }],
        }),
        'rows[0]: injectedWater above zero before the first injection',
      ],
      [
        base({ excluded: [{ first: '2020-01', last: '2020-01', reason: ' ' }] }),
        'excluded[0]: no reason',
      ],
      [
        base({
          excluded: [
            { first: '2020-01', last: '2020-02', reason: 'a' },
            { first: '2020-02', last: '2020-03', reason: 'b' },
          ],
        }),
        'excluded[1]: overlaps another exclusion',
      ],
      [
        base({ interventions: [{ well: 'P9', month: '2020-01', kind: 'new_well' }] }),
        'interventions[0]: not a well of the group',
      ],
      [
        base({ interventions: [{ well: 'P1', month: '2020-01', kind: 'drilled' as never }] }),
        'interventions[0]: not a kind',
      ],
    ];
    for (const [input, message] of cases) expect(refusal(input)).toBe(message);
  });

  it('allows a known zero for a product its span does not expect, and leaves it out', () => {
    const input = base({
      rows: [
        ...base().rows.filter((r) => r.well !== 'I1'),
        { ...inj('I1', '2020-02', 300), oil: k(0) },
      ],
    });
    const feb = at(waterfloodSeries(input).group, 1);
    expect(feb.totals.oil.expectedWells).toBe(2);
    const i1 = waterfloodSeries(input).wells.find((w) => w.well === 'I1' && w.month === '2020-02');
    expect(i1?.volumes.oil).toBeNull();
    expect(i1?.role).toBe('injector');
  });

  it('runs in linear time over many well-months', () => {
    const rows: WaterfloodWellMonth[] = [];
    const spans: WaterfloodInput['spans'][number][] = [];
    for (let w = 0; w < 100; w++) {
      spans.push({ well: `P${String(w)}`, role: 'producer', first: '2010-01', last: '2018-04' });
      for (let m = 0; m < 100; m++)
        rows.push(prod(`P${String(w)}`, waterfloodMonthOf(2010 * 12 + m), 1, 1));
    }
    const started = Date.now();
    const s = waterfloodSeries(base({ rows, spans, firstInjection: '2015-01' }));
    expect(s.wells).toHaveLength(10_000);
    expect(s.group.at(-1)?.cumulative.oil).toEqual({
      thousandths: 10_000_000,
      incompleteMonths: 0,
      complete: true,
    });
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('waterfloodMonthIndex', () => {
  it('reads YYYY-MM within 1900 to 2100 and nothing else', () => {
    expect(waterfloodMonthIndex('2020-01')).toBe(2020 * 12);
    expect(waterfloodMonthOf(2020 * 12 + 11)).toBe('2020-12');
    for (const bad of ['2020-00', '2020-13', '1899-12', '2101-01', '2020-1', ' 2020-01', 202001]) {
      expect(waterfloodMonthIndex(bad)).toBeNull();
    }
  });
});

describe('the surface ratio is never called a voidage replacement ratio', () => {
  it('in its label, its names or the module', () => {
    expect(SURFACE_RATIO_LABEL).toMatch(/surface/i);
    expect(SURFACE_RATIO_LABEL).toMatch(/gas left out/);
    const names = Object.keys(waterflood).join(' ');
    expect(names).not.toMatch(/vrr|voidage/i);
  });
});
