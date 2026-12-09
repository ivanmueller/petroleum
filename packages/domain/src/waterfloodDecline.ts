/**
 * The waterflood analysis's baselines (F-523-1): decline fits on the months before injection, the
 * oil observed above them, the response lag, and that oil per m3 injected. Pure functions on the
 * contract of `waterflood.ts`; the owner's choices of 2026-12-09 are the constants below.
 *
 * - **One fixed group of wells** (F-523-1-D1-02) for every fit: the producers expected at the first
 *   month of injection with at least `MIN_USABLE_MONTHS` usable months in the 12 months before it,
 *   leaving out any well with an intervention, or a span as an injector, from 36 months before the
 *   first injection onward (F-523-1-D1-01). Every other producer is reported apart with its reason.
 * - **Months as volumes** (F-523-1-D1-05): time is counted in days from the first day of a window's
 *   first month; each month's observed average rate is compared with the model's average over that
 *   same month, and a baseline month is the model integrated over it.
 * - **A month is summed** only when every well of the group has known oil, the month is not excluded
 *   and no row of the month is provisional. Oil per m3 injected needs every expected injector known in every summed
 *   month (F-523-1-D1-04).
 *
 * Oil above a baseline is observed, never shown to be caused by injection; the label says so.
 */

import {
  checkWaterfloodInput,
  waterfloodExactSum,
  waterfloodMonthOf,
  waterfloodRowKey,
  type WaterfloodChecked,
  type WaterfloodCumulative,
  type WaterfloodInput,
  type WaterfloodMonth,
} from './waterflood';

/** The windows of months before the first injection that each baseline is fitted on. */
export const BASELINE_WINDOWS = [12, 24, 36] as const;
/** The window that decides which wells are in the group. */
export const COHORT_WINDOW = 12;
/** Fewer usable months than this in the 12-month window leaves a well out of the group. */
export const MIN_USABLE_MONTHS = 6;
/** An intervention or an injector span from this many months before first injection leaves a well out. */
export const INTERVENTION_LOOKBACK = 36;
/** Hyperbolic exponents tried: 0.05 to 1.00 by 0.05. */
export const HYPERBOLIC_B = Array.from({ length: 20 }, (_, i) => (i + 1) / 20);
/** The largest nominal decline searched, per year. */
export const MAX_DECLINE_PER_YEAR = 5;
/** Months in a row above the highest baseline that mark the response. */
export const LAG_RUN = 3;
/** The lags, in months, of the descriptive correlation. */
export const CORRELATION_LAGS = 24;

/**
 * How far above the highest baseline a month must be to count towards the lag: half a thousandth
 * of a m3, the input's own precision, or a billionth of the month's volume where that is larger,
 * so floating-point rounding of a baseline, at any size the contract accepts (doubles keep about
 * 16 digits), never reads as a response (F-523-1-R1-01).
 */
export const ABOVE_BY = 0.0005;
export const ABOVE_BY_RELATIVE = 1e-9;

export const INCREMENTAL_LABEL =
  'Oil observed above a pre-injection decline baseline; not shown to be caused by injection';
export const CORRELATION_LABEL =
  'Descriptive correlation of monthly injected water with oil above the central baseline; not causal';

const DAYS_PER_YEAR = 365.25;
const MAX_D = MAX_DECLINE_PER_YEAR / DAYS_PER_YEAR;
const GRID = 200;
const GOLDEN_STEPS = 80;
const MS_PER_DAY = 86_400_000;

export type WaterfloodModel = 'exponential' | 'hyperbolic';

/** One well's fit for one window and model. Rates in m3 a day. */
export interface WaterfloodFit {
  well: string;
  window: (typeof BASELINE_WINDOWS)[number];
  model: WaterfloodModel;
  /** The rate at the window's start, m3/d. */
  qi: number;
  /** The nominal decline at the window's start, per year. */
  declinePerYear: number;
  /** Null for the exponential. */
  b: number | null;
  /** Sum of squared residuals of ln(rate). */
  sse: number;
  usableMonths: number;
  /** Months of the window not used: not expected, oil unknown, oil zero, excluded. */
  unused: { notExpected: number; unknown: number; zero: number; excluded: number };
  declineAtBound: boolean;
  bAtBound: boolean;
}

export type WaterfloodOutsideReason =
  | 'intervention_from_lookback'
  | 'injector_from_lookback'
  | 'not_producing_at_first_injection'
  | 'too_few_months';

/** A producer outside the baseline group, with its oil from the first injection, reported apart. */
export interface WaterfloodOutsideBaseline {
  well: string;
  reason: WaterfloodOutsideReason;
  oilFromFirstInjection: WaterfloodCumulative;
}

export type WaterfloodNotSummed =
  | 'no_baseline_wells'
  | 'excluded'
  | 'provisional'
  | 'group_well_not_expected'
  | 'group_oil_unknown';

/** One month from the first injection on. Volumes in m3; `estimates` order throughout. */
export interface WaterfloodIncrementalMonth {
  month: WaterfloodMonth;
  /** Why the month is not summed, or null when it is. */
  notSummed: WaterfloodNotSummed | null;
  /** The group's oil, thousandths, when every well of it is known. */
  actualThousandths: number | null;
  baseline: number[];
  incremental: number[] | null;
  low: number | null;
  central: number | null;
  high: number | null;
}

export interface WaterfloodBaselineResult {
  label: typeof INCREMENTAL_LABEL;
  group: string[];
  outside: WaterfloodOutsideBaseline[];
  estimates: {
    window: (typeof BASELINE_WINDOWS)[number];
    model: WaterfloodModel;
    fits: WaterfloodFit[];
  }[];
  months: WaterfloodIncrementalMonth[];
  /** Per estimate: oil above the baseline over the summed months, m3. */
  cumulativeIncremental: number[];
  summedMonths: number;
  notSummed: Record<WaterfloodNotSummed, number>;
  /** The first month of `LAG_RUN` months in a row, all summed, above the highest baseline. */
  lag: { month: WaterfloodMonth; monthsFromFirstInjection: number } | null;
  correlation: {
    label: typeof CORRELATION_LABEL;
    lags: { lag: number; r: number | null; pairs: number }[];
  };
  /** Oil above each baseline per m3 injected over the summed months; null unless every injector is known. */
  perInjected: {
    perEstimate: (number | null)[] | null;
    injectedThousandths: number | null;
    incompleteInjectionMonths: WaterfloodMonth[];
  };
}

const startDay = (month: number) => Date.UTC(Math.floor(month / 12), month % 12, 1) / MS_PER_DAY;

/**
 * The model's volume from day d0 to day d1, per unit of qi: the exact integral of the rate.
 * Exponential when b is null.
 */
export function waterfloodModelVolume(d: number, b: number | null, d0: number, d1: number): number {
  if (d === 0) return d1 - d0;
  if (b === null) return (Math.exp(-d * d0) * -Math.expm1(-d * (d1 - d0))) / d;
  if (b === 1) return (Math.log1p(d * d1) - Math.log1p(d * d0)) / d;
  const p = (b - 1) / b;
  return (Math.pow(1 + b * d * d1, p) - Math.pow(1 + b * d * d0, p)) / ((b - 1) * d);
}

interface Observation {
  /** Day offsets of the month from the window's start. */
  d0: number;
  d1: number;
  lnRate: number;
}

/** The least-squares fit of ln(rate) for a fixed b and D: ln qi in closed form, and the SSE. */
function fitFixed(obs: readonly Observation[], d: number, b: number | null) {
  const lnG = obs.map((o) => Math.log(waterfloodModelVolume(d, b, o.d0, o.d1) / (o.d1 - o.d0)));
  let lnQi = 0;
  obs.forEach((o, i) => (lnQi += o.lnRate - (lnG[i] ?? 0)));
  lnQi /= obs.length;
  let sse = 0;
  obs.forEach((o, i) => {
    const r = o.lnRate - lnQi - (lnG[i] ?? 0);
    sse += r * r;
  });
  return { lnQi, sse };
}

/** D searched on a fixed grid, then refined by a fixed number of golden-section steps. */
function fitDecline(obs: readonly Observation[], b: number | null) {
  let best = 0;
  let bestSse = Infinity;
  for (let i = 0; i <= GRID; i++) {
    const { sse } = fitFixed(obs, (MAX_D * i) / GRID, b);
    if (sse < bestSse) {
      bestSse = sse;
      best = i;
    }
  }
  let lo = (MAX_D * Math.max(0, best - 1)) / GRID;
  let hi = (MAX_D * Math.min(GRID, best + 1)) / GRID;
  const phi = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - phi * (hi - lo);
  let x2 = lo + phi * (hi - lo);
  let f1 = fitFixed(obs, x1, b).sse;
  let f2 = fitFixed(obs, x2, b).sse;
  for (let i = 0; i < GOLDEN_STEPS; i++) {
    if (f1 <= f2) {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - phi * (hi - lo);
      f1 = fitFixed(obs, x1, b).sse;
    } else {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + phi * (hi - lo);
      f2 = fitFixed(obs, x2, b).sse;
    }
  }
  let d = (lo + hi) / 2;
  let fit = fitFixed(obs, d, b);
  // The grid's own best point stands when the refinement did no better (a bound, for one).
  const gridD = (MAX_D * best) / GRID;
  if (bestSse < fit.sse) {
    d = gridD;
    fit = fitFixed(obs, d, b);
  }
  return { d, ...fit };
}

const median = (values: readonly number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length / 2;
  return s.length % 2 === 1 ? (s[Math.floor(mid)] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
};

function pearson(pairs: readonly [number, number][]): number | null {
  if (pairs.length < 3) return null;
  const n = pairs.length;
  let mx = 0;
  let my = 0;
  for (const [x, y] of pairs) {
    mx += x;
    my += y;
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of pairs) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  // A series that does not vary (within rounding of its own size) gives no correlation.
  const flat = (ss: number, m: number) => ss <= 1e-18 * n * (m * m + 1);
  return flat(sxx, mx) || flat(syy, my) ? null : sxy / Math.sqrt(sxx * syy);
}

const producerAt = (c: WaterfloodChecked, well: string, month: number) =>
  c.byWell.get(well)?.some((s) => s.role === 'producer' && s.first <= month && month <= s.last) ??
  false;

/** Some row of the month, any well's, is provisional: the same rule as `waterfloodSeries` (F-523-1-R1-03). */
const provisionalMonth = (c: WaterfloodChecked, month: number) =>
  [...c.byWell.keys()].some((w) => c.rows.get(waterfloodRowKey(w, month))?.provisional === true);

const isExcluded = (c: WaterfloodChecked, month: number) =>
  c.excluded.some((e) => e.first <= month && month <= e.last);

/** A usable month for a fit: expected as a producer, oil known and above zero, not excluded. */
function usable(c: WaterfloodChecked, well: string, month: number) {
  if (!producerAt(c, well, month)) return 'notExpected' as const;
  if (isExcluded(c, month)) return 'excluded' as const;
  const oil = c.rows.get(waterfloodRowKey(well, month))?.oil;
  if (oil?.thousandths == null) return 'unknown' as const;
  if (oil.thousandths === 0) return 'zero' as const;
  return oil.thousandths;
}

/**
 * The fixed group of wells for fits anchored at `anchor` (the first month after the fit windows):
 * the producers expected at `producingAt` with enough usable months in the `COHORT_WINDOW` months
 * before the anchor, leaving out any well with an intervention, or a span as an injector, from
 * `INTERVENTION_LOOKBACK` months before the anchor onward. Every other producer is returned apart
 * with its reason. `waterfloodBaseline` anchors at the first injection; a forecast (F-534) at the
 * month after its cutoff.
 */
export function waterfloodBaselineGroup(
  c: WaterfloodChecked,
  anchor: number,
  producingAt: number,
): { group: string[]; outside: { well: string; reason: WaterfloodOutsideReason }[] } {
  const producers = [...c.byWell.entries()]
    .filter(([, spans]) => spans.some((s) => s.role === 'producer'))
    .map(([well]) => well)
    .sort();
  const group: string[] = [];
  const outside: { well: string; reason: WaterfloodOutsideReason }[] = [];
  for (const well of producers) {
    const from = anchor - INTERVENTION_LOOKBACK;
    let reason: WaterfloodOutsideReason | null = null;
    if (c.interventions.some((v) => v.well === well && v.month >= from)) {
      reason = 'intervention_from_lookback';
    } else if (c.byWell.get(well)?.some((s) => s.role === 'injector' && s.last >= from)) {
      reason = 'injector_from_lookback';
    } else if (!producerAt(c, well, producingAt)) {
      reason = 'not_producing_at_first_injection';
    } else {
      let n = 0;
      for (let m = anchor - COHORT_WINDOW; m < anchor; m++)
        if (typeof usable(c, well, m) === 'number') n++;
      if (n < MIN_USABLE_MONTHS) reason = 'too_few_months';
    }
    if (reason === null) group.push(well);
    else outside.push({ well, reason });
  }
  return { group, outside };
}

/** Each window and model's fits of the group's wells, on the months before `anchor`. */
export function waterfloodFits(
  c: WaterfloodChecked,
  group: readonly string[],
  anchor: number,
): WaterfloodBaselineResult['estimates'] {
  const estimates: WaterfloodBaselineResult['estimates'] = [];
  for (const window of BASELINE_WINDOWS) {
    const origin = startDay(anchor - window);
    for (const model of ['exponential', 'hyperbolic'] as const) {
      const fits = group.map((well): WaterfloodFit => {
        const unused = { notExpected: 0, unknown: 0, zero: 0, excluded: 0 };
        const obs: Observation[] = [];
        for (let m = anchor - window; m < anchor; m++) {
          const u = usable(c, well, m);
          if (typeof u !== 'number') {
            unused[u]++;
            continue;
          }
          const d0 = startDay(m) - origin;
          const d1 = startDay(m + 1) - origin;
          obs.push({ d0, d1, lnRate: Math.log(u / 1000 / (d1 - d0)) });
        }
        const tried = model === 'exponential' ? [null] : HYPERBOLIC_B;
        let best: { b: number | null; d: number; lnQi: number; sse: number } | null = null;
        for (const b of tried) {
          const f = fitDecline(obs, b);
          if (best === null || f.sse < best.sse) best = { b, ...f };
        }
        const f = best ?? { b: null, d: 0, lnQi: 0, sse: 0 };
        return {
          well,
          window,
          model,
          qi: Math.exp(f.lnQi),
          declinePerYear: f.d * DAYS_PER_YEAR,
          b: f.b,
          sse: f.sse,
          usableMonths: obs.length,
          unused,
          declineAtBound: f.d <= MAX_D * 1e-9 || f.d >= MAX_D * (1 - 1e-9),
          bAtBound: f.b !== null && (f.b === HYPERBOLIC_B[0] || f.b === HYPERBOLIC_B.at(-1)),
        };
      });
      estimates.push({ window, model, fits });
    }
  }
  return estimates;
}

/** One estimate's volume for month `m`, m3: the group's fits integrated over the month. */
export function waterfloodEstimateVolume(
  estimate: WaterfloodBaselineResult['estimates'][number],
  anchor: number,
  m: number,
): number {
  const origin = startDay(anchor - estimate.window);
  const d0 = startDay(m) - origin;
  const d1 = startDay(m + 1) - origin;
  return estimate.fits.reduce(
    (sum, f) => sum + f.qi * waterfloodModelVolume(f.declinePerYear / DAYS_PER_YEAR, f.b, d0, d1),
    0,
  );
}

/**
 * The baselines, the oil above them, the lag and the oil per m3 injected, for one group of wells.
 * Refuses the input as `waterfloodSeries` does.
 */
export function waterfloodBaseline(input: WaterfloodInput): WaterfloodBaselineResult {
  const c = checkWaterfloodInput(input);
  const fi = c.firstInjection;
  const last = c.months.at(-1) ?? fi;
  const { group, outside: outsideReasons } = waterfloodBaselineGroup(c, fi, fi);

  const outside = outsideReasons.map(({ well, reason }) => {
    let thousandths = 0;
    let incompleteMonths = 0;
    for (let m = fi; m <= last; m++) {
      if (!producerAt(c, well, m)) continue;
      const oil = c.rows.get(waterfloodRowKey(well, m))?.oil.thousandths ?? null;
      if (oil === null) incompleteMonths++;
      else thousandths = waterfloodExactSum(thousandths, oil);
    }
    return {
      well,
      reason,
      oilFromFirstInjection: { thousandths, incompleteMonths, complete: incompleteMonths === 0 },
    };
  });

  const estimates = waterfloodFits(c, group, fi);

  const notSummed: Record<WaterfloodNotSummed, number> = {
    no_baseline_wells: 0,
    excluded: 0,
    provisional: 0,
    group_well_not_expected: 0,
    group_oil_unknown: 0,
  };
  const cumulativeIncremental = estimates.map(() => 0);
  const months: WaterfloodIncrementalMonth[] = [];
  for (let m = fi; m <= last; m++) {
    const baseline = estimates.map((e) => waterfloodEstimateVolume(e, fi, m));
    let reason: WaterfloodNotSummed | null = null;
    let actual: number | null = 0;
    if (group.length === 0) reason = 'no_baseline_wells';
    else if (isExcluded(c, m)) reason = 'excluded';
    else if (provisionalMonth(c, m)) reason = 'provisional';
    else if (group.some((w) => !producerAt(c, w, m))) reason = 'group_well_not_expected';
    for (const w of group) {
      const oil = producerAt(c, w, m) ? c.rows.get(waterfloodRowKey(w, m))?.oil.thousandths : null;
      if (oil == null) {
        actual = null;
        break;
      }
      actual = waterfloodExactSum(actual, oil);
    }
    if (group.length === 0) actual = null;
    if (reason === null && actual === null) reason = 'group_oil_unknown';
    const incremental =
      reason === null && actual !== null ? baseline.map((b) => actual / 1000 - b) : null;
    if (reason !== null) notSummed[reason]++;
    else
      incremental?.forEach(
        (v, i) => (cumulativeIncremental[i] = (cumulativeIncremental[i] ?? 0) + v),
      );
    months.push({
      month: waterfloodMonthOf(m),
      notSummed: reason,
      actualThousandths: actual,
      baseline,
      incremental,
      low: incremental ? Math.min(...incremental) : null,
      central: incremental ? median(incremental) : null,
      high: incremental ? Math.max(...incremental) : null,
    });
  }

  let lag: WaterfloodBaselineResult['lag'] = null;
  let run = 0;
  for (const [i, mo] of months.entries()) {
    const above =
      mo.notSummed === null &&
      mo.actualThousandths !== null &&
      mo.actualThousandths / 1000 - Math.max(...mo.baseline) >
        Math.max(ABOVE_BY, (ABOVE_BY_RELATIVE * mo.actualThousandths) / 1000);
    run = above ? run + 1 : 0;
    if (run === LAG_RUN) {
      const start = i - LAG_RUN + 1;
      lag = { month: months[start]?.month ?? mo.month, monthsFromFirstInjection: start };
      break;
    }
  }

  // Each month's group injection, in m3, when every expected injector is known.
  const injected = new Map<number, number | null>();
  for (const m of c.months) {
    let sum: number | null = 0;
    for (const [well, spans] of c.byWell) {
      if (!spans.some((s) => s.role === 'injector' && s.first <= m && m <= s.last)) continue;
      const v = c.rows.get(waterfloodRowKey(well, m))?.injectedWater.thousandths;
      if (v == null) {
        sum = null;
        break;
      }
      sum = waterfloodExactSum(sum, v);
    }
    injected.set(m, sum);
  }

  const lags: WaterfloodBaselineResult['correlation']['lags'] = [];
  for (let lagMonths = 0; lagMonths <= CORRELATION_LAGS; lagMonths++) {
    const pairs: [number, number][] = [];
    months.forEach((mo, i) => {
      const x = injected.get(fi + i - lagMonths);
      if (mo.central !== null && x != null) pairs.push([x / 1000, mo.central]);
    });
    lags.push({ lag: lagMonths, r: pearson(pairs), pairs: pairs.length });
  }

  let injectedThousandths: number | null = 0;
  const incompleteInjectionMonths: WaterfloodMonth[] = [];
  months.forEach((mo, i) => {
    if (mo.notSummed !== null) return;
    const v = injected.get(fi + i);
    if (v == null) incompleteInjectionMonths.push(mo.month);
    else if (injectedThousandths !== null)
      injectedThousandths = waterfloodExactSum(injectedThousandths, v);
  });
  if (incompleteInjectionMonths.length > 0) injectedThousandths = null;
  const summedMonths = months.filter((mo) => mo.notSummed === null).length;

  return {
    label: INCREMENTAL_LABEL,
    group,
    outside,
    estimates,
    months,
    cumulativeIncremental,
    summedMonths,
    notSummed,
    lag,
    correlation: { label: CORRELATION_LABEL, lags },
    perInjected: {
      perEstimate:
        injectedThousandths === null || summedMonths === 0
          ? null
          : cumulativeIncremental.map((v) =>
              injectedThousandths === null || injectedThousandths === 0
                ? null
                : v / (injectedThousandths / 1000),
            ),
      injectedThousandths,
      incompleteInjectionMonths,
    },
  };
}
