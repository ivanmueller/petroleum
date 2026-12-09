/**
 * The forecast harness's scoring (F-534-1; F-534-D1-06, D1-07): frozen forecasts against what
 * happened, on equal terms only. Pure; the runner checks the freeze and the owner's receipt first
 * (F-534-2).
 *
 * - **Comparable or refused.** Forecasts are scored together only when their case, seal, decision
 *   date, producer group, calendar, phase and scenario are the same.
 * - **One mask of observed months.** A month is observed when every well of the group has a row with
 *   its volume known and not provisional (F-523's rule: unknown is never zero). Every method is
 *   scored on the same months.
 * - **Cumulatives** are scored only when every month to the horizon was observed; otherwise a
 *   matched-month subtotal is given, labelled, with no band (monthly bands do not add up to a
 *   cumulative's band). A zero actual gives no percentage error.
 * - **Calibration**: the share of observed months, and of horizon cumulatives, inside the 10th to
 *   90th percentiles, each with its count; the interval score of that 80 % interval (Gneiting and
 *   Raftery, α = 0.2). The case is the unit: nothing here pools months across cases.
 * - **Paired against M1**: each method's errors less M1's on the same months.
 * - **The response event** (F-534-D1-07), defined before any scoring: the first month of a run of
 *   `RESPONSE_RUN` observed months in which the group's oil is above the frozen M1's 90th percentile
 *   (no refit), searched only from the first injection on (F-534-R1-03): the actual first injection
 *   for what happened, the forecast's own plan's for a forecast; production before injection is
 *   never a response. A run that unknown months could complete earlier leaves it indeterminate.
 *   With no actual first injection known, no timing is scored. Timing is counted in months from
 *   the same first injections. Only a forecast that predicts the event, or predicts none, is scored
 *   for timing; M2's fill-up month is never the event.
 * - **Horizons** are those the calendar reaches (`FORECAST_HORIZONS`), whatever the order of the
 *   forecasts (F-534-R1-02).
 * - **Water** is scored only where the forecast's water basis is the month's actual basis, every
 *   group well's row on one basis (F-534-R1-05); oil is scored either way.
 */

import {
  waterfloodMonthIndex,
  waterfloodMonthOf,
  type WaterBasis,
  type WaterfloodMonth,
} from './waterflood';
import { FORECAST_HORIZONS, type ForecastBand, type ForecastCalendar } from './forecastBaseline';
import type { ProductionOutcome } from './forecastSplit';

export const RESPONSE_RUN = 3;
export const INTERVAL_ALPHA = 0.2;
export const SUBTOTAL_LABEL =
  'Matched-month subtotal: only the observed months, not the full horizon';

/** What makes two forecasts comparable. */
export interface ForecastTerms {
  caseId: string;
  sealDigest: string;
  decisionDate: string;
  group: readonly string[];
  calendar: ForecastCalendar;
  phase: 'primary' | 'conditional';
  scenario: string;
}

export type PredictedResponse =
  { status: 'event'; month: WaterfloodMonth } | { status: 'none' } | { status: 'not_predicted' };

export interface ScorableForecast {
  method: string;
  version: string;
  terms: ForecastTerms;
  /** False for an operator's target with no curve: it is not scored month by month. */
  monthly: boolean;
  months: { month: WaterfloodMonth; oil: ForecastBand; water: ForecastBand | null }[];
  cumulative: { horizon: number; oil: ForecastBand }[];
  response: PredictedResponse;
  /** The first injected month of the forecast's own plan, for its timing. */
  firstInjection: WaterfloodMonth | null;
  /** What the forecast's water includes; null when water is not forecast. */
  waterBasis: WaterBasis | null;
}

export type ActualMissing = 'not_reported' | 'unknown' | 'provisional';

/** The group's month as it happened, m3; null with why when not observed. */
export interface ActualMonth {
  month: WaterfloodMonth;
  oil: number | null;
  water: number | null;
  /** One basis for every group well's water, or null (water unknown, or bases mixed). */
  waterBasis: WaterBasis | null;
  missing: ActualMissing | null;
}

export class ForecastScoreError extends Error {}

/**
 * The group's actual months over the calendar, from the sealed production outcomes. A month is
 * observed only when every group well has a row, its oil known and not provisional; water is
 * null when any group well's water is unknown.
 */
export function groupActuals(
  production: readonly ProductionOutcome[],
  group: readonly string[],
  calendar: ForecastCalendar,
): ActualMonth[] {
  const start = waterfloodMonthIndex(calendar.start);
  if (start === null) throw new ForecastScoreError('calendar start not a month');
  const rows = new Map<string, ProductionOutcome>();
  for (const p of production) rows.set(`${p.month} ${p.well}`, p);
  return Array.from({ length: calendar.months }, (_, i) => {
    const month = waterfloodMonthOf(start + i);
    let oil: number | null = 0;
    let water: number | null = 0;
    let missing: ActualMissing | null = null;
    const bases = new Set<WaterBasis>();
    for (const well of group) {
      const p = rows.get(`${month} ${well}`);
      if (!p) {
        missing ??= 'not_reported';
        continue;
      }
      if (p.provisional) missing ??= 'provisional';
      if (p.oil.thousandths === null) missing ??= 'unknown';
      bases.add(p.waterBasis);
      oil = oil === null || p.oil.thousandths === null ? null : oil + p.oil.thousandths;
      water = water === null || p.water.thousandths === null ? null : water + p.water.thousandths;
    }
    if (missing !== null) return { month, oil: null, water: null, waterBasis: null, missing };
    const basis = bases.size === 1 ? ([...bases][0] ?? null) : null;
    return {
      month,
      oil: oil === null ? null : oil / 1000,
      water: water === null || basis === null ? null : water / 1000,
      waterBasis: water === null ? null : basis,
      missing: null,
    };
  });
}

export type ResponseEvent =
  { status: 'event'; index: number } | { status: 'none' } | { status: 'indeterminate' };

/**
 * The response event in a series against a threshold per month, searched from index `from` (the
 * first injection; nothing before it counts): the first index i at which
 * `RESPONSE_RUN` values in a row are known and above their thresholds, and at which no earlier run
 * could have started (an earlier run with unknown months and no known month at or below its
 * threshold leaves the event indeterminate). `none` only when every possible run has a known month
 * at or below its threshold.
 */
export function responseEvent(
  values: readonly (number | null)[],
  thresholds: readonly number[],
  from = 0,
): ResponseEvent {
  if (values.length !== thresholds.length)
    throw new ForecastScoreError('values and thresholds differ in length');
  for (let i = Math.max(0, from); i + RESPONSE_RUN <= values.length; i++) {
    let known = true;
    let ruledOut = false;
    for (let j = i; j < i + RESPONSE_RUN; j++) {
      const v = values[j];
      if (v === null || v === undefined) known = false;
      else if (!(v > (thresholds[j] ?? Infinity))) ruledOut = true;
    }
    if (ruledOut) continue;
    return known ? { status: 'event', index: i } : { status: 'indeterminate' };
  }
  return { status: 'none' };
}

/** The interval score of one value against [lower, upper], the central 1 − α interval. */
export function intervalScore(lower: number, upper: number, y: number, alpha = INTERVAL_ALPHA) {
  return (
    upper -
    lower +
    (y < lower ? (2 / alpha) * (lower - y) : 0) +
    (y > upper ? (2 / alpha) * (y - upper) : 0)
  );
}

export interface HorizonScore {
  horizon: number;
  observedMonths: number;
  unobservedMonths: number;
  /** Only when every month to the horizon was observed. */
  cumulative: {
    forecast: number;
    actual: number;
    error: number;
    /** |error| ÷ actual; null when the actual is zero. */
    absolutePercentError: number | null;
    inside: boolean;
    intervalScore: number;
  } | null;
  /** Otherwise, the observed months only, labelled. */
  subtotal: { label: typeof SUBTOTAL_LABEL; forecast: number; actual: number } | null;
  oil: MonthlyScore | null;
  water: MonthlyScore | null;
}

export interface MonthlyScore {
  months: number;
  meanAbsoluteError: number;
  /** Mean of forecast − actual. */
  bias: number;
  inside: number;
  meanIntervalScore: number;
}

export type TimingScore =
  | { status: 'error_months'; predictedLag: number; actualLag: number; error: number }
  | { status: 'missed' }
  | { status: 'false_alarm' }
  | { status: 'correct_none' }
  | { status: 'not_scored'; reason: 'not_predicted' | 'indeterminate' | 'no_first_injection' };

export interface MethodScore {
  method: string;
  version: string;
  horizons: HorizonScore[];
  timing: TimingScore;
}

export interface ScoreResult {
  terms: ForecastTerms;
  observed: { month: WaterfloodMonth; observed: boolean; missing: ActualMissing | null }[];
  actualEvent:
    | { status: 'event'; index: number; month: WaterfloodMonth }
    | { status: 'none' }
    | { status: 'indeterminate' }
    | { status: 'no_first_injection' };
  methods: MethodScore[];
  /** Each method's errors less M1's, per horizon; null where either is not given. */
  pairedWithM1: {
    method: string;
    horizon: number;
    absoluteCumulativeError: number | null;
    meanAbsoluteError: number | null;
  }[];
}

const termsKey = (t: ForecastTerms) =>
  JSON.stringify([
    t.caseId,
    t.sealDigest,
    t.decisionDate,
    [...t.group].sort(),
    t.calendar.start,
    t.calendar.months,
    t.phase,
    t.scenario,
  ]);

function monthly(pairs: { band: ForecastBand; y: number }[]): MonthlyScore | null {
  if (pairs.length === 0) return null;
  let abs = 0;
  let signed = 0;
  let inside = 0;
  let is = 0;
  for (const { band, y } of pairs) {
    abs += Math.abs(band.q50 - y);
    signed += band.q50 - y;
    if (band.q10 <= y && y <= band.q90) inside++;
    is += intervalScore(band.q10, band.q90, y);
  }
  const n = pairs.length;
  return {
    months: n,
    meanAbsoluteError: abs / n,
    bias: signed / n,
    inside,
    meanIntervalScore: is / n,
  };
}

/**
 * Scores frozen forecasts against the actual months. Refuses forecasts whose terms differ, a
 * forecast whose months are not the calendar's, actual months that are not the calendar's, and a
 * set with no M1 (the response event's threshold and the pairing need it).
 */
export function scoreForecasts(
  forecasts: readonly ScorableForecast[],
  actuals: readonly ActualMonth[],
  actualFirstInjection: WaterfloodMonth | null,
): ScoreResult {
  const first = forecasts[0];
  if (!first) throw new ForecastScoreError('no forecast');
  const key = termsKey(first.terms);
  const start = waterfloodMonthIndex(first.terms.calendar.start);
  if (start === null) throw new ForecastScoreError('calendar start not a month');
  const n = first.terms.calendar.months;
  const calendarMonths = Array.from({ length: n }, (_, i) => waterfloodMonthOf(start + i));
  const methods = new Set<string>();
  for (const f of forecasts) {
    if (termsKey(f.terms) !== key) throw new ForecastScoreError('forecasts on different terms');
    if (methods.has(f.method)) throw new ForecastScoreError('a method given twice');
    methods.add(f.method);
    if (
      f.monthly &&
      (f.months.length !== n || f.months.some((m, i) => m.month !== calendarMonths[i]))
    )
      throw new ForecastScoreError('a forecast’s months are not the calendar’s');
  }
  if (actuals.length !== n || actuals.some((a, i) => a.month !== calendarMonths[i]))
    throw new ForecastScoreError('the actual months are not the calendar’s');
  const m1 = forecasts.find((f) => f.method === 'M1');
  if (!m1?.monthly) throw new ForecastScoreError('no M1 to measure against');

  const injectedFrom =
    actualFirstInjection === null ? null : waterfloodMonthIndex(actualFirstInjection);
  const event: ResponseEvent | { status: 'no_first_injection' } =
    injectedFrom === null
      ? { status: 'no_first_injection' }
      : responseEvent(
          actuals.map((a) => a.oil),
          m1.months.map((m) => m.oil.q90),
          injectedFrom - start,
        );
  const actualEvent =
    event.status === 'event' ? { ...event, month: calendarMonths[event.index] ?? '' } : event;
  const lag = (month: WaterfloodMonth, from: WaterfloodMonth | null) => {
    const a = waterfloodMonthIndex(month);
    const b = from === null ? null : waterfloodMonthIndex(from);
    return a === null || b === null ? null : a - b;
  };

  const horizons = FORECAST_HORIZONS.filter((h) => h <= n);
  const scored: MethodScore[] = forecasts.map((f) => {
    const hs = horizons.map((h): HorizonScore => {
      const within = actuals.slice(0, h);
      const observed = within.filter((a) => a.oil !== null).length;
      const cum = f.cumulative.find((c) => c.horizon === h);
      let cumulative: HorizonScore['cumulative'] = null;
      let subtotal: HorizonScore['subtotal'] = null;
      if (f.monthly || cum) {
        if (observed === h && cum) {
          const actual = within.reduce((s, a) => s + (a.oil ?? 0), 0);
          const error = cum.oil.q50 - actual;
          cumulative = {
            forecast: cum.oil.q50,
            actual,
            error,
            absolutePercentError: actual === 0 ? null : Math.abs(error) / actual,
            inside: cum.oil.q10 <= actual && actual <= cum.oil.q90,
            intervalScore: intervalScore(cum.oil.q10, cum.oil.q90, actual),
          };
        } else if (f.monthly && observed > 0) {
          let forecast = 0;
          let actual = 0;
          within.forEach((a, i) => {
            if (a.oil === null) return;
            forecast += f.months[i]?.oil.q50 ?? 0;
            actual += a.oil;
          });
          subtotal = { label: SUBTOTAL_LABEL, forecast, actual };
        }
      }
      const oilPairs: { band: ForecastBand; y: number }[] = [];
      const waterPairs: { band: ForecastBand; y: number }[] = [];
      if (f.monthly)
        within.forEach((a, i) => {
          const m = f.months[i];
          if (!m || a.oil === null) return;
          oilPairs.push({ band: m.oil, y: a.oil });
          if (m.water && a.water !== null && f.waterBasis !== null && f.waterBasis === a.waterBasis)
            waterPairs.push({ band: m.water, y: a.water });
        });
      return {
        horizon: h,
        observedMonths: observed,
        unobservedMonths: h - observed,
        cumulative,
        subtotal,
        oil: monthly(oilPairs),
        water: monthly(waterPairs),
      };
    });

    let timing: TimingScore;
    if (f.response.status === 'not_predicted')
      timing = { status: 'not_scored', reason: 'not_predicted' };
    else if (event.status === 'no_first_injection')
      timing = { status: 'not_scored', reason: 'no_first_injection' };
    else if (event.status === 'indeterminate')
      timing = { status: 'not_scored', reason: 'indeterminate' };
    else if (f.response.status === 'none')
      timing = event.status === 'none' ? { status: 'correct_none' } : { status: 'missed' };
    else if (event.status === 'none') timing = { status: 'false_alarm' };
    else {
      const predictedLag = lag(f.response.month, f.firstInjection);
      const actualLag = lag(calendarMonths[event.index] ?? '', actualFirstInjection);
      timing =
        predictedLag === null || actualLag === null
          ? { status: 'not_scored', reason: 'no_first_injection' }
          : { status: 'error_months', predictedLag, actualLag, error: predictedLag - actualLag };
    }
    return { method: f.method, version: f.version, horizons: hs, timing };
  });

  const m1Score = scored.find((s) => s.method === 'M1');
  const pairedWithM1 = scored
    .filter((s) => s.method !== 'M1')
    .flatMap((s) =>
      s.horizons.map((h) => {
        const base = m1Score?.horizons.find((b) => b.horizon === h.horizon);
        return {
          method: s.method,
          horizon: h.horizon,
          absoluteCumulativeError:
            h.cumulative && base?.cumulative
              ? Math.abs(h.cumulative.error) - Math.abs(base.cumulative.error)
              : null,
          meanAbsoluteError:
            h.oil && base?.oil ? h.oil.meanAbsoluteError - base.oil.meanAbsoluteError : null,
        };
      }),
    );

  return {
    terms: first.terms,
    observed: actuals.map((a) => ({
      month: a.month,
      observed: a.oil !== null,
      missing: a.missing,
    })),
    actualEvent,
    methods: scored,
    pairedWithM1,
  };
}

/**
 * The predicted response event of a forecast: the same rule applied to its median oil against
 * M1's 90th percentile, both frozen, from its own plan's first injection; with no injection
 * planned it predicts none. `not_predicted` for M1 itself.
 */
export function predictedResponse(
  method: string,
  months: readonly { month: WaterfloodMonth; oil: ForecastBand }[],
  m1: readonly { month: WaterfloodMonth; oil: ForecastBand }[],
  firstInjection: WaterfloodMonth | null,
): PredictedResponse {
  if (method === 'M1') return { status: 'not_predicted' };
  if (months.length !== m1.length || months.some((m, i) => m.month !== m1[i]?.month))
    throw new ForecastScoreError('a forecast’s months are not M1’s');
  const from = firstInjection === null ? null : waterfloodMonthIndex(firstInjection);
  const start = months[0] ? waterfloodMonthIndex(months[0].month) : null;
  if (from === null || start === null) return { status: 'none' };
  const e = responseEvent(
    months.map((m) => m.oil.q50),
    m1.map((m) => m.oil.q90),
    from - start,
  );
  if (e.status === 'event') return { status: 'event', month: months[e.index]?.month ?? '' };
  return { status: 'none' };
}
