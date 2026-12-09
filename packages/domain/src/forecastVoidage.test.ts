import { describe, expect, it } from 'vitest';

import {
  FORECAST_M1_LABEL,
  FORECAST_M1_VERSION,
  type ForecastBaselineResult,
  type ForecastMonthBand,
} from './forecastBaseline';
import { forecastVoidage, type InjectionPlan, type VoidageInput } from './forecastVoidage';
import {
  waterfloodMonthIndex,
  waterfloodMonthOf,
  type WaterfloodVolume,
  type WaterfloodWellMonth,
} from './waterflood';

// Made-up wells, volumes and properties only (F-534-1): no real well, pool or document.
const known = (m3: number): WaterfloodVolume => ({ thousandths: Math.round(m3 * 1000), why: null });
const zero = known(0);
const idx = (m: string) => waterfloodMonthIndex(m) ?? 0;

/** A frozen M1 by hand: 100 m3 of oil and 50 of water a month, one lead month, 12 forecast months. */
const band = (q50: number) => ({ q10: q50 * 0.9, q50, q90: q50 * 1.1 });
const month = (m: number): ForecastMonthBand => ({
  month: waterfloodMonthOf(m),
  oil: band(100),
  water: band(50),
  waterCut: band(1 / 3),
});
const m1: ForecastBaselineResult = {
  method: 'M1',
  version: FORECAST_M1_VERSION,
  label: FORECAST_M1_LABEL,
  cutoff: '2019-12',
  calendar: { start: '2020-02', months: 12 },
  draws: 1,
  seed: 0,
  paths: 6,
  group: ['P'],
  outside: [],
  estimates: [],
  lead: [month(idx('2020-01'))],
  months: Array.from({ length: 12 }, (_, i) => month(idx('2020-02') + i)),
  cumulative: [{ horizon: 12, oil: band(1200), water: band(600) }],
  water: { basis: 'including_load_water' },
};

const r = (well: string, mo: string, o: Partial<WaterfloodWellMonth>): WaterfloodWellMonth => ({
  well,
  month: mo,
  oil: zero,
  gas: zero,
  water: zero,
  injectedWater: zero,
  hours: null,
  waterBasis: 'including_load_water',
  provisional: false,
  ...o,
});

// History: two producing months, withdrawal 130 rm3 each (100 × 1.1 + 10 × 1 + (3 − 100 × 10 / 1000) × 5);
// 60 m3 injected. Starting deficit 260 − 60 = 200 rm3.
const history = [
  r('P', '2019-11', { oil: known(100), gas: known(3), water: known(10) }),
  r('P', '2019-12', { oil: known(100), gas: known(3), water: known(10) }),
  r('I', '2019-12', { injectedWater: known(60) }),
];
const spans = [
  { well: 'P', role: 'producer', first: '2019-11', last: '2019-12' },
  { well: 'I', role: 'injector', first: '2019-12', last: '2019-12' },
] as const;
const plan = (volumes: (number | null)[]): InjectionPlan => ({
  kind: 'stated',
  label: 'the application’s schedule',
  source: 'made-up application, page 4',
  months: volumes.map((m3, i) => ({ month: waterfloodMonthOf(idx('2020-01') + i), m3 })),
});
const c = (value: number) => ({ value, source: 'made-up application, table 2' });

// The case file's dated facts the seal admitted (D is 2019-12-15), and one dated after D.
const FACTS = [
  { id: 'made-up application, table 2', documentDate: '2019-10-01' },
  { id: 'made-up application, page 4', documentDate: '2019-10-01' },
  { id: 'made-up analogue', documentDate: '2018-05-01' },
  { id: 'made-up later approval, page 2', documentDate: '2020-06-01' },
];

const input = (over: Partial<VoidageInput> = {}): VoidageInput => ({
  decisionDate: '2019-12-15',
  facts: FACTS,
  rows: history,
  spans: [...spans],
  excluded: [],
  baseline: m1,
  pvt: { bo: c(1.1), rs: c(10), bg: c(5), bw: c(1) },
  gas: { kind: 'stated', gasOilRatio: c(20) },
  injection: plan([0, ...Array<number>(12).fill(300)]),
  response: null,
  ...over,
});

describe('forecastVoidage (M2)', () => {
  it('finds the fill-up month by hand: deficit 200, net −165, +135, +135, +135', () => {
    // A future month withdraws 100 × 1.1 + 50 + (100 × 20 / 1000 − 1) × 5 = 165 rm3.
    const v = forecastVoidage(input());
    expect(v.startingDeficit).toBeCloseTo(200, 9);
    expect(v.gasOilRatio).toEqual({ value: 20, from: 'stated' });
    expect(v.fillUp).toEqual({ status: 'month', month: '2020-04' });
    expect(v.injection).toEqual({
      kind: 'stated',
      label: 'the application’s schedule',
      firstMonth: '2020-02',
    });
    // No stated response: M2's oil is M1's.
    expect(v.response).toEqual({ status: 'not_forecastable', reason: 'no_stated_range' });
    expect(v.months).toEqual(m1.months);
    expect(v.cumulative).toEqual(m1.cumulative);
  });

  it('adds a stated response from the fill-up month, and its sum to each horizon', () => {
    const v = forecastVoidage(
      input({ response: { low: 5, mid: 10, high: 20, source: 'made-up analogue' } }),
    );
    expect(v.response).toEqual({
      status: 'stated',
      source: 'made-up analogue',
      fromMonth: '2020-04',
    });
    expect(v.months[1]?.oil).toEqual(band(100));
    expect(v.months[2]?.oil).toEqual({ q10: 95, q50: 110, q90: 130 });
    expect(v.months[2]?.waterCut).toBeNull();
    // 2020-04 to 2021-01: ten months of the twelve.
    expect(v.incremental).toEqual([{ horizon: 12, low: 50, mid: 100, high: 200 }]);
    expect(v.cumulative[0]?.oil).toEqual({ q10: 1130, q50: 1300, q90: 1520 });
  });

  it('makes the timing unavailable when a property, the plan or the gas assumption is missing', () => {
    expect(
      forecastVoidage(input({ pvt: { bo: c(1.1), rs: c(10), bg: null, bw: c(1) } })).fillUp,
    ).toEqual({
      status: 'unavailable',
      reasons: ['pvt_missing'],
    });
    expect(forecastVoidage(input({ injection: null, gas: null })).fillUp).toEqual({
      status: 'unavailable',
      reasons: ['gas_assumption_missing', 'injection_plan_missing'],
    });
  });

  it('never counts an unknown historical volume as zero', () => {
    const rows = history.map((x, i) =>
      i === 0 ? { ...x, oil: { thousandths: null, why: 'blank' } as const } : x,
    );
    const v = forecastVoidage(input({ rows }));
    expect(v.startingDeficit).toBeNull();
    expect(v.historyIncompleteMonths).toBe(1);
    expect(v.fillUp).toEqual({ status: 'unavailable', reasons: ['history_incomplete'] });
  });

  it('says when the deficit rests on provisional history (F-534-BOT-02)', () => {
    expect(forecastVoidage(input()).historyProvisionalMonths).toBe(0);
    const rows = history.map((x) => (x.month === '2019-12' ? { ...x, provisional: true } : x));
    const v = forecastVoidage(input({ rows }));
    expect(v.historyProvisionalMonths).toBe(1);
    expect(v.fillUp).toEqual({ status: 'month', month: '2020-04' });
  });

  it('reads the gas-oil ratio from the last 12 months of history when asked', () => {
    const v = forecastVoidage(input({ gas: { kind: 'recent_history' } }));
    expect(v.gasOilRatio).toEqual({ value: 30, from: 'recent_history' });
  });

  it('says when the voidage was refilled before the forecast, or an injection month is unknown', () => {
    const over = history.map((x) => (x.well === 'I' ? { ...x, injectedWater: known(400) } : x));
    expect(forecastVoidage(input({ rows: over })).fillUp).toEqual({
      status: 'filled_before_forecast',
    });
    expect(
      forecastVoidage(input({ injection: plan([0, null, ...Array<number>(11).fill(300)]) })).fillUp,
    ).toEqual({
      status: 'unknown_injection_month',
      month: '2020-02',
    });
    expect(forecastVoidage(input({ injection: plan(Array<number>(13).fill(10)) })).fillUp).toEqual({
      status: 'not_within_horizon',
    });
  });

  it('refuses an uncited value, a plan that does not cover the months, and a row after the cutoff', () => {
    expect(() =>
      forecastVoidage(
        input({ pvt: { bo: { value: 1.1, source: '' }, rs: c(10), bg: c(5), bw: c(1) } }),
      ),
    ).toThrow(/pvt.bo/);
    expect(() => forecastVoidage(input({ injection: plan([300]) }))).toThrow(/does not cover/);
    expect(() =>
      forecastVoidage(input({ response: { low: 9, mid: 5, high: 20, source: 'x' } })),
    ).toThrow(/response/);
    expect(() =>
      forecastVoidage(input({ rows: [...history, r('P', '2020-01', { oil: known(1) })] })),
    ).toThrow(/a row after the cutoff/);
  });

  it('is not changed by actual later production: its withdrawals come only from the frozen M1', () => {
    // The conditional run's plan holds only months and volumes; the result depends on nothing else.
    const actual: InjectionPlan = {
      ...plan([0, ...Array<number>(12).fill(300)]),
      kind: 'actual',
      source: 'sealed injection outcomes',
    };
    expect(forecastVoidage(input({ injection: actual })).fillUp).toEqual(
      forecastVoidage(input()).fillUp,
    );
  });

  it('refuses a schedule, a property or a response from a document dated after D, or from no fact (F-534-R1-01)', () => {
    const later = {
      ...plan([0, ...Array<number>(12).fill(300)]),
      source: 'made-up later approval, page 2',
    };
    expect(() => forecastVoidage(input({ injection: later }))).toThrow(
      /injection: cites no fact dated on or before D/,
    );
    expect(() =>
      forecastVoidage(
        input({
          pvt: {
            bo: c(1.1),
            rs: c(10),
            bg: { value: 5, source: 'made-up later approval, page 2' },
            bw: c(1),
          },
        }),
      ),
    ).toThrow(/pvt.bg: cites no fact/);
    expect(() =>
      forecastVoidage(
        input({ response: { low: 1, mid: 2, high: 3, source: 'not a fact of the case' } }),
      ),
    ).toThrow(/response: cites no fact/);
    expect(() =>
      forecastVoidage(
        input({
          gas: {
            kind: 'stated',
            gasOilRatio: { value: 20, source: 'made-up later approval, page 2' },
          },
        }),
      ),
    ).toThrow(/gas: cites no fact/);
    // The conditional run's actual injection is a sealed outcome, not a document.
    const actual: InjectionPlan = {
      ...plan([0, ...Array<number>(12).fill(300)]),
      kind: 'actual',
      source: 'sealed injection outcomes',
    };
    expect(() => forecastVoidage(input({ injection: actual }))).not.toThrow();
  });

  it('gives no timing while a producer outside M1’s group still produces at the cutoff (F-534-R1-04)', () => {
    const rows = [
      ...history,
      r('Q', '2019-12', { oil: known(100), gas: known(3), water: known(10) }),
    ];
    const v = forecastVoidage(
      input({
        rows,
        spans: [...spans, { well: 'Q', role: 'producer', first: '2019-12', last: '2019-12' }],
      }),
    );
    expect(v.fillUp).toEqual({ status: 'unavailable', reasons: ['producers_outside_baseline'] });
    // A producer that stopped before the cutoff is history only.
    const stopped = [
      ...history,
      r('Q', '2019-11', { oil: known(100), gas: known(3), water: known(10) }),
    ];
    const w = forecastVoidage(
      input({
        rows: stopped,
        spans: [...spans, { well: 'Q', role: 'producer', first: '2019-11', last: '2019-11' }],
      }),
    );
    expect(w.fillUp.status).not.toBe('unavailable');
  });
});
