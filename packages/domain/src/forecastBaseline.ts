/**
 * The forecast harness's decline baseline, M1 (F-534-1; F-534-D1-04): the oil and water of one
 * fixed group of producers if nothing is done, from a decision cutoff, over an explicit calendar of
 * months. Pure functions on the sealed inputs; the fits are F-523's (`waterfloodDecline.ts`), here
 * anchored at the month after the cutoff instead of at a first injection, so an application made
 * before any injection can be forecast.
 *
 * - **The group** is F-523's rule at the cutoff: the producers whose role as of D (the case's spans,
 *   none past the cutoff) is producer at the cutoff month, with `MIN_USABLE_MONTHS` usable months in
 *   the 12 before the anchor and no intervention or injector span from 36 months before it.
 * - **The range** comes from two sources. The ensemble: each window (12, 24, 36 months) × model
 *   (exponential, hyperbolic), six estimates. The residuals: each estimate's monthly log residuals of
 *   the group's oil in its window, centred, resampled in blocks of `BLOCK_MONTHS` along a path, with
 *   a seeded generator (`draws` paths per estimate). The fits are not refitted per path, so the
 *   range holds the month-to-month noise and the spread between estimates, not every parameter's
 *   uncertainty; the label says so. With fewer than two blocks of residuals an estimate has no noise.
 * - **Water** is the oil of each path times its window's water-oil ratio, ln(WOR) fitted as a
 *   straight line in time over the window's complete months; none when any window has fewer than
 *   `MIN_USABLE_MONTHS` such months. A known zero is an observation, never left out (F-534-BOT-01):
 *   a window whose complete months all have zero water forecasts zero water; a window with both
 *   zero and positive water months has no straight line in ln(WOR), so water is not forecast.
 * - **Quantiles** are the 10th, 50th and 90th percentiles of the paths (`q10` is the low value; in
 *   the industry's exceedance terms it is the P90). A cumulative's quantiles come from each path's
 *   own sum, never from the monthly bands (F-534-D1-06).
 *
 * The same inputs, calendar, draws and seed give the same result, to the bit.
 */

import {
  checkWaterfloodInput,
  waterfloodMonthIndex,
  waterfloodMonthOf,
  waterfloodRowKey,
  type WaterfloodChecked,
  type WaterfloodExclusion,
  type WaterfloodIntervention,
  type WaterfloodMonth,
  type WaterfloodSpan,
  type WaterfloodWellMonth,
} from './waterflood';
import {
  MIN_USABLE_MONTHS,
  waterfloodBaselineGroup,
  waterfloodEstimateVolume,
  waterfloodFits,
  type WaterfloodBaselineResult,
  type WaterfloodOutsideReason,
} from './waterfloodDecline';

export const FORECAST_M1_VERSION = 'M1 decline ensemble with residual paths, v1';
export const FORECAST_M1_LABEL =
  'Decline baseline, no intervention: six fits (12/24/36-month windows × exponential/hyperbolic) with resampled residuals; fits not refitted per path';
/** The horizons scored, in months, when the calendar reaches them. */
export const FORECAST_HORIZONS = [12, 24, 36, 60, 120] as const;
/** Residuals are resampled in blocks of this many months. */
export const BLOCK_MONTHS = 3;
export const MAX_CALENDAR_MONTHS = 600;
export const MAX_DRAWS = 1000;

/** The months forecast: from `start`, `months` of them. */
export interface ForecastCalendar {
  start: WaterfloodMonth;
  months: number;
}

export interface ForecastBaselineInput {
  /** The sealed primary inputs. No row may be after the cutoff. */
  rows: readonly WaterfloodWellMonth[];
  /** Each well's roles as of D, from the case file; none may run past the cutoff. */
  spans: readonly WaterfloodSpan[];
  /** The last month the fits may use. */
  cutoff: WaterfloodMonth;
  excluded: readonly WaterfloodExclusion[];
  interventions: readonly WaterfloodIntervention[];
  calendar: ForecastCalendar;
  /** Residual paths per estimate, 1 to `MAX_DRAWS`. */
  draws: number;
  /** The generator's seed, an unsigned 32-bit integer. */
  seed: number;
}

/** The 10th, 50th and 90th percentiles. */
export interface ForecastBand {
  q10: number;
  q50: number;
  q90: number;
}

export interface ForecastMonthBand {
  month: WaterfloodMonth;
  /** m3 in the month. */
  oil: ForecastBand;
  /** m3 in the month; null when water is not forecast. */
  water: ForecastBand | null;
  /** water ÷ (oil + water), per path; null when water is not forecast. */
  waterCut: ForecastBand | null;
}

export type ForecastOutsideReason =
  Exclude<WaterfloodOutsideReason, 'not_producing_at_first_injection'> | 'not_producing_at_cutoff';

export interface ForecastBaselineResult {
  method: 'M1';
  version: typeof FORECAST_M1_VERSION;
  label: typeof FORECAST_M1_LABEL;
  cutoff: WaterfloodMonth;
  calendar: ForecastCalendar;
  draws: number;
  seed: number;
  /** Paths in all: estimates × draws. */
  paths: number;
  group: string[];
  outside: { well: string; reason: ForecastOutsideReason }[];
  estimates: (WaterfloodBaselineResult['estimates'][number] & {
    residualMonths: number;
    /**
     * ln(WOR) = a + b × (months from the anchor); `zero` when every complete month had zero water;
     * null when water is not forecast from the window.
     */
    wor:
      | { kind: 'trend'; a: number; b: number; months: number }
      | { kind: 'zero'; months: number }
      | null;
  })[];
  /** Months between the cutoff and the calendar's start: forecast, not scored (M2 needs them). */
  lead: ForecastMonthBand[];
  months: ForecastMonthBand[];
  /** From the calendar's start, for each horizon the calendar reaches. */
  cumulative: { horizon: number; oil: ForecastBand; water: ForecastBand | null }[];
  water:
    | { basis: WaterfloodWellMonth['waterBasis'] }
    | { unavailable: 'too_few_water_months' | 'zero_and_positive_water' };
}

/** The baseline refused whole, naming a fixed reason, never a value. */
export class ForecastBaselineError extends Error {
  readonly field: string;
  constructor(field: string, reason: string) {
    super(`${field}: ${reason}`);
    this.field = field;
  }
}

/** mulberry32: a small, fixed, seeded generator; [0, 1). */
export function forecastRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The p-quantile of sorted values, linear between order statistics (R's type 7). */
export function forecastQuantile(sorted: readonly number[], p: number): number {
  const n = sorted.length;
  if (n === 0) throw new ForecastBaselineError('quantile', 'no values');
  const h = (n - 1) * p;
  const lo = Math.floor(h);
  const a = sorted[lo] ?? 0;
  const b = sorted[Math.min(n - 1, lo + 1)] ?? a;
  return a + (h - lo) * (b - a);
}

export function forecastBand(values: readonly number[]): ForecastBand {
  const s = [...values].sort((x, y) => x - y);
  return {
    q10: forecastQuantile(s, 0.1),
    q50: forecastQuantile(s, 0.5),
    q90: forecastQuantile(s, 0.9),
  };
}

const groupMonthKnown = (c: WaterfloodChecked, group: readonly string[], m: number) => {
  if (c.excluded.some((e) => e.first <= m && m <= e.last)) return null;
  let oil = 0;
  let water: number | null = 0;
  for (const well of group) {
    const producing = c.byWell
      .get(well)
      ?.some((s) => s.role === 'producer' && s.first <= m && m <= s.last);
    const row = producing ? c.rows.get(waterfloodRowKey(well, m)) : undefined;
    if (!row || row.provisional || row.oil.thousandths === null) return null;
    oil += row.oil.thousandths;
    water = water === null || row.water.thousandths === null ? null : water + row.water.thousandths;
  }
  return { oil: oil / 1000, water: water === null ? null : water / 1000 };
};

/** Least squares of y on x; null with fewer than `min` points or no spread in x. */
function line(points: readonly [number, number][], min: number) {
  if (points.length < min) return null;
  const n = points.length;
  let mx = 0;
  let my = 0;
  for (const [x, y] of points) {
    mx += x;
    my += y;
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  for (const [x, y] of points) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
  }
  if (sxx === 0) return null;
  const b = sxy / sxx;
  return { a: my - b * mx, b, months: n };
}

function checkCalendar(calendar: ForecastCalendar, cutoff: number) {
  const start = waterfloodMonthIndex(calendar.start);
  if (start === null) throw new ForecastBaselineError('calendar', 'start not a month');
  if (start <= cutoff)
    throw new ForecastBaselineError('calendar', 'starts at or before the cutoff');
  if (
    !Number.isInteger(calendar.months) ||
    calendar.months < 1 ||
    calendar.months > MAX_CALENDAR_MONTHS
  )
    throw new ForecastBaselineError('calendar', 'months not 1 to 600');
  if (waterfloodMonthIndex(waterfloodMonthOf(start + calendar.months - 1)) === null)
    throw new ForecastBaselineError('calendar', 'ends after 2100');
  return start;
}

/**
 * M1 for one case. Refuses (`ForecastBaselineError`, or `WaterfloodInputError` for a row or span
 * the contract refuses) a row or a span after the cutoff, a calendar that starts at or before it,
 * and a group with no qualifying producer.
 */
export function forecastBaseline(input: ForecastBaselineInput): ForecastBaselineResult {
  const cutoff = waterfloodMonthIndex(input.cutoff);
  if (cutoff === null) throw new ForecastBaselineError('cutoff', 'not a month');
  const start = checkCalendar(input.calendar, cutoff);
  if (!Number.isInteger(input.draws) || input.draws < 1 || input.draws > MAX_DRAWS)
    throw new ForecastBaselineError('draws', 'not 1 to 1000');
  if (!Number.isInteger(input.seed) || input.seed < 0 || input.seed > 0xffffffff)
    throw new ForecastBaselineError('seed', 'not an unsigned 32-bit integer');
  for (const r of input.rows) {
    const m = waterfloodMonthIndex(r.month);
    if (m !== null && m > cutoff) throw new ForecastBaselineError('rows', 'a row after the cutoff');
  }
  for (const s of input.spans) {
    const m = waterfloodMonthIndex(s.last);
    if (m !== null && m > cutoff)
      throw new ForecastBaselineError('spans', 'a span after the cutoff');
  }

  // The contract's first-injection boundary is only a check here: set at or before every injected
  // month, so injection before D (a pilot) is accepted; the fits are anchored at the cutoff.
  let boundary = cutoff + 1;
  for (const r of input.rows) {
    const m = waterfloodMonthIndex(r.month);
    const t = r.injectedWater.thousandths;
    if (m !== null && typeof t === 'number' && t > 0) boundary = Math.min(boundary, m);
  }
  const c = checkWaterfloodInput({
    rows: input.rows,
    spans: input.spans,
    firstInjection: waterfloodMonthOf(boundary),
    excluded: input.excluded,
    interventions: input.interventions,
  });

  const anchor = cutoff + 1;
  const { group, outside } = waterfloodBaselineGroup(c, anchor, cutoff);
  if (group.length === 0) throw new ForecastBaselineError('group', 'no producer qualifies');
  const fits = waterfloodFits(c, group, anchor);

  const known = new Map<number, { oil: number; water: number | null } | null>();
  for (let m = anchor - 36; m < anchor; m++) known.set(m, groupMonthKnown(c, group, m));

  const rng = forecastRandom(input.seed);
  const first = anchor; // the first month projected
  const span = start + input.calendar.months - first;
  const oilPaths: number[][] = [];
  const waterPaths: number[][] = [];

  const mixedWater: boolean[] = [];
  const estimates: ForecastBaselineResult['estimates'] = fits.map((e) => {
    const residuals: number[] = [];
    const worPoints: [number, number][] = [];
    let zeroWater = 0;
    for (let m = anchor - e.window; m < anchor; m++) {
      const k = known.get(m);
      if (!k) continue;
      const fitted = waterfloodEstimateVolume(e, anchor, m);
      if (k.oil > 0 && fitted > 0) residuals.push(Math.log(k.oil / fitted));
      if (k.oil > 0 && k.water !== null && k.water > 0)
        worPoints.push([m - anchor, Math.log(k.water / k.oil)]);
      else if (k.oil > 0 && k.water === 0) zeroWater++;
    }
    const mean = residuals.length ? residuals.reduce((s, r) => s + r, 0) / residuals.length : 0;
    const centred = residuals.map((r) => r - mean);
    const trend = zeroWater === 0 ? line(worPoints, MIN_USABLE_MONTHS) : null;
    const wor: ForecastBaselineResult['estimates'][number]['wor'] = trend
      ? { kind: 'trend', ...trend }
      : zeroWater >= MIN_USABLE_MONTHS && worPoints.length === 0
        ? { kind: 'zero', months: zeroWater }
        : null;
    mixedWater.push(zeroWater > 0 && worPoints.length > 0);
    const base = Array.from({ length: span }, (_, i) =>
      waterfloodEstimateVolume(e, anchor, first + i),
    );
    const noisy = centred.length >= 2 * BLOCK_MONTHS;
    for (let k = 0; k < input.draws; k++) {
      const path: number[] = [];
      while (path.length < span) {
        if (!noisy) {
          path.push(0);
          continue;
        }
        const at = Math.floor(rng() * (centred.length - BLOCK_MONTHS + 1));
        for (let j = 0; j < BLOCK_MONTHS && path.length < span; j++)
          path.push(centred[at + j] ?? 0);
      }
      const oil = base.map((v, i) => v * Math.exp(path[i] ?? 0));
      oilPaths.push(oil);
      waterPaths.push(
        wor === null
          ? []
          : wor.kind === 'zero'
            ? oil.map(() => 0)
            : oil.map((v, i) => v * Math.exp(wor.a + wor.b * (first + i - anchor))),
      );
    }
    return { ...e, residualMonths: residuals.length, wor };
  });

  const waterOk = estimates.every((e) => e.wor !== null);
  const bandAt = (paths: number[][], i: number) => forecastBand(paths.map((p) => p[i] ?? 0));
  const monthBand = (i: number): ForecastMonthBand => ({
    month: waterfloodMonthOf(first + i),
    oil: bandAt(oilPaths, i),
    water: waterOk ? bandAt(waterPaths, i) : null,
    waterCut: waterOk
      ? forecastBand(
          oilPaths.map((p, j) => {
            const o = p[i] ?? 0;
            const w = waterPaths[j]?.[i] ?? 0;
            return o + w > 0 ? w / (o + w) : 0;
          }),
        )
      : null,
  });
  const lead = Array.from({ length: start - first }, (_, i) => monthBand(i));
  const months = Array.from({ length: input.calendar.months }, (_, i) =>
    monthBand(start - first + i),
  );
  const sumTo = (p: readonly number[], h: number) => {
    let s = 0;
    for (let i = start - first; i < start - first + h; i++) s += p[i] ?? 0;
    return s;
  };
  const cumulative = FORECAST_HORIZONS.filter((h) => h <= input.calendar.months).map((h) => ({
    horizon: h,
    oil: forecastBand(oilPaths.map((p) => sumTo(p, h))),
    water: waterOk ? forecastBand(waterPaths.map((p) => sumTo(p, h))) : null,
  }));

  return {
    method: 'M1',
    version: FORECAST_M1_VERSION,
    label: FORECAST_M1_LABEL,
    cutoff: input.cutoff,
    calendar: { ...input.calendar },
    draws: input.draws,
    seed: input.seed,
    paths: oilPaths.length,
    group,
    outside: outside.map((o) => ({
      well: o.well,
      reason:
        o.reason === 'not_producing_at_first_injection' ? 'not_producing_at_cutoff' : o.reason,
    })),
    estimates,
    lead,
    months,
    cumulative,
    water: waterOk
      ? { basis: c.rows.values().next().value?.waterBasis ?? 'including_load_water' }
      : {
          unavailable: mixedWater.some(Boolean)
            ? 'zero_and_positive_water'
            : 'too_few_water_months',
        },
  };
}
