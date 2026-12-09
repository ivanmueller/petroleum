import { describe, expect, it } from 'vitest';

import {
  waterfloodMonthIndex,
  waterfloodMonthOf,
  type WaterfloodInput,
  type WaterfloodSpan,
  type WaterfloodVolume,
  type WaterfloodWellMonth,
} from './waterflood';
import {
  BASELINE_WINDOWS,
  CORRELATION_LABEL,
  INCREMENTAL_LABEL,
  waterfloodBaseline,
  waterfloodModelVolume,
} from './waterfloodDecline';

// Made-up wells and decline curves only (F-523-1): no real well, pool or operator.
const idx = (m: string) => {
  const i = waterfloodMonthIndex(m);
  if (i === null) throw new Error(m);
  return i;
};
const FI = '2021-01';
const FIRST = '2017-01';
const LAST = '2022-12';
const dayOf = (m: number) => Date.UTC(Math.floor(m / 12), m % 12, 1) / 86_400_000;
const blank: WaterfloodVolume = { thousandths: null, why: 'blank' };
const known = (m3: number): WaterfloodVolume => ({ thousandths: Math.round(m3 * 1000), why: null });

interface Curve {
  qi: number;
  perYear: number;
  b: number | null;
  origin: string;
}

/** A month's volume, m3, of a curve: its exact integral over the month. */
const volume = (c: Curve, m: number) => {
  const o = dayOf(idx(c.origin));
  return c.qi * waterfloodModelVolume(c.perYear / 365.25, c.b, dayOf(m) - o, dayOf(m + 1) - o);
};

const row = (
  well: string,
  m: number,
  oil: WaterfloodVolume,
  over: Partial<WaterfloodWellMonth> = {},
) => ({
  well,
  month: waterfloodMonthOf(m),
  oil,
  gas: known(1),
  water: known(1),
  injectedWater: blank,
  hours: null,
  waterBasis: 'including_load_water' as const,
  provisional: false,
  ...over,
});

/** A producer following a curve from FIRST to LAST, with chosen months replaced. */
const producer = (
  well: string,
  curve: Curve,
  replace: (m: number, v: number) => WaterfloodVolume | number = (_m, v) => v,
): WaterfloodWellMonth[] => {
  const rows: WaterfloodWellMonth[] = [];
  for (let m = idx(FIRST); m <= idx(LAST); m++) {
    const r = replace(m, volume(curve, m));
    rows.push(row(well, m, typeof r === 'number' ? known(r) : r));
  }
  return rows;
};

const injector = (well: string, m3: (m: number) => WaterfloodVolume = () => known(1000)) => {
  const rows: WaterfloodWellMonth[] = [];
  for (let m = idx(FI); m <= idx(LAST); m++) {
    rows.push({ ...row(well, m, blank), gas: blank, water: blank, injectedWater: m3(m) });
  }
  return rows;
};

const producerSpan = (well: string, first = FIRST, last = LAST): WaterfloodSpan => ({
  well,
  role: 'producer',
  first,
  last,
});

const EXP: Curve = { qi: 10, perYear: 0.4, b: null, origin: '2018-01' };

const input = (over: Partial<WaterfloodInput> = {}): WaterfloodInput => ({
  rows: [...producer('P1', EXP), ...injector('I1')],
  spans: [producerSpan('P1'), { well: 'I1', role: 'injector', first: FI, last: LAST }],
  firstInjection: FI,
  excluded: [],
  interventions: [],
  ...over,
});

const estimate = (r: ReturnType<typeof waterfloodBaseline>, window: number, model: string) => {
  const e = r.estimates.find((x) => x.window === window && x.model === model);
  if (!e) throw new Error('no estimate');
  return e;
};

describe('waterfloodBaseline', () => {
  it('recovers an exponential decline on each window, and finds nothing above it', () => {
    const r = waterfloodBaseline(input());
    expect(r.label).toBe(INCREMENTAL_LABEL);
    expect(r.group).toEqual(['P1']);
    expect(r.estimates.map((e) => `${String(e.window)} ${e.model}`)).toEqual([
      '12 exponential',
      '12 hyperbolic',
      '24 exponential',
      '24 hyperbolic',
      '36 exponential',
      '36 hyperbolic',
    ]);
    for (const window of BASELINE_WINDOWS) {
      const [fit] = estimate(r, window, 'exponential').fits;
      expect(fit?.declinePerYear).toBeCloseTo(0.4, 4);
      expect(fit?.usableMonths).toBe(window);
      expect(fit?.declineAtBound).toBe(false);
    }
    expect(estimate(r, 36, 'exponential').fits[0]?.qi).toBeCloseTo(10, 3);
    expect(r.summedMonths).toBe(24);
    for (const mo of r.months) {
      expect(Math.abs(mo.incremental?.[0] ?? Infinity)).toBeLessThan(0.05);
      expect(Math.abs(mo.incremental?.[4] ?? Infinity)).toBeLessThan(0.05);
    }
    expect(r.lag).toBeNull();
  });

  it('recovers a hyperbolic decline’s exponent', () => {
    const curve: Curve = { qi: 20, perYear: 1, b: 0.5, origin: '2018-01' };
    const r = waterfloodBaseline(input({ rows: [...producer('P1', curve), ...injector('I1')] }));
    const [fit] = estimate(r, 36, 'hyperbolic').fits;
    expect(fit?.b).toBe(0.5);
    expect(fit?.declinePerYear).toBeCloseTo(1, 3);
    expect(fit?.qi).toBeCloseTo(20, 2);
    expect(fit?.bAtBound).toBe(false);
  });

  it('makes a baseline month the model integrated over it, months of 28 to 31 days (F-523-1-D1-05)', () => {
    const steep: Curve = { qi: 50, perYear: 4, b: null, origin: '2018-01' };
    const r = waterfloodBaseline(input({ rows: [...producer('P1', steep), ...injector('I1')] }));
    const fit = estimate(r, 12, 'exponential').fits[0];
    for (const [i, mo] of r.months.entries()) {
      const actual = volume(steep, idx(FI) + i);
      expect(mo.baseline[0]).toBeCloseTo(actual, 1);
      expect(mo.actualThousandths).toBe(Math.round(actual * 1000));
    }
    // The first day's rate times the month's days would overstate the month.
    const days = 31;
    const startRate =
      (fit?.qi ?? 0) *
      Math.exp((-(fit?.declinePerYear ?? 0) / 365.25) * (dayOf(idx(FI)) - dayOf(idx(FI) - 12)));
    expect(startRate * days).toBeGreaterThan((r.months[0]?.baseline[0] ?? 0) * 1.1);
  });

  it('keeps out a well with an intervention or an injector span from 36 months before injection (F-523-1-D1-01)', () => {
    const r = waterfloodBaseline(
      input({
        rows: [
          ...producer('P1', EXP),
          ...producer('P2', EXP),
          ...producer('P3', EXP),
          ...producer('P4', EXP, (m, v) => (m >= idx(FI) - 5 ? blank : v)).map((x) =>
            x.month >= '2020-08' ? { ...x, gas: blank, water: blank } : x,
          ),
          ...injector('I1'),
        ],
        spans: [
          producerSpan('P1'),
          producerSpan('P2'),
          producerSpan('P3'),
          producerSpan('P4', FIRST, '2020-07'),
          { well: 'P4', role: 'injector', first: '2020-08', last: LAST },
          { well: 'I1', role: 'injector', first: FI, last: LAST },
        ],
        interventions: [
          { well: 'P2', month: '2020-03', kind: 'reactivated' },
          { well: 'P3', month: '2017-12', kind: 'reactivated' },
        ],
      }),
    );
    expect(r.group).toEqual(['P1', 'P3']);
    expect(r.outside.map((o) => [o.well, o.reason])).toEqual([
      ['P2', 'intervention_from_lookback'],
      ['P4', 'injector_from_lookback'],
    ]);
    // P2's oil after injection is reported apart, never in the group's actual oil.
    const p2 = r.outside.find((o) => o.well === 'P2');
    expect(p2?.oilFromFirstInjection.complete).toBe(true);
    expect(p2?.oilFromFirstInjection.thousandths).toBeGreaterThan(0);
    const both = Math.round(volume(EXP, idx(FI)) * 1000) * 2;
    expect(r.months[0]?.actualThousandths).toBe(both);
  });

  it('fits every estimate on one fixed group of wells (F-523-1-D1-02)', () => {
    // P2 has usable months only 13 to 36 months before injection.
    const r = waterfloodBaseline(
      input({
        rows: [
          ...producer('P1', EXP),
          ...producer('P2', EXP, (m, v) => (m >= idx(FI) - 12 && m < idx(FI) ? blank : v)),
          ...injector('I1'),
        ],
        spans: [
          producerSpan('P1'),
          producerSpan('P2'),
          { well: 'I1', role: 'injector', first: FI, last: LAST },
        ],
      }),
    );
    expect(r.group).toEqual(['P1']);
    expect(r.outside).toMatchObject([{ well: 'P2', reason: 'too_few_months' }]);
    for (const e of r.estimates) expect(e.fits.map((f) => f.well)).toEqual(['P1']);
    expect(r.months.every((mo) => mo.baseline.length === 6)).toBe(true);
  });

  it('counts a well with six usable months of twelve, its unused months by reason', () => {
    const r = waterfloodBaseline(
      input({
        rows: [
          ...producer('P1', EXP, (m, v) => {
            const back = idx(FI) - m;
            if (back >= 1 && back <= 3) return blank;
            if (back >= 4 && back <= 5) return 0;
            return v;
          }),
          ...injector('I1'),
        ],
        excluded: [{ first: '2020-06', last: '2020-06', reason: 'an outage' }],
      }),
    );
    expect(r.group).toEqual(['P1']);
    const fit = estimate(r, 12, 'exponential').fits[0];
    expect(fit?.usableMonths).toBe(6);
    expect(fit?.unused).toEqual({ notExpected: 0, unknown: 3, zero: 2, excluded: 1 });
    expect(fit?.declinePerYear).toBeCloseTo(0.4, 4);
  });

  it('leaves out of the sums months excluded, provisional or with any group oil unknown', () => {
    const r = waterfloodBaseline(
      input({
        rows: [
          ...producer('P1', EXP, (m, v) => (m === idx('2021-03') ? blank : v)).map((x) =>
            x.month === LAST ? { ...x, provisional: true } : x,
          ),
          ...injector('I1'),
        ],
        excluded: [{ first: '2021-05', last: '2021-06', reason: 'an outage' }],
      }),
    );
    expect(r.notSummed).toEqual({
      no_baseline_wells: 0,
      excluded: 2,
      provisional: 1,
      group_well_not_expected: 0,
      group_oil_unknown: 1,
    });
    expect(r.summedMonths).toBe(20);
    expect(r.months.find((mo) => mo.month === '2021-03')).toMatchObject({
      notSummed: 'group_oil_unknown',
      actualThousandths: null,
      incremental: null,
    });
  });

  it('keeps a new well’s oil out of the group and reports it apart', () => {
    const r = waterfloodBaseline(
      input({
        rows: [
          ...producer('P1', EXP),
          ...producer('N1', EXP).filter((x) => x.month >= '2021-03'),
          ...injector('I1'),
        ],
        spans: [
          producerSpan('P1'),
          producerSpan('N1', '2021-03'),
          { well: 'I1', role: 'injector', first: FI, last: LAST },
        ],
        interventions: [{ well: 'N1', month: '2021-03', kind: 'new_well' }],
      }),
    );
    expect(r.group).toEqual(['P1']);
    expect(r.outside).toMatchObject([{ well: 'N1', reason: 'intervention_from_lookback' }]);
    expect(r.months[2]?.actualThousandths).toBe(Math.round(volume(EXP, idx('2021-03')) * 1000));
  });

  it('finds the lag at the first of three months in a row above the highest baseline', () => {
    const lifted = (from: string, gap?: string) =>
      waterfloodBaseline(
        input({
          rows: [
            ...producer('P1', EXP, (m, v) => {
              if (gap !== undefined && m === idx(gap)) return blank;
              return m >= idx(from) ? v * 1.5 : v;
            }),
            ...injector('I1'),
          ],
        }),
      );
    expect(lifted('2021-05').lag).toEqual({ month: '2021-05', monthsFromFirstInjection: 4 });
    // A month not summed breaks the run.
    expect(lifted('2021-05', '2021-06').lag).toEqual({
      month: '2021-07',
      monthsFromFirstInjection: 6,
    });
    const r = lifted('2021-05');
    const mo = r.months[6];
    expect(mo?.low).toBeLessThanOrEqual(mo?.central ?? NaN);
    expect(mo?.central).toBeLessThanOrEqual(mo?.high ?? NaN);
    expect(r.cumulativeIncremental.every((v) => v > 0)).toBe(true);
  });

  it('finds no lag for a flat producer whose baseline only rounds below it (F-523-1-R1-01)', () => {
    const flat: Curve = { qi: 50, perYear: 0, b: null, origin: '2018-01' };
    const r = waterfloodBaseline(input({ rows: [...producer('P1', flat), ...injector('I1')] }));
    expect(r.summedMonths).toBe(24);
    expect(r.lag).toBeNull();
    // At the largest rates the contract accepts, rounding grows with the volume.
    const huge: Curve = { qi: 100_000_000_001, perYear: 0, b: null, origin: '2018-01' };
    const big = waterfloodBaseline(input({ rows: [...producer('P1', huge), ...injector('I1')] }));
    expect(big.summedMonths).toBe(24);
    expect(big.lag).toBeNull();
    // A real step still shows, however large the volumes.
    const stepped = waterfloodBaseline(
      input({
        rows: [
          ...producer('P1', huge, (m, v) => (m >= idx('2021-05') ? v * 1.001 : v)),
          ...injector('I1'),
        ],
      }),
    );
    expect(stepped.lag).toEqual({ month: '2021-05', monthsFromFirstInjection: 4 });
  });

  it('leaves out a month whose only provisional row is an injector’s (F-523-1-R1-03)', () => {
    const lifted = producer('P1', EXP, (m, v) => (m >= idx('2022-10') ? v * 1.5 : v));
    const r = waterfloodBaseline(
      input({
        rows: [
          ...lifted,
          ...injector('I1').map((x) => (x.month === LAST ? { ...x, provisional: true } : x)),
        ],
      }),
    );
    expect(r.months.at(-1)?.notSummed).toBe('provisional');
    expect(r.notSummed.provisional).toBe(1);
    expect(r.lag).toBeNull();
  });

  it('gives oil per m3 injected only when every injector is known in every summed month (F-523-1-D1-04)', () => {
    const lifted = producer('P1', EXP, (m, v) => (m >= idx('2021-05') ? v * 1.5 : v));
    const r = waterfloodBaseline(
      input({
        rows: [...lifted, ...injector('I1'), ...injector('I2')],
        spans: [
          producerSpan('P1'),
          { well: 'I1', role: 'injector', first: FI, last: LAST },
          { well: 'I2', role: 'injector', first: FI, last: LAST },
        ],
      }),
    );
    expect(r.perInjected.injectedThousandths).toBe(24 * 2 * 1_000_000);
    expect(r.perInjected.perEstimate?.[0]).toBeCloseTo(
      (r.cumulativeIncremental[0] ?? 0) / 48_000,
      12,
    );

    const missing = waterfloodBaseline(
      input({
        rows: [
          ...lifted,
          ...injector('I1'),
          ...injector('I2', (m) => (m === idx('2022-02') ? blank : known(1000))),
        ],
        spans: [
          producerSpan('P1'),
          { well: 'I1', role: 'injector', first: FI, last: LAST },
          { well: 'I2', role: 'injector', first: FI, last: LAST },
        ],
      }),
    );
    expect(missing.perInjected).toEqual({
      perEstimate: null,
      injectedThousandths: null,
      incompleteInjectionMonths: ['2022-02'],
    });
  });

  it('gives a descriptive correlation for lags 0 to 24', () => {
    const r = waterfloodBaseline(input());
    expect(r.correlation.label).toBe(CORRELATION_LABEL);
    expect(r.correlation.lags.map((l) => l.lag)).toEqual(Array.from({ length: 25 }, (_, i) => i));
    // A constant injection has no variance: no correlation is claimed.
    expect(r.correlation.lags[0]).toEqual({ lag: 0, r: null, pairs: 24 });
  });

  it('finds the correlation of a response that follows injection', () => {
    const rate = (m: number) => 1000 + 100 * ((m * 7) % 11);
    const r = waterfloodBaseline(
      input({
        rows: [
          ...producer('P1', EXP, (m, v) => (m >= idx(FI) ? v + rate(m) / 100 : v)),
          ...injector('I1', (m) => known(rate(m))),
        ],
      }),
    );
    expect(r.correlation.lags[0]?.r).toBeGreaterThan(0.99);
    expect(Math.abs(r.correlation.lags[1]?.r ?? 1)).toBeLessThan(0.9);
  });

  it('sums nothing when no well qualifies for the group', () => {
    const r = waterfloodBaseline(
      input({ interventions: [{ well: 'P1', month: '2019-01', kind: 'other' }] }),
    );
    expect(r.group).toEqual([]);
    expect(r.summedMonths).toBe(0);
    expect(r.notSummed.no_baseline_wells).toBe(24);
    expect(r.lag).toBeNull();
    expect(r.perInjected.perEstimate).toBeNull();
  });

  it('gives the same result whatever the order of rows and spans', () => {
    const a = waterfloodBaseline(input());
    const b = waterfloodBaseline(
      input({ rows: [...input().rows].reverse(), spans: [...input().spans].reverse() }),
    );
    expect(b).toEqual(a);
  });
});

describe('waterfloodModelVolume', () => {
  it('integrates each model exactly', () => {
    expect(waterfloodModelVolume(0, null, 10, 41)).toBe(31);
    expect(waterfloodModelVolume(0, 0.5, 10, 41)).toBe(31);
    const d = 0.002;
    expect(waterfloodModelVolume(d, null, 0, 30)).toBeCloseTo((1 - Math.exp(-d * 30)) / d, 12);
    expect(waterfloodModelVolume(d, 1, 0, 30)).toBeCloseTo(Math.log(1 + d * 30) / d, 12);
    // Hyperbolic approaches harmonic as b approaches 1, and exponential as b approaches 0.
    expect(waterfloodModelVolume(d, 0.999999, 0, 30)).toBeCloseTo(
      waterfloodModelVolume(d, 1, 0, 30),
      5,
    );
    expect(waterfloodModelVolume(d, 1e-6, 0, 30)).toBeCloseTo(
      waterfloodModelVolume(d, null, 0, 30),
      5,
    );
  });
});
