/**
 * The forecast harness's seal (F-534-1; F-532, Stage 1): one case's well-months split at a decision
 * date D into what was known before D (the inputs) and what was not (the outcomes, injection and
 * production apart). Pure functions, no input or output; the runner (F-534-2) reads the files,
 * hashes them and writes the folders.
 *
 * **What was known at D** (the owner, 2026-12-09, F-534-D1-01). Every row carries its period (the
 * production month) and evidence of when it was first available, kept apart:
 *
 * - `first_release`: the date the value was first published is known. An input only if released
 *   before D; a late first report is left out (F-533-R1-02). Vintage `point_in_time`.
 * - `reporting_deadline`: the first release date is not known, but the value is taken as first
 *   published. Available on its source's reporting deadline for the period, from the publisher's
 *   own calendar, cited; an input only if that deadline is before D. Vintage `reconstructed`.
 * - `first_version_unknown`: the value held is known or suspected to be a later version, and the
 *   first one cannot be recovered. Never in the primary inputs; only in the labelled sensitivity
 *   view, on its source's deadline.
 *
 * There is no default calendar: a row naming a source without one is refused. A dated fact or
 * assumption of the case (a role, a parameter, a scenario) is refused when its document is dated
 * after D: the application dated D is the decision's basis, so a document of D itself is allowed.
 *
 * Refusals name the list, the index and a fixed reason, never a value or an identifier
 * (F-533-D1-02): an error message may reach a log.
 */

import {
  waterfloodMonthIndex,
  type WaterfloodMonth,
  type WaterfloodVolume,
  type WaterfloodWellMonth,
} from './waterflood';

/** A calendar day, `YYYY-MM-DD`. */
export type ForecastDay = string;

/** A source's published reporting calendar: a period's values are due by this day. */
export interface ReportingCalendar {
  /** The source's ID in the case file. */
  source: string;
  /** The deadline falls this many months after the period's month (1 to 24). */
  monthsAfter: number;
  /** The day of that month: 1 to 28, or `last`. */
  day: number | 'last';
  /** Where the publisher states the calendar (a document and page). Required. */
  citation: string;
}

export type ForecastAvailability =
  | { basis: 'first_release'; released: ForecastDay }
  | { basis: 'reporting_deadline'; source: string }
  | { basis: 'first_version_unknown'; source: string };

export interface DatedWellMonth extends WaterfloodWellMonth {
  availability: ForecastAvailability;
}

/** A fact or assumption of the case file, with the date of the document it cites. */
export interface DatedFact {
  /** The fact's ID in the case file; never printed. */
  id: string;
  documentDate: ForecastDay;
}

export interface ForecastSplitInput {
  decisionDate: ForecastDay;
  rows: readonly DatedWellMonth[];
  calendars: readonly ReportingCalendar[];
  facts: readonly DatedFact[];
}

export type ForecastVintage = 'point_in_time' | 'reconstructed' | 'first_version_unknown';

/** An input row with the day it was available and its vintage. */
export interface SealedInputRow {
  row: WaterfloodWellMonth;
  availableOn: ForecastDay;
  vintage: ForecastVintage;
}

/** A month's injection as an outcome: the period, the volume and the injector, nothing else. */
export interface InjectionOutcome {
  well: string;
  month: WaterfloodMonth;
  injectedWater: WaterfloodVolume;
}

/** A month's production as an outcome. */
export interface ProductionOutcome {
  well: string;
  month: WaterfloodMonth;
  oil: WaterfloodVolume;
  gas: WaterfloodVolume;
  water: WaterfloodVolume;
  waterBasis: WaterfloodWellMonth['waterBasis'];
  provisional: boolean;
}

export interface ForecastSplit {
  decisionDate: ForecastDay;
  /** The primary inputs: point-in-time and reconstructed rows available before D. */
  primary: SealedInputRow[];
  /**
   * Rows whose first version cannot be recovered, available on their deadline before D: only for
   * the labelled sensitivity run, never the primary.
   */
  sensitivityOnly: SealedInputRow[];
  outcomes: { injection: InjectionOutcome[]; production: ProductionOutcome[] };
  /** The latest month of the primary inputs, or null when there is none. */
  cutoffMonth: WaterfloodMonth | null;
  counts: {
    pointInTime: number;
    reconstructed: number;
    sensitivityOnly: number;
    /** Rows of a month before D's month that were not yet available at D. */
    notYetAvailable: number;
    outcomes: number;
  };
  /** The sources read under the deadline rule (reconstructed), sorted: for the disclosure. */
  reconstructedSources: string[];
}

/** The split refused whole, naming the list, the index and a fixed reason, never a value. */
export class ForecastSplitError extends Error {
  readonly list: 'decisionDate' | 'rows' | 'calendars' | 'facts';
  readonly index: number | null;
  constructor(list: ForecastSplitError['list'], index: number | null, reason: string) {
    super(`${list}${index === null ? '' : `[${String(index)}]`}: ${reason}`);
    this.list = list;
    this.index = index;
  }
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A day as a count of days from 1970-01-01, or null when it is not a real `YYYY-MM-DD` in 1900 to 2100. */
export function forecastDayIndex(day: unknown): number | null {
  if (typeof day !== 'string') return null;
  const m = DAY.exec(day);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1) return null;
  const t = Date.UTC(y, mo - 1, d);
  if (new Date(t).getUTCDate() !== d) return null; // 2021-02-30 and the like
  return t / 86_400_000;
}

const dayText = (index: number) => new Date(index * 86_400_000).toISOString().slice(0, 10);

/** The first day of a month index (`waterfloodMonthIndex`), as a day index. */
export const forecastMonthStartDay = (month: number) =>
  Date.UTC(Math.floor(month / 12), month % 12, 1) / 86_400_000;

/** The month index that holds a day index. */
export function forecastMonthOfDay(day: number): number {
  const d = new Date(day * 86_400_000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

/** A period's reporting deadline under a calendar, as a day index. */
export function reportingDeadline(calendar: ReportingCalendar, period: number): number {
  const due = period + calendar.monthsAfter;
  if (calendar.day === 'last') return forecastMonthStartDay(due + 1) - 1;
  return forecastMonthStartDay(due) + calendar.day - 1;
}

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function checkCalendars(calendars: readonly ReportingCalendar[]) {
  const bySource = new Map<string, ReportingCalendar>();
  calendars.forEach((c, i) => {
    if (!nonEmpty(c.source)) throw new ForecastSplitError('calendars', i, 'no source');
    if (!Number.isInteger(c.monthsAfter) || c.monthsAfter < 1 || c.monthsAfter > 24)
      throw new ForecastSplitError('calendars', i, 'months after not 1 to 24');
    if (c.day !== 'last' && !(Number.isInteger(c.day) && c.day >= 1 && c.day <= 28))
      throw new ForecastSplitError('calendars', i, 'day not 1 to 28 or last');
    if (!nonEmpty(c.citation)) throw new ForecastSplitError('calendars', i, 'no citation');
    if (bySource.has(c.source))
      throw new ForecastSplitError('calendars', i, 'a second calendar for its source');
    bySource.set(c.source, c);
  });
  return bySource;
}

/**
 * The day a row was available and its vintage. Refuses a row whose evidence is impossible: a first
 * release before its period ended.
 */
function availabilityOf(
  r: DatedWellMonth,
  period: number,
  calendars: Map<string, ReportingCalendar>,
  i: number,
): { day: number; vintage: ForecastVintage } {
  const a: unknown = r.availability;
  if (typeof a !== 'object' || a === null)
    throw new ForecastSplitError('rows', i, 'no availability');
  const { basis } = a as { basis: unknown };
  const periodEnd = forecastMonthStartDay(period + 1);
  if (basis === 'first_release') {
    const day = forecastDayIndex((a as { released: unknown }).released);
    if (day === null) throw new ForecastSplitError('rows', i, 'release not a day');
    if (day < periodEnd)
      throw new ForecastSplitError('rows', i, 'released before its period ended');
    return { day, vintage: 'point_in_time' };
  }
  if (basis === 'reporting_deadline' || basis === 'first_version_unknown') {
    const source = (a as { source: unknown }).source;
    if (!nonEmpty(source)) throw new ForecastSplitError('rows', i, 'no source');
    const calendar = calendars.get(source);
    if (!calendar) throw new ForecastSplitError('rows', i, 'its source has no reporting calendar');
    return {
      day: reportingDeadline(calendar, period),
      vintage: basis === 'reporting_deadline' ? 'reconstructed' : 'first_version_unknown',
    };
  }
  throw new ForecastSplitError('rows', i, 'not an availability basis');
}

const toInput = (r: DatedWellMonth): WaterfloodWellMonth => ({
  well: r.well,
  month: r.month,
  oil: r.oil,
  gas: r.gas,
  water: r.water,
  injectedWater: r.injectedWater,
  hours: r.hours,
  waterBasis: r.waterBasis,
  provisional: r.provisional,
});

const byWellMonth = (a: { row: WaterfloodWellMonth }, b: { row: WaterfloodWellMonth }) =>
  a.row.month === b.row.month
    ? a.row.well < b.row.well
      ? -1
      : 1
    : a.row.month < b.row.month
      ? -1
      : 1;
const outcomeOrder = (a: { well: string; month: string }, b: { well: string; month: string }) =>
  a.month === b.month ? (a.well < b.well ? -1 : 1) : a.month < b.month ? -1 : 1;

/**
 * Splits a case's rows at its decision date. Refuses the whole input (`ForecastSplitError`) when a
 * fact is dated after D, a source has no calendar, a row's evidence is impossible, or a well's
 * month appears twice. The rows' order changes nothing: every list comes out sorted by month,
 * then well. Volumes are not checked here; the fits check them (`checkWaterfloodInput`).
 */
export function splitAtDecision(input: ForecastSplitInput): ForecastSplit {
  const d = forecastDayIndex(input.decisionDate);
  if (d === null) throw new ForecastSplitError('decisionDate', null, 'not a day');
  const calendars = checkCalendars(input.calendars);

  input.facts.forEach((f, i) => {
    if (!nonEmpty(f.id)) throw new ForecastSplitError('facts', i, 'no ID');
    const day = forecastDayIndex(f.documentDate);
    if (day === null) throw new ForecastSplitError('facts', i, 'document date not a day');
    if (day > d) throw new ForecastSplitError('facts', i, 'cites a document dated after D');
  });

  const decisionMonth = forecastMonthOfDay(d);
  const seen = new Set<string>();
  const primary: SealedInputRow[] = [];
  const sensitivityOnly: SealedInputRow[] = [];
  const injection: InjectionOutcome[] = [];
  const production: ProductionOutcome[] = [];
  const reconstructed = new Set<string>();
  let notYetAvailable = 0;

  input.rows.forEach((r, i) => {
    if (!nonEmpty(r.well)) throw new ForecastSplitError('rows', i, 'no well');
    const period = waterfloodMonthIndex(r.month);
    if (period === null) throw new ForecastSplitError('rows', i, 'not a month');
    const k = `${String(period)} ${r.well}`;
    if (seen.has(k)) throw new ForecastSplitError('rows', i, 'a second row for its well and month');
    seen.add(k);
    const { day, vintage } = availabilityOf(r, period, calendars, i);
    if (day < d) {
      const sealed = { row: toInput(r), availableOn: dayText(day), vintage };
      if (vintage === 'first_version_unknown') sensitivityOnly.push(sealed);
      else {
        primary.push(sealed);
        if (vintage === 'reconstructed')
          reconstructed.add((r.availability as { source: string }).source);
      }
      return;
    }
    if (period < decisionMonth) notYetAvailable++;
    injection.push({ well: r.well, month: r.month, injectedWater: r.injectedWater });
    production.push({
      well: r.well,
      month: r.month,
      oil: r.oil,
      gas: r.gas,
      water: r.water,
      waterBasis: r.waterBasis,
      provisional: r.provisional,
    });
  });

  primary.sort(byWellMonth);
  sensitivityOnly.sort(byWellMonth);
  injection.sort(outcomeOrder);
  production.sort(outcomeOrder);
  const last = primary.at(-1);
  return {
    decisionDate: input.decisionDate,
    primary,
    sensitivityOnly,
    outcomes: { injection, production },
    cutoffMonth: last ? last.row.month : null,
    counts: {
      pointInTime: primary.filter((p) => p.vintage === 'point_in_time').length,
      reconstructed: primary.filter((p) => p.vintage === 'reconstructed').length,
      sensitivityOnly: sensitivityOnly.length,
      notYetAvailable,
      outcomes: production.length,
    },
    reconstructedSources: [...reconstructed].sort(),
  };
}

/**
 * The re-check every later step makes on sealed inputs (F-534 acceptance 1 and 2): each row
 * available before D and its month before D's month. Returns the indexes of the rows that fail.
 */
export function inputsAfterDecision(
  inputs: readonly { row: { month: WaterfloodMonth }; availableOn: ForecastDay }[],
  decisionDate: ForecastDay,
): number[] {
  const d = forecastDayIndex(decisionDate);
  if (d === null) throw new ForecastSplitError('decisionDate', null, 'not a day');
  const decisionMonth = forecastMonthOfDay(d);
  const bad: number[] = [];
  inputs.forEach((s, i) => {
    const day = forecastDayIndex(s.availableOn);
    const month = waterfloodMonthIndex(s.row.month);
    if (day === null || month === null || day >= d || month >= decisionMonth) bad.push(i);
  });
  return bad;
}
