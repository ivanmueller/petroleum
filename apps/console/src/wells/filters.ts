// The wells layer's filters (F10; F-456-6): spud date, status and operator, applied by the app to
// the wells of the answer it holds (the contract: filters and counts are of the wells in the
// answer). Pure functions; the map and the legend both draw from `applyFilters`, so they cannot
// disagree. Nothing here is sent anywhere.

import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS, type St37StatusClass } from '@grain/domain';

import { limitPasses, type LimitFilter } from '../formations/limit';
import type { WellRow } from './answer';

/** A preset range of spud dates, counted back from today and moving with it (F-499). */
export type SpudPreset = 'today' | '7d' | '30d' | '90d' | '6m' | '9m' | '1y';

/** The presets in the board's order, each with its words and how far back it reaches. */
export const SPUD_PRESETS: readonly {
  key: SpudPreset;
  name: string;
  back: { days: number } | { months: number };
}[] = [
  { key: 'today', name: 'Today', back: { days: 0 } },
  // Today is one of the days, so "Last 7 days" reaches back 6 (F-499-1-R1-02).
  { key: '7d', name: 'Last 7 days', back: { days: 6 } },
  { key: '30d', name: 'Last 30 days', back: { days: 29 } },
  { key: '90d', name: 'Last 90 days', back: { days: 89 } },
  { key: '6m', name: 'Last 6 months', back: { months: 6 } },
  { key: '9m', name: 'Last 9 months', back: { months: 9 } },
  { key: '1y', name: 'Last year', back: { months: 12 } },
];

/**
 * The spud date filter (F-499): a range of calendar dates (`YYYY-MM-DD`, either end open), or a
 * preset counted back from today; with no range and no preset it keeps every well. `noNull` leaves
 * out the wells with no spud date once a range is set.
 */
export interface SpudFilter {
  kind: 'spud';
  from: string | null;
  to: string | null;
  preset: SpudPreset | null;
  noNull: boolean;
  off?: true;
}

/**
 * A filter of the person's own. `off` (F-502-1, its eye in the column): its choices are kept, and
 * saved with the workspace, but it narrows nothing; absent, it is on, so a filter made before the
 * eye reads as on.
 */
export type WellFilter =
  | SpudFilter
  | { kind: 'status'; values: St37StatusClass[]; off?: true }
  /** `null` is a well whose operator is not named. */
  | { kind: 'operator'; values: (string | null)[]; off?: true };

export type FilterKind = WellFilter['kind'];

/**
 * What the layer applies: the person's filters, then the limit the Formations layer's pool and zone
 * ticks make (F-475-5b). The limit is built by the workspace and is never among the person's own.
 */
export type AppliedFilter = WellFilter | LimitFilter;

/** The fields a filter can be on, in the board's order: by name only (F-499). */
export const FILTER_FIELDS: readonly { kind: FilterKind; name: string }[] = [
  { kind: 'spud', name: 'Spud date' },
  { kind: 'status', name: 'Status' },
  { kind: 'operator', name: 'Operator' },
];

export const fieldName = (kind: FilterKind): string =>
  FILTER_FIELDS.find((f) => f.kind === kind)?.name ?? kind;

/** A new, empty filter of a kind: it passes every well. */
export function emptyFilter(kind: FilterKind): WellFilter {
  return kind === 'spud'
    ? { kind, from: null, to: null, preset: null, noNull: true }
    : { kind, values: [] };
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A real calendar date as `YYYY-MM-DD`, four-digit year, or null (F-456-6-D1-04, F-499-1-D1-04):
 * anything else, `2025-02-29` and `10000-01-01` included, is not a date the filter compares, so
 * comparing the text keeps the calendar's order.
 */
export function calendarDate(v: unknown): string | null {
  const m = typeof v === 'string' ? DATE.exec(v) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  date.setUTCFullYear(y);
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
    ? (v as string)
    : null;
}

/** A well's spud date, only when it is a real calendar date; anything else is unknown, never guessed. */
export const spudDate = (w: Pick<WellRow, 'spudDate'>): string | null => calendarDate(w.spudDate);

const iso = (y: number, m: number, d: number) =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const ALBERTA_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Edmonton',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Today's date in Alberta, `YYYY-MM-DD`, whatever the browser's own time zone (F-499-1-R1-01): the
 * spud dates are Alberta's, so the presets count Alberta's days.
 */
export function albertaToday(now: Date = new Date()): string {
  const part = (type: string) => ALBERTA_DAY.formatToParts(now).find((p) => p.type === type)?.value;
  return iso(Number(part('year')), Number(part('month')), Number(part('day')));
}

/**
 * The date a preset reaches back to from `today`: whole days back, or whole calendar months back
 * with the day kept, or the month's last day where the month is shorter (31 Aug, six months back, is
 * 28 or 29 Feb).
 */
export function presetStart(preset: SpudPreset, today: string): string {
  const p = SPUD_PRESETS.find((x) => x.key === preset);
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  if (!p) return today;
  if ('days' in p.back) {
    const t = new Date(Date.UTC(y, m - 1, d));
    t.setUTCFullYear(y);
    t.setUTCDate(t.getUTCDate() - p.back.days);
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  const months = y * 12 + (m - 1) - p.back.months;
  const [ny, nm] = [Math.floor(months / 12), (months % 12) + 1];
  const lastDay = nm === 2 ? (isLeap(ny) ? 29 : 28) : [4, 6, 9, 11].includes(nm) ? 30 : 31;
  return iso(ny, nm, Math.min(d, lastDay));
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The range a spud filter keeps, as dates: a preset's from `today`, else its own ends. */
export function spudRange(
  f: SpudFilter,
  today: string,
): { from: string | null; to: string | null } {
  return f.preset ? { from: presetStart(f.preset, today), to: today } : { from: f.from, to: f.to };
}

/** Whether a filter is turned off by its eye (F-502-1). The Formations limit is never off. */
export const isOff = (f: AppliedFilter): boolean => f.kind !== 'limit' && f.off === true;

/**
 * The filters as applied (F-499-1-D1-01, F-502-1): those turned off left out, each preset turned
 * into its dates for `today`. The workspace does this once, with one date for all, so the map, the
 * legend, the table and the search keep the same wells, and a new day gives new filters, which
 * every one of them redraws from. Every reader runs this first: it is the one place where a filter
 * that is off stops applying (`applyFilters` and `passes` apply whatever they are given).
 */
export function resolveFilters<F extends AppliedFilter>(filters: readonly F[], today: string): F[] {
  return filters
    .filter((f) => !isOff(f))
    .map((f) =>
      f.kind === 'spud' && f.preset ? { ...f, ...spudRange(f, today), preset: null } : f,
    );
}

/**
 * Does this filter let the well through? An empty filter lets every well through. A preset is read
 * from `today`; the workspace hands over filters already resolved (`resolveFilters`), so the default
 * is only for a lone call.
 */
export function passes(f: AppliedFilter, w: WellRow, today: string = albertaToday()): boolean {
  switch (f.kind) {
    case 'spud': {
      if (isEmpty(f)) return true;
      // A range that can hold no date keeps no well, those with no spud date too (F-499-1-D1-03).
      if (backwards(f)) return false;
      const { from, to } = spudRange(f, today);
      const d = spudDate(w);
      if (d === null) return !f.noNull;
      return (from === null || d >= from) && (to === null || d <= to);
    }
    case 'status':
      return f.values.length === 0 || f.values.includes(w.statusClass);
    case 'operator':
      return f.values.length === 0 || f.values.includes(w.licensee);
    case 'limit':
      return limitPasses(f, w);
  }
}

/** The wells every filter lets through, in their order. */
export function applyFilters(
  filters: readonly AppliedFilter[],
  wells: readonly WellRow[],
): WellRow[] {
  const live = filters.filter((f) => !isEmpty(f));
  if (live.length === 0) return [...wells];
  const today = albertaToday();
  return wells.filter((w) => live.every((f) => passes(f, w, today)));
}

export function isEmpty(f: AppliedFilter): boolean {
  if (f.kind === 'limit') return f.parts.length === 0;
  return f.kind === 'spud'
    ? f.preset === null && f.from === null && f.to === null
    : f.values.length === 0;
}

/** True when a spud range can hold no date (a preset never is). */
export const backwards = (f: AppliedFilter): boolean =>
  f.kind === 'spud' && f.preset === null && f.from !== null && f.to !== null && f.from > f.to;

/** The wells the other filters let through: what a filter's own counts are taken over. */
export function poolFor(
  kind: FilterKind,
  filters: readonly AppliedFilter[],
  wells: readonly WellRow[],
): WellRow[] {
  return applyFilters(
    filters.filter((f) => f.kind !== kind),
    wells,
  );
}

/** The words for a status. */
export const statusName = (s: St37StatusClass): string => ST37_STATUS_LABELS[s];

/** The words for an operator value. */
export const operatorName = (v: string | null): string => v ?? 'No operator named';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A calendar date in words, "7 Nov 2026". */
export function dateWords(d: string): string {
  const [y, m, day] = d.split('-');
  return `${String(Number(day))} ${MONTHS[Number(m) - 1] ?? ''} ${y ?? ''}`;
}

function names(f: Exclude<WellFilter, { kind: 'spud' }>): string[] {
  return f.kind === 'status'
    ? ST37_STATUS_CLASSES.filter((s) => f.values.includes(s)).map(statusName)
    : f.values.map(operatorName);
}

/** A filter's summary on its row (the board's words). */
export function filterText(f: WellFilter): string {
  if (f.kind === 'spud') {
    if (f.preset) return SPUD_PRESETS.find((p) => p.key === f.preset)?.name ?? 'Any';
    if (f.from === null && f.to === null) return 'Any';
    if (f.from !== null && f.to !== null)
      return f.from === f.to ? dateWords(f.from) : `${dateWords(f.from)} to ${dateWords(f.to)}`;
    return f.from === null ? `To ${dateWords(f.to ?? '')}` : `From ${dateWords(f.from)}`;
  }
  const n = names(f);
  if (n.length === 0) return 'Any';
  if (n.length > 2) return `${n[0] ?? ''}, ${n[1] ?? ''} and ${String(n.length - 2)} more`;
  return n.join(', ');
}

const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** One option of a ticked list, with how many wells of the pool it holds. */
export interface FilterOption<V> {
  value: V;
  name: string;
  count: number;
}

/** The seven statuses, in their fixed order, each with its count in the pool. */
export function statusOptions(pool: readonly WellRow[]): FilterOption<St37StatusClass>[] {
  const counts = new Map<string, number>();
  for (const w of pool) counts.set(w.statusClass, (counts.get(w.statusClass) ?? 0) + 1);
  return ST37_STATUS_CLASSES.map((s) => ({
    value: s,
    name: statusName(s),
    count: counts.get(s) ?? 0,
  }));
}

/**
 * The operators of the pool, by code point, then any chosen one the pool lacks (count 0, so it can
 * be unticked), and "No operator named" last when a well lacks one or it is chosen.
 */
export function operatorOptions(
  pool: readonly WellRow[],
  chosen: readonly (string | null)[],
): FilterOption<string | null>[] {
  const counts = new Map<string | null, number>();
  for (const w of pool) counts.set(w.licensee, (counts.get(w.licensee) ?? 0) + 1);
  for (const c of chosen) if (!counts.has(c)) counts.set(c, 0);
  const named = [...counts.keys()].filter((k): k is string => k !== null).sort(byCodePoint);
  const out: FilterOption<string | null>[] = named.map((k) => ({
    value: k,
    name: k,
    count: counts.get(k) ?? 0,
  }));
  if (counts.has(null))
    out.push({ value: null, name: operatorName(null), count: counts.get(null) ?? 0 });
  return out;
}

/** How many wells of the pool a spud filter keeps on `today`, and how many have no spud date. */
export function spudCounts(
  f: SpudFilter,
  pool: readonly WellRow[],
  today: string,
): { kept: number; of: number; noDate: number } {
  let kept = 0;
  let noDate = 0;
  for (const w of pool) {
    if (spudDate(w) === null) noDate += 1;
    if (passes(f, w, today)) kept += 1;
  }
  return { kept, of: pool.length, noDate };
}

/**
 * Replaces the filter of one kind, or adds it; at most one filter of each kind. The filter it
 * replaces keeps its eye (F-502-1): a change of its choices never turns it on or off; only
 * `setFilterOff` does.
 */
export function setFilter(filters: readonly WellFilter[], next: WellFilter): WellFilter[] {
  const was = filters.find((f) => f.kind === next.kind);
  const kept = withOff(next, was?.off === true);
  return was ? filters.map((f) => (f.kind === next.kind ? kept : f)) : [...filters, kept];
}

/** The filter with its eye set: `off` present only when it is off. */
function withOff(f: WellFilter, off: boolean): WellFilter {
  const copy = { ...f };
  delete copy.off;
  return off ? { ...copy, off: true } : copy;
}

/**
 * A filter turned off or on by its eye (F-502-1). A kind not held, or already so, changes nothing:
 * the same list is given back, so the workspace is not marked as changed.
 */
export function setFilterOff(filters: WellFilter[], kind: FilterKind, off: boolean): WellFilter[] {
  if (!filters.some((f) => f.kind === kind && (f.off === true) !== off)) return filters;
  return filters.map((f) => (f.kind === kind ? withOff(f, off) : f));
}

export const removeFilter = (filters: readonly WellFilter[], kind: FilterKind): WellFilter[] =>
  filters.filter((f) => f.kind !== kind);
