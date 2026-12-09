/**
 * The forecast harness's quantitative method, M2 (F-534-1; F-534-D1-05): M1, plus the month the
 * voidage left by production is refilled under an injection plan, as a material-balance
 * constraint, and an oil response only where the case states its size with a source. Pure.
 *
 * **Every input's provenance** (F-534-D1-05, F-534-R1-01): every cited value, the stated gas-oil
 * ratio, a stated or scenario injection plan and a stated response name, as their source, the ID of
 * a dated fact of the case file that the seal admitted, dated on or before D; anything else is
 * refused, so a schedule or a property from a later document cannot enter a forecast.
 *
 * **One reservoir scope** (F-534-R1-04): the starting deficit counts every well of the case, so
 * every producer still producing at the cutoff must be in M1's group, whose projection is the only
 * future withdrawal; otherwise the timing is unavailable.
 *
 * - The starting deficit comes from the sealed history only: every month from the first expected
 *   one to the cutoff, oil, gas, water and injection, all wells of the case. A month with any
 *   volume unknown makes the timing unavailable (never counted as zero).
 * - Formation volume factors and the solution gas-oil ratio are constants, each cited. A missing
 *   one makes the timing unavailable.
 * - Withdrawals after the cutoff come only from the frozen M1 (its median oil and water, the lead
 *   months included) and a named gas assumption: a stated gas-oil ratio, cited, or the sealed
 *   history's last 12 months (ratio of sums over complete months).
 * - Injection after the cutoff comes only from the plan: stated (the application's schedule),
 *   scenario (named, cited) or actual (the conditional run's injection, period and volume only).
 *   The plan covers every month from the cutoff to the calendar's end; an unknown month stops the
 *   count there.
 *
 * Reservoir withdrawal of a month: oil × Bo + water × Bw + free gas × Bg, where free gas is the
 * produced gas less oil × Rs, never below zero (the method of F-531's deliverable 2). Injection:
 * water × Bw. Units: m3 for liquids, e3m3 for gas, rm3 for reservoir volumes; Bg in rm3 per e3m3.
 *
 * The fill-up month is a constraint and is reported apart; it is never the response event
 * (F-534-D1-07). The response's size is never derived from a recovery target (F-532): without a
 * stated range M2's oil is M1's.
 */

import {
  waterfloodMonthIndex,
  waterfloodMonthOf,
  waterfloodSeries,
  type WaterfloodExclusion,
  type WaterfloodMonth,
  type WaterfloodSpan,
  type WaterfloodWellMonth,
} from './waterflood';
import { forecastDayIndex, type DatedFact, type ForecastDay } from './forecastSplit';
import {
  type ForecastBand,
  type ForecastBaselineResult,
  type ForecastMonthBand,
} from './forecastBaseline';

export const FORECAST_M2_VERSION = 'M2 voidage fill-up constraint with a stated response, v1';
export const FORECAST_M2_LABEL =
  'M1 plus a stated response range from the fill-up month; the response bands are added to M1’s, not a joint distribution';
export const PROVISIONAL_HISTORY_LABEL =
  'Preliminary: the history behind this deficit and fill-up month includes provisional months, subject to revision';
/** Months of history the `recent_history` gas assumption reads. */
export const RECENT_GAS_MONTHS = 12;

export interface CitedValue {
  value: number;
  /** The ID of the dated fact (document and page) it comes from. */
  source: string;
}

export interface VoidagePvt {
  /** Oil formation volume factor, rm3/m3. */
  bo: CitedValue | null;
  /** Solution gas-oil ratio, m3/m3. */
  rs: CitedValue | null;
  /** Gas formation volume factor, rm3 per e3m3. */
  bg: CitedValue | null;
  /** Water formation volume factor, rm3/m3, for produced and injected water. */
  bw: CitedValue | null;
}

export type GasAssumption =
  { kind: 'stated'; gasOilRatio: CitedValue } | { kind: 'recent_history' };

export interface InjectionPlan {
  kind: 'stated' | 'scenario' | 'actual';
  /** The plan's name, shown with the forecast. */
  label: string;
  /** The ID of the dated fact it comes from; for `actual`, the sealed outcome file's role. */
  source: string;
  /** m3 a month, null when unknown, from the month after the cutoff to the calendar's end. */
  months: { month: WaterfloodMonth; m3: number | null }[];
}

/** A stated response: m3 of oil a month above M1, from the fill-up month, with its source. */
export interface StatedResponse {
  low: number;
  mid: number;
  high: number;
  source: string;
}

export interface VoidageInput {
  decisionDate: ForecastDay;
  /** The case file's dated facts, as the seal admitted them. */
  facts: readonly DatedFact[];
  /** The sealed primary inputs: every well of the case, injectors included. */
  rows: readonly WaterfloodWellMonth[];
  spans: readonly WaterfloodSpan[];
  excluded: readonly WaterfloodExclusion[];
  baseline: ForecastBaselineResult;
  pvt: VoidagePvt;
  gas: GasAssumption | null;
  injection: InjectionPlan | null;
  response: StatedResponse | null;
}

export type VoidageUnavailable =
  | 'pvt_missing'
  | 'history_incomplete'
  | 'no_history'
  | 'gas_assumption_missing'
  | 'gas_history_incomplete'
  | 'injection_plan_missing'
  | 'water_not_forecast'
  | 'producers_outside_baseline';

export type FillUp =
  | { status: 'month'; month: WaterfloodMonth }
  | { status: 'filled_before_forecast' }
  | { status: 'not_within_horizon' }
  | { status: 'unknown_injection_month'; month: WaterfloodMonth }
  | { status: 'unavailable'; reasons: VoidageUnavailable[] };

export interface VoidageResult {
  method: 'M2';
  version: typeof FORECAST_M2_VERSION;
  label: typeof FORECAST_M2_LABEL;
  injection: {
    kind: InjectionPlan['kind'];
    label: string;
    firstMonth: WaterfloodMonth | null;
  } | null;
  /** rm3 of voidage at the cutoff; null when unavailable. */
  startingDeficit: number | null;
  historyIncompleteMonths: number;
  /**
   * Months of the history with a provisional row (F-534-BOT-02): the publisher's latest months,
   * subject to revision. When above zero the deficit and the timing rest on preliminary data, and
   * `PROVISIONAL_HISTORY_LABEL` is shown with them.
   */
  historyProvisionalMonths: number;
  gasOilRatio: { value: number; from: 'stated' | 'recent_history' } | null;
  fillUp: FillUp;
  response:
    | { status: 'stated'; source: string; fromMonth: WaterfloodMonth }
    | { status: 'not_forecastable'; reason: 'no_stated_range' | 'no_fill_up_in_horizon' };
  months: ForecastMonthBand[];
  cumulative: ForecastBaselineResult['cumulative'];
  /** Oil above M1's median, m3, per horizon: low, mid, high of the stated range. */
  incremental: { horizon: number; low: number; mid: number; high: number }[];
}

export class VoidageInputError extends Error {
  constructor(field: string, reason: string) {
    super(`${field}: ${reason}`);
  }
}

const cited = (v: CitedValue | null, positive: boolean) =>
  v !== null &&
  typeof v.value === 'number' &&
  Number.isFinite(v.value) &&
  (positive ? v.value > 0 : v.value >= 0) &&
  typeof v.source === 'string' &&
  v.source.trim() !== '';

const addBand = (b: ForecastBand, lo: number, mid: number, hi: number): ForecastBand => ({
  q10: b.q10 + lo,
  q50: b.q50 + mid,
  q90: b.q90 + hi,
});

/**
 * M2 for one case. Refuses (`VoidageInputError`) a cited value without a source, a source that is
 * not a fact dated on or before D, a plan whose
 * months do not cover the cutoff to the calendar's end, and a stated response with low > mid > high
 * out of order; a missing input is not refused but makes the timing unavailable.
 */
export function forecastVoidage(input: VoidageInput): VoidageResult {
  const m1 = input.baseline;
  const cutoff = waterfloodMonthIndex(m1.cutoff);
  const start = waterfloodMonthIndex(m1.calendar.start);
  if (cutoff === null || start === null) throw new VoidageInputError('baseline', 'not a month');
  const end = start + m1.calendar.months - 1;
  const d = forecastDayIndex(input.decisionDate);
  if (d === null) throw new VoidageInputError('decisionDate', 'not a day');
  const admitted = new Set<string>();
  input.facts.forEach((f, i) => {
    const day = forecastDayIndex(f.documentDate);
    if (day === null) throw new VoidageInputError(`facts[${String(i)}]`, 'document date not a day');
    if (day <= d) admitted.add(f.id);
  });
  const fromFact = (field: string, source: string) => {
    if (!admitted.has(source))
      throw new VoidageInputError(field, 'cites no fact dated on or before D');
  };
  for (const k of ['bo', 'rs', 'bg', 'bw'] as const) {
    const v = input.pvt[k];
    if (v !== null && !cited(v, k !== 'rs'))
      throw new VoidageInputError(`pvt.${k}`, 'not a cited value in range');
    if (v !== null) fromFact(`pvt.${k}`, v.source);
  }
  if (input.gas?.kind === 'stated' && !cited(input.gas.gasOilRatio, false))
    throw new VoidageInputError('gas', 'not a cited value in range');
  if (input.gas?.kind === 'stated') fromFact('gas', input.gas.gasOilRatio.source);
  const r = input.response;
  if (
    r !== null &&
    !(
      [r.low, r.mid, r.high].every((v) => Number.isFinite(v) && v >= 0) &&
      r.low <= r.mid &&
      r.mid <= r.high &&
      typeof r.source === 'string' &&
      r.source.trim() !== ''
    )
  )
    throw new VoidageInputError('response', 'not a cited range low ≤ mid ≤ high, each ≥ 0');
  if (r !== null) fromFact('response', r.source);
  const plan = input.injection;
  if (plan !== null) {
    if (plan.label.trim() === '' || plan.source.trim() === '')
      throw new VoidageInputError('injection', 'no label or source');
    if (plan.kind !== 'actual') fromFact('injection', plan.source);
    if (plan.months.length !== end - cutoff)
      throw new VoidageInputError('injection', 'does not cover the cutoff to the calendar’s end');
    plan.months.forEach((p, i) => {
      if (waterfloodMonthIndex(p.month) !== cutoff + 1 + i)
        throw new VoidageInputError('injection', 'months out of order or missing');
      if (p.m3 !== null && !(Number.isFinite(p.m3) && p.m3 >= 0))
        throw new VoidageInputError('injection', 'a volume below zero or not a number');
    });
  }

  for (const x of input.rows) {
    const m = waterfloodMonthIndex(x.month);
    if (m !== null && m > cutoff) throw new VoidageInputError('rows', 'a row after the cutoff');
  }

  const reasons: VoidageUnavailable[] = [];
  const { bo, rs, bg, bw } = input.pvt;
  if (!bo || !rs || !bg || !bw) reasons.push('pvt_missing');
  if (!plan) reasons.push('injection_plan_missing');
  if (m1.months[0]?.water === null) reasons.push('water_not_forecast');
  const inGroup = new Set(m1.group);
  if (
    input.spans.some(
      (s) =>
        s.role === 'producer' &&
        !inGroup.has(s.well) &&
        (waterfloodMonthIndex(s.first) ?? Infinity) <= cutoff &&
        (waterfloodMonthIndex(s.last) ?? -Infinity) >= cutoff,
    )
  )
    reasons.push('producers_outside_baseline');

  // The starting deficit, from the sealed history only.
  let deficit: number | null = null;
  let gor: VoidageResult['gasOilRatio'] = null;
  const series = input.rows.length
    ? waterfloodSeries({
        rows: input.rows,
        spans: input.spans,
        firstInjection: waterfloodMonthOf(
          Math.min(
            cutoff + 1,
            ...input.rows
              .filter((x) => (x.injectedWater.thousandths ?? 0) > 0)
              .map((x) => waterfloodMonthIndex(x.month) ?? cutoff + 1),
          ),
        ),
        excluded: input.excluded,
        interventions: [],
      }).group.filter((g) => (waterfloodMonthIndex(g.month) ?? Infinity) <= cutoff)
    : [];
  if (series.length === 0) reasons.push('no_history');
  const complete = (g: (typeof series)[number]) =>
    g.totals.oil.complete &&
    g.totals.gas.complete &&
    g.totals.water.complete &&
    g.totals.injectedWater.complete;
  const incomplete = series.filter((g) => !complete(g)).length;
  const provisionalMonths = series.filter((g) => g.provisional).length;
  if (incomplete > 0) reasons.push('history_incomplete');

  const withdrawal = (oil: number, gas: number, water: number) =>
    bo && rs && bg && bw
      ? oil * bo.value + water * bw.value + Math.max(0, gas - (oil * rs.value) / 1000) * bg.value
      : 0;
  if (bo && rs && bg && bw && series.length > 0 && incomplete === 0) {
    deficit = 0;
    for (const g of series) {
      deficit +=
        withdrawal(
          g.totals.oil.thousandths / 1000,
          g.totals.gas.thousandths / 1000,
          g.totals.water.thousandths / 1000,
        ) -
        (g.totals.injectedWater.thousandths / 1000) * bw.value;
    }
  }

  if (input.gas === null) reasons.push('gas_assumption_missing');
  else if (input.gas.kind === 'stated')
    gor = { value: input.gas.gasOilRatio.value, from: 'stated' };
  else {
    let oil = 0;
    let gas = 0;
    for (const g of series.slice(-RECENT_GAS_MONTHS)) {
      if (!g.totals.oil.complete || !g.totals.gas.complete) continue;
      oil += g.totals.oil.thousandths;
      gas += g.totals.gas.thousandths;
    }
    if (oil > 0) gor = { value: (gas * 1000) / oil, from: 'recent_history' };
    else reasons.push('gas_history_incomplete');
  }

  let fillUp: FillUp;
  if (reasons.length > 0 || deficit === null || gor === null || !plan || !bw) {
    fillUp = { status: 'unavailable', reasons: [...new Set(reasons)].sort() };
  } else if (deficit <= 0) {
    fillUp = { status: 'filled_before_forecast' };
  } else {
    const all = [...m1.lead, ...m1.months];
    let net = 0;
    fillUp = { status: 'not_within_horizon' };
    for (const [i, mo] of all.entries()) {
      const inj = plan.months[i]?.m3;
      if (inj === null || inj === undefined) {
        fillUp = { status: 'unknown_injection_month', month: mo.month };
        break;
      }
      const oil = mo.oil.q50;
      const water = mo.water?.q50 ?? 0;
      net += inj * bw.value - withdrawal(oil, (oil * gor.value) / 1000, water);
      if (net >= deficit) {
        fillUp = { status: 'month', month: mo.month };
        break;
      }
    }
  }

  const fillMonth = fillUp.status === 'month' ? (waterfloodMonthIndex(fillUp.month) ?? null) : null;
  const responseFrom =
    fillUp.status === 'filled_before_forecast'
      ? start
      : fillMonth !== null
        ? Math.max(fillMonth, start)
        : null;
  const responding = r !== null && responseFrom !== null && responseFrom <= end;
  const add = (m: number) => (responding && m >= responseFrom ? 1 : 0);

  const months = m1.months.map((mo, i) => {
    const k = add(start + i);
    // Water is M1's; its water cut no longer matches once a response is added, so it is not given.
    return {
      ...mo,
      oil: r && k ? addBand(mo.oil, r.low, r.mid, r.high) : mo.oil,
      waterCut: r && k ? null : mo.waterCut,
    };
  });
  const incremental = m1.cumulative.map((c) => {
    let n = 0;
    for (let m = start; m < start + c.horizon; m++) n += add(m);
    return {
      horizon: c.horizon,
      low: r ? r.low * n : 0,
      mid: r ? r.mid * n : 0,
      high: r ? r.high * n : 0,
    };
  });
  const cumulative = m1.cumulative.map((c, i) => {
    const inc = incremental[i];
    return {
      ...c,
      oil: inc ? addBand(c.oil, inc.low, inc.mid, inc.high) : c.oil,
    };
  });
  const firstInjection = plan?.months.find((p) => (p.m3 ?? 0) > 0)?.month ?? null;

  return {
    method: 'M2',
    version: FORECAST_M2_VERSION,
    label: FORECAST_M2_LABEL,
    injection: plan ? { kind: plan.kind, label: plan.label, firstMonth: firstInjection } : null,
    startingDeficit: deficit,
    historyIncompleteMonths: incomplete,
    historyProvisionalMonths: provisionalMonths,
    gasOilRatio: gor,
    fillUp,
    response:
      r === null
        ? { status: 'not_forecastable', reason: 'no_stated_range' }
        : responding
          ? { status: 'stated', source: r.source, fromMonth: waterfloodMonthOf(responseFrom) }
          : { status: 'not_forecastable', reason: 'no_fill_up_in_horizon' },
    months,
    cumulative,
    incremental,
  };
}
