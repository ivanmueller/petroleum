import { describe, expect, it } from 'vitest';

import type { ForecastBand } from './forecastBaseline';
import {
  ForecastScoreError,
  SUBTOTAL_LABEL,
  groupActuals,
  intervalScore,
  predictedResponse,
  responseEvent,
  scoreForecasts,
  type ActualMonth,
  type ForecastTerms,
  type ScorableForecast,
} from './forecastMetrics';
import type { ProductionOutcome } from './forecastSplit';
import { waterfloodMonthIndex, waterfloodMonthOf, type WaterfloodVolume } from './waterflood';

// Made-up forecasts and outcomes only (F-534-1).
const START = waterfloodMonthIndex('2021-01') ?? 0;
const MONTHS = Array.from({ length: 12 }, (_, i) => waterfloodMonthOf(START + i));
const terms: ForecastTerms = {
  caseId: 'made-up case',
  sealDigest: 'a'.repeat(64),
  decisionDate: '2020-11-15',
  group: ['A', 'B'],
  calendar: { start: '2021-01', months: 12 },
  phase: 'primary',
  scenario: 'stated schedule',
};
const flat = (q10: number, q50: number, q90: number): ForecastBand => ({ q10, q50, q90 });

const forecast = (
  method: string,
  monthly: ForecastBand,
  cumulative: ForecastBand,
  over: Partial<ScorableForecast> = {},
): ScorableForecast => ({
  method,
  version: `${method} v1`,
  terms,
  monthly: true,
  months: MONTHS.map((month) => ({ month, oil: monthly, water: null })),
  cumulative: [{ horizon: 12, oil: cumulative }],
  response: method === 'M1' ? { status: 'not_predicted' } : { status: 'none' },
  firstInjection: '2021-01',
  waterBasis: 'including_load_water',
  ...over,
});
const M1 = forecast('M1', flat(80, 100, 120), flat(1100, 1200, 1300));
const M2 = forecast('M2', flat(90, 110, 130), flat(1200, 1320, 1440));

const actual = (oil: (number | null)[]): ActualMonth[] =>
  MONTHS.map((month, i) => {
    const v = oil[i] ?? null;
    return { month, oil: v, water: null, waterBasis: null, missing: v === null ? 'unknown' : null };
  });
// 100 a month, but 140 in April and 70 in May: 1,210 m3 in all.
const OIL = MONTHS.map((_, i) => (i === 3 ? 140 : i === 4 ? 70 : 100));

describe('scoreForecasts', () => {
  it('matches a hand-computed case to the unit', () => {
    const s = scoreForecasts([M1, M2], actual(OIL), '2021-01');
    const m1 = s.methods[0]?.horizons[0];
    expect(m1?.cumulative).toEqual({
      forecast: 1200,
      actual: 1210,
      error: -10,
      absolutePercentError: 10 / 1210,
      inside: true,
      intervalScore: 200,
    });
    expect(m1?.oil).toEqual({
      months: 12,
      meanAbsoluteError: 70 / 12,
      bias: -10 / 12,
      inside: 10,
      // 40 a month inside; April 40 + 10 × 20; May 40 + 10 × 10.
      meanIntervalScore: 780 / 12,
    });
    expect(s.methods[1]?.horizons[0]?.cumulative?.error).toBe(110);
    const paired = s.pairedWithM1[0];
    expect(paired?.absoluteCumulativeError).toBe(100);
    expect(paired?.meanAbsoluteError).toBeCloseTo(100 / 12, 12);
  });

  it('withholds a cumulative with a month unknown, and gives the matched-month subtotal labelled', () => {
    const oil: (number | null)[] = [...OIL];
    oil[5] = null;
    const h = scoreForecasts([M1], actual(oil), null).methods[0]?.horizons[0];
    expect(h?.cumulative).toBeNull();
    expect(h?.observedMonths).toBe(11);
    expect(h?.unobservedMonths).toBe(1);
    expect(h?.subtotal).toEqual({ label: SUBTOTAL_LABEL, forecast: 1100, actual: 1110 });
    expect(h?.oil?.months).toBe(11);
  });

  it('gives no percentage error against a zero actual', () => {
    const s = scoreForecasts([M1], actual(MONTHS.map(() => 0)), null);
    expect(s.methods[0]?.horizons[0]?.cumulative?.absolutePercentError).toBeNull();
  });

  it('refuses forecasts on different terms, months not the calendar’s, and a set without M1', () => {
    const other = forecast('M2', flat(1, 2, 3), flat(1, 2, 3), {
      terms: { ...terms, scenario: 'another scenario' },
    });
    expect(() => scoreForecasts([M1, other], actual(OIL), null)).toThrow(/different terms/);
    const differentGroup = forecast('M2', flat(1, 2, 3), flat(1, 2, 3), {
      terms: { ...terms, group: ['A'] },
    });
    expect(() => scoreForecasts([M1, differentGroup], actual(OIL), null)).toThrow(
      ForecastScoreError,
    );
    const short = forecast('M2', flat(1, 2, 3), flat(1, 2, 3), { months: [] });
    expect(() => scoreForecasts([M1, short], actual(OIL), null)).toThrow(/not the calendar’s/);
    expect(() => scoreForecasts([M2], actual(OIL), null)).toThrow(/no M1/);
    expect(() => scoreForecasts([M1, M1], actual(OIL), null)).toThrow(/twice/);
    expect(() => scoreForecasts([M1], actual(OIL).slice(1), null)).toThrow(/actual months/);
  });

  it('scores timing in months from each one’s first injection, only for a forecast that predicts', () => {
    // Above M1's 90th percentile (120) in March, April and May: the event is March.
    const oil = MONTHS.map((_, i) => (i >= 2 && i <= 4 ? 150 : 100));
    const predicts = forecast('M2', flat(90, 110, 130), flat(1200, 1320, 1440), {
      response: { status: 'event', month: '2021-05' },
      firstInjection: '2021-01',
    });
    const s = scoreForecasts([M1, predicts], actual(oil), '2020-12');
    expect(s.actualEvent).toEqual({ status: 'event', index: 2, month: '2021-03' });
    expect(s.methods[0]?.timing).toEqual({ status: 'not_scored', reason: 'not_predicted' });
    expect(s.methods[1]?.timing).toEqual({
      status: 'error_months',
      predictedLag: 4,
      actualLag: 3,
      error: 1,
    });
    expect(scoreForecasts([M1, M2], actual(oil), '2020-12').methods[1]?.timing).toEqual({
      status: 'missed',
    });
    // The same months above, all before an April first injection: production, not a response
    // (F-534-R1-03).
    const before = scoreForecasts([M1, M2], actual(oil), '2021-06');
    expect(before.actualEvent).toEqual({ status: 'none' });
    expect(before.methods[1]?.timing).toEqual({ status: 'correct_none' });
    expect(scoreForecasts([M1, predicts], actual(OIL), '2020-12').methods[1]?.timing).toEqual({
      status: 'false_alarm',
    });
    expect(scoreForecasts([M1, M2], actual(OIL), '2020-12').methods[1]?.timing).toEqual({
      status: 'correct_none',
    });
    expect(scoreForecasts([M1, predicts], actual(oil), null).methods[1]?.timing).toEqual({
      status: 'not_scored',
      reason: 'no_first_injection',
    });
    const unknown: (number | null)[] = [...OIL];
    unknown[3] = null; // April unknown: March to May could be a run.
    unknown[1] = 150;
    unknown[2] = 150;
    expect(scoreForecasts([M1, M2], actual(unknown), '2020-12').methods[1]?.timing).toEqual({
      status: 'not_scored',
      reason: 'indeterminate',
    });
  });
});

describe('scoreForecasts, horizons and water', () => {
  it('scores every horizon the calendar reaches, whatever the order of the forecasts (F-534-R1-02)', () => {
    const target = forecast('M0', flat(0, 0, 0), flat(0, 0, 0), {
      monthly: false,
      months: [],
      cumulative: [],
    });
    const a = scoreForecasts([target, M1], actual(OIL), null);
    const b = scoreForecasts([M1, target], actual(OIL), null);
    expect(a.methods.find((m) => m.method === 'M1')?.horizons.map((h) => h.horizon)).toEqual([12]);
    expect(a.methods.find((m) => m.method === 'M1')).toEqual(
      b.methods.find((m) => m.method === 'M1'),
    );
  });

  it('scores water only on the forecast’s own basis, never across bases (F-534-R1-05)', () => {
    const wet = forecast('M1', flat(80, 100, 120), flat(1100, 1200, 1300), {
      months: MONTHS.map((month) => ({ month, oil: flat(80, 100, 120), water: flat(40, 50, 60) })),
    });
    const months = (basis: 'including_load_water' | 'excluding_load_water'): ActualMonth[] =>
      MONTHS.map((month) => ({ month, oil: 100, water: 50, waterBasis: basis, missing: null }));
    const same = scoreForecasts([wet], months('including_load_water'), null).methods[0]
      ?.horizons[0];
    expect(same?.water?.months).toBe(12);
    const other = scoreForecasts([wet], months('excluding_load_water'), null).methods[0]
      ?.horizons[0];
    expect(other?.water).toBeNull();
    expect(other?.oil?.months).toBe(12);
  });
});

describe('groupActuals, water bases', () => {
  it('gives no water for a month whose wells report on different bases, and keeps its oil', () => {
    const v = (m3: number): WaterfloodVolume => ({ thousandths: m3 * 1000, why: null });
    const p = (
      well: string,
      waterBasis: 'including_load_water' | 'excluding_load_water',
    ): ProductionOutcome => ({
      well,
      month: '2021-01',
      oil: v(10),
      gas: v(1),
      water: v(5),
      waterBasis,
      provisional: false,
    });
    expect(
      groupActuals([p('A', 'including_load_water'), p('B', 'excluding_load_water')], ['A', 'B'], {
        start: '2021-01',
        months: 1,
      }),
    ).toEqual([{ month: '2021-01', oil: 20, water: null, waterBasis: null, missing: null }]);
  });
});

describe('responseEvent', () => {
  const th = (n: number) => Array<number>(n).fill(2);
  it('finds the first run of three above, and only when no earlier run could start', () => {
    expect(responseEvent([1, 5, 5, 5, 1], th(5))).toEqual({ status: 'event', index: 1 });
    expect(responseEvent([1, null, 5, 5, 5], th(5))).toEqual({ status: 'indeterminate' });
    expect(responseEvent([5, 1, 5, 5, 1], th(5))).toEqual({ status: 'none' });
    expect(responseEvent([1, 5, 5, null], th(4))).toEqual({ status: 'indeterminate' });
    expect(responseEvent([null, 1, 5, 5, 5], th(5))).toEqual({ status: 'event', index: 2 });
    // At the threshold is not above it.
    expect(responseEvent([2, 2, 2], th(3))).toEqual({ status: 'none' });
    // Searched from the first injection only.
    expect(responseEvent([5, 5, 5, 1, 1], th(5), 1)).toEqual({ status: 'none' });
    expect(responseEvent([5, 5, 5, 5, 1], th(5), 1)).toEqual({ status: 'event', index: 1 });
  });
  it('applies the same rule to a forecast against M1’s 90th percentile', () => {
    const above = forecast('M2', flat(0, 125, 200), flat(0, 0, 0));
    expect(predictedResponse('M2', above.months, M1.months, '2021-01')).toEqual({
      status: 'event',
      month: '2021-01',
    });
    expect(predictedResponse('M2', M2.months, M1.months, '2021-01')).toEqual({ status: 'none' });
    expect(predictedResponse('M1', M1.months, M1.months, '2021-01')).toEqual({
      status: 'not_predicted',
    });
    // Only from its own plan's first injection; with none planned, no response.
    expect(predictedResponse('M2', above.months, M1.months, '2021-06')).toEqual({
      status: 'event',
      month: '2021-06',
    });
    expect(predictedResponse('M2', above.months, M1.months, null)).toEqual({ status: 'none' });
  });
});

describe('intervalScore', () => {
  it('is the width, plus 2/α times the distance outside', () => {
    expect(intervalScore(80, 120, 100)).toBe(40);
    expect(intervalScore(80, 120, 140)).toBe(240);
    expect(intervalScore(80, 120, 70)).toBe(140);
  });
});

describe('groupActuals', () => {
  const v = (m3: number | null): WaterfloodVolume =>
    m3 === null ? { thousandths: null, why: 'blank' } : { thousandths: m3 * 1000, why: null };
  const p = (
    well: string,
    month: string,
    oil: number | null,
    provisional = false,
  ): ProductionOutcome => ({
    well,
    month,
    oil: v(oil),
    gas: v(1),
    water: v(10),
    waterBasis: 'including_load_water',
    provisional,
  });
  it('observes a month only when every group well reports it, known and final', () => {
    const a = groupActuals(
      [
        p('A', '2021-01', 30),
        p('B', '2021-01', 20),
        p('A', '2021-02', 30),
        p('A', '2021-03', 30, true),
        p('B', '2021-03', 20),
        p('A', '2021-04', null),
        p('B', '2021-04', 20),
        p('X', '2021-01', 999),
      ],
      ['A', 'B'],
      { start: '2021-01', months: 4 },
    );
    expect(a).toEqual([
      { month: '2021-01', oil: 50, water: 20, waterBasis: 'including_load_water', missing: null },
      { month: '2021-02', oil: null, water: null, waterBasis: null, missing: 'not_reported' },
      { month: '2021-03', oil: null, water: null, waterBasis: null, missing: 'provisional' },
      { month: '2021-04', oil: null, water: null, waterBasis: null, missing: 'unknown' },
    ]);
  });
});
