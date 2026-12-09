import { describe, expect, it } from 'vitest';

import {
  FORECAST_M1_VERSION,
  ForecastBaselineError,
  forecastBand,
  forecastBaseline,
  forecastQuantile,
  forecastRandom,
  type ForecastBaselineInput,
} from './forecastBaseline';
import { splitAtDecision, type DatedWellMonth } from './forecastSplit';
import {
  waterfloodMonthIndex,
  waterfloodMonthOf,
  type WaterfloodSpan,
  type WaterfloodVolume,
  type WaterfloodWellMonth,
} from './waterflood';
import { waterfloodModelVolume } from './waterfloodDecline';

// Made-up wells and decline curves only (F-534-1): no real well, pool or operator.
const idx = (m: string) => {
  const i = waterfloodMonthIndex(m);
  if (i === null) throw new Error(m);
  return i;
};
const dayOf = (m: number) => Date.UTC(Math.floor(m / 12), m % 12, 1) / 86_400_000;
const known = (m3: number): WaterfloodVolume => ({ thousandths: Math.round(m3 * 1000), why: null });
/** The item at i of a fixture list, which the test built and knows is there. */
const at = <T>(xs: readonly T[], i: number): T => {
  const v = xs[i];
  if (v === undefined) throw new Error('fixture');
  return v;
};
const FIRST = idx('2017-01');
const CUTOFF = idx('2019-12');

/** An exponential curve's volume in month m, m3: its exact integral. */
const curve = (qi: number, perYear: number, m: number) =>
  qi *
  waterfloodModelVolume(
    perYear / 365.25,
    null,
    dayOf(m) - dayOf(FIRST),
    dayOf(m + 1) - dayOf(FIRST),
  );

const wellRows = (
  well: string,
  qi: number,
  perYear: number,
  wiggle = 0,
  wor: (m: number) => number = () => 0.25,
): WaterfloodWellMonth[] => {
  const out: WaterfloodWellMonth[] = [];
  for (let m = FIRST; m <= CUTOFF; m++) {
    const oil = curve(qi, perYear, m) * (1 + wiggle * Math.sin(m * 1.7));
    out.push({
      well,
      month: waterfloodMonthOf(m),
      oil: known(oil),
      gas: known(oil / 100),
      water: known(oil * wor(m)),
      injectedWater: known(0),
      hours: null,
      waterBasis: 'including_load_water',
      provisional: false,
    });
  }
  return out;
};

const spans: WaterfloodSpan[] = [
  { well: 'A', role: 'producer', first: '2017-01', last: '2019-12' },
  { well: 'B', role: 'producer', first: '2017-01', last: '2019-12' },
];

const input = (over: Partial<ForecastBaselineInput> = {}): ForecastBaselineInput => ({
  rows: [...wellRows('A', 40, 0.3), ...wellRows('B', 20, 0.5)],
  spans,
  cutoff: '2019-12',
  excluded: [],
  interventions: [],
  calendar: { start: '2020-03', months: 36 },
  draws: 50,
  seed: 7,
  ...over,
});

describe('forecastBaseline (M1)', () => {
  it('forecasts an application made before any injection, from the cutoff over its calendar', () => {
    const r = forecastBaseline(input());
    expect(r.version).toBe(FORECAST_M1_VERSION);
    expect(r.group).toEqual(['A', 'B']);
    expect(r.lead.map((m) => m.month)).toEqual(['2020-01', '2020-02']);
    expect(r.months).toHaveLength(36);
    expect(r.months[0]?.month).toBe('2020-03');
    expect(r.cumulative.map((c) => c.horizon)).toEqual([12, 24, 36]);
    expect(r.paths).toBe(6 * 50);
    // Exact exponential wells: the exponential fits find them; the hyperbolic ones (b ≥ 0.05) run a
    // little higher, so the low end is the true volume and the median lies within 1 % above it.
    const m = idx('2020-03') + 11;
    const truth = curve(40, 0.3, m) + curve(20, 0.5, m);
    const band = r.months[11]?.oil;
    expect(Math.abs((band?.q10 ?? 0) / truth - 1)).toBeLessThan(1e-6);
    expect((band?.q50 ?? 0) / truth - 1).toBeGreaterThanOrEqual(0);
    expect((band?.q50 ?? 0) / truth - 1).toBeLessThan(0.01);
    const exp = r.estimates.filter((e) => e.model === 'exponential');
    for (const e of exp)
      expect(e.fits.map((f) => Number(f.declinePerYear.toFixed(4)))).toEqual([0.3, 0.5]);
  });

  it('widens the band from resampled residuals, and sums each path for a cumulative', () => {
    const noisy = input({
      rows: [...wellRows('A', 40, 0.3, 0.15), ...wellRows('B', 20, 0.5, 0.15)],
    });
    const r = forecastBaseline(noisy);
    const b = r.months[5]?.oil;
    expect(b && b.q10 < b.q50 && b.q50 < b.q90).toBe(true);
    const c = r.cumulative.find((x) => x.horizon === 12)?.oil;
    let spread = 0;
    for (const mo of r.months.slice(0, 12)) spread += mo.oil.q90 - mo.oil.q10;
    // Months partly cancel in a path's own sum: its band is narrower than the monthly bands added.
    expect(c && c.q90 - c.q10 < spread).toBe(true);
    expect(r.estimates.every((e) => e.residualMonths > 0)).toBe(true);
  });

  it('gives the same result to the bit from the same inputs, draws and seed', () => {
    const noisy = input({
      rows: [...wellRows('A', 40, 0.3, 0.15), ...wellRows('B', 20, 0.5, 0.1)],
    });
    expect(JSON.stringify(forecastBaseline(noisy))).toBe(JSON.stringify(forecastBaseline(noisy)));
    expect(JSON.stringify(forecastBaseline({ ...noisy, seed: 8 }))).not.toBe(
      JSON.stringify(forecastBaseline(noisy)),
    );
    expect(JSON.stringify(forecastBaseline({ ...noisy, rows: [...noisy.rows].reverse() }))).toBe(
      JSON.stringify(forecastBaseline(noisy)),
    );
  });

  it('forecasts water from each window’s water-oil ratio in time', () => {
    const wor = (m: number) => Math.exp(-1.2 + 0.02 * (m - (CUTOFF + 1)));
    const r = forecastBaseline(
      input({ rows: [...wellRows('A', 40, 0.3, 0, wor), ...wellRows('B', 20, 0.5, 0, wor)] }),
    );
    const at = 10;
    const m = idx('2020-03') + at;
    const mo = r.months[at];
    expect((mo?.water?.q50 ?? 0) / (mo?.oil.q50 ?? 1)).toBeCloseTo(wor(m), 3);
    expect(r.water).toEqual({ basis: 'including_load_water' });
    const wc = mo?.waterCut?.q50 ?? 0;
    expect(wc).toBeCloseTo(wor(m) / (1 + wor(m)), 3);
  });

  it('gives no water when a window has too few months with water known', () => {
    const rows = input().rows.map((r) =>
      idx(r.month) > CUTOFF - 12
        ? { ...r, water: { thousandths: null, why: 'blank' } as const }
        : r,
    );
    const r = forecastBaseline(input({ rows }));
    expect(r.water).toEqual({ unavailable: 'too_few_water_months' });
    expect(r.months[0]?.water).toBeNull();
    expect(r.cumulative[0]?.water).toBeNull();
  });

  it('forecasts zero water from a history of known zero water (F-534-BOT-01)', () => {
    const r = forecastBaseline(
      input({
        rows: [...wellRows('A', 40, 0.3, 0, () => 0), ...wellRows('B', 20, 0.5, 0, () => 0)],
      }),
    );
    expect(r.water).toEqual({ basis: 'including_load_water' });
    expect(r.months[0]?.water).toEqual({ q10: 0, q50: 0, q90: 0 });
    expect(r.months[0]?.waterCut).toEqual({ q10: 0, q50: 0, q90: 0 });
    expect(r.estimates.every((e) => e.wor?.kind === 'zero')).toBe(true);
  });

  it('does not fit positive months alone when known zero months sit among them (F-534-BOT-01)', () => {
    const r = forecastBaseline(
      input({
        rows: [
          ...wellRows('A', 40, 0.3, 0, (m) => (m % 2 === 0 ? 0 : 0.3)),
          ...wellRows('B', 20, 0.5, 0, (m) => (m % 2 === 0 ? 0 : 0.3)),
        ],
      }),
    );
    expect(r.water).toEqual({ unavailable: 'zero_and_positive_water' });
    expect(r.months[0]?.water).toBeNull();
  });

  it('refuses a row or a role after the cutoff, and a calendar at or before it', () => {
    const late: WaterfloodWellMonth = {
      ...at(input().rows, 0),
      month: '2020-01',
    };
    expect(() => forecastBaseline(input({ rows: [...input().rows, late] }))).toThrow(
      /a row after the cutoff/,
    );
    expect(() =>
      forecastBaseline(
        input({ spans: [{ well: 'A', role: 'producer', first: '2017-01', last: '2020-06' }] }),
      ),
    ).toThrow(/a span after the cutoff/);
    expect(() => forecastBaseline(input({ calendar: { start: '2019-12', months: 12 } }))).toThrow(
      ForecastBaselineError,
    );
    expect(() => forecastBaseline(input({ draws: 0 }))).toThrow(/draws/);
    expect(() => forecastBaseline(input({ seed: -1 }))).toThrow(/seed/);
  });

  it('keeps a well converted to an injector out of the group, and accepts injection before D', () => {
    const injector: WaterfloodWellMonth[] = [];
    for (let m = idx('2019-06'); m <= CUTOFF; m++)
      injector.push({
        ...at(wellRows('C', 10, 0.2), 0),
        month: waterfloodMonthOf(m),
        oil: known(0),
        gas: known(0),
        water: known(0),
        injectedWater: known(500),
      });
    const r = forecastBaseline(
      input({
        rows: [
          ...input().rows,
          ...wellRows('C', 10, 0.2).filter((x) => idx(x.month) < idx('2019-06')),
          ...injector,
        ],
        spans: [
          ...spans,
          { well: 'C', role: 'producer', first: '2017-01', last: '2019-05' },
          { well: 'C', role: 'injector', first: '2019-06', last: '2019-12' },
        ],
      }),
    );
    expect(r.group).toEqual(['A', 'B']);
    expect(r.outside).toEqual([{ well: 'C', reason: 'injector_from_lookback' }]);
  });

  it('is not changed by what happened after D (later rows are sealed as outcomes)', () => {
    const dated = (rows: readonly WaterfloodWellMonth[]): DatedWellMonth[] =>
      rows.map((r) => ({ ...r, availability: { basis: 'reporting_deadline', source: 's' } }));
    const later = (oil: number): DatedWellMonth[] =>
      ['A', 'B'].map((well) => ({
        ...at(dated(input().rows), 0),
        well,
        month: '2020-06',
        oil: known(oil),
      }));
    const run = (oil: number) => {
      const s = splitAtDecision({
        decisionDate: '2020-01-30',
        rows: [...dated(input().rows), ...later(oil)],
        calendars: [{ source: 's', monthsAfter: 1, day: 25, citation: 'made-up calendar' }],
        facts: [],
      });
      return forecastBaseline(
        input({ rows: s.primary.map((p) => p.row), cutoff: s.cutoffMonth ?? '' }),
      );
    };
    expect(JSON.stringify(run(1))).toBe(JSON.stringify(run(99_999)));
  });
});

describe('quantiles and the generator', () => {
  it('interpolates between order statistics', () => {
    expect(forecastQuantile([1, 2, 3, 4, 5], 0.1)).toBeCloseTo(1.4);
    expect(forecastBand([5, 1, 3])).toEqual({ q10: 1.4, q50: 3, q90: 4.6 });
  });
  it('repeats its sequence for a seed', () => {
    const a = forecastRandom(42);
    const b = forecastRandom(42);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});
