// The wells layer's filters (F10; F-456-6): spud date, status and operator, applied by the app to
// the wells of the answer it holds (the contract: filters and counts are of the wells in the
// answer). Pure functions; the map and the legend both draw from `applyFilters`, so they cannot
// disagree. Nothing here is sent anywhere.

import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS, type St37StatusClass } from '@grain/domain';

import { limitPasses, type LimitFilter } from '../formations/limit';
import type { WellRow } from './answer';

export type WellFilter =
  | { kind: 'spud'; from: number | null; to: number | null }
  | { kind: 'status'; values: St37StatusClass[] }
  /** `null` is a well whose operator is not named. */
  | { kind: 'operator'; values: (string | null)[] };

export type FilterKind = WellFilter['kind'];

/**
 * What the layer applies: the person's filters, then the limit the Formations layer's pool and zone
 * ticks make (F-475-5b). The limit is built by the workspace and is never among the person's own.
 */
export type AppliedFilter = WellFilter | LimitFilter;

/** The fields a filter can be on, in the board's order, with its words. */
export const FILTER_FIELDS: readonly { kind: FilterKind; name: string; what: string }[] = [
  { kind: 'spud', name: 'Spud date', what: 'A year, or a range of years' },
  { kind: 'status', name: 'Status', what: 'Producing, suspended and the rest' },
  { kind: 'operator', name: 'Operator', what: 'One or more operators' },
];

export const fieldName = (kind: FilterKind): string =>
  FILTER_FIELDS.find((f) => f.kind === kind)?.name ?? kind;

/** A new, empty filter of a kind: it passes every well. */
export function emptyFilter(kind: FilterKind): WellFilter {
  return kind === 'spud' ? { kind, from: null, to: null } : { kind, values: [] };
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The year of a well's spud date, only from a real calendar date (F-456-6-D1-04); anything else,
 * `2025-02-29` included, is unknown and never guessed.
 */
export function spudYear(w: Pick<WellRow, 'spudDate'>): number | null {
  const m = typeof w.spudDate === 'string' ? DATE.exec(w.spudDate) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  date.setUTCFullYear(y);
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
    ? y
    : null;
}

/** Does this filter let the well through? An empty filter lets every well through. */
export function passes(f: AppliedFilter, w: WellRow): boolean {
  switch (f.kind) {
    case 'spud': {
      if (f.from === null && f.to === null) return true;
      const y = spudYear(w);
      return y !== null && (f.from === null || y >= f.from) && (f.to === null || y <= f.to);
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
  return wells.filter((w) => live.every((f) => passes(f, w)));
}

export function isEmpty(f: AppliedFilter): boolean {
  if (f.kind === 'limit') return f.parts.length === 0;
  return f.kind === 'spud' ? f.from === null && f.to === null : f.values.length === 0;
}

/** True when a spud range can hold no year. */
export const backwards = (f: WellFilter): boolean =>
  f.kind === 'spud' && f.from !== null && f.to !== null && f.from > f.to;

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

function names(f: Exclude<WellFilter, { kind: 'spud' }>): string[] {
  return f.kind === 'status'
    ? ST37_STATUS_CLASSES.filter((s) => f.values.includes(s)).map(statusName)
    : f.values.map(operatorName);
}

/** A filter's summary on its row (the board's words). */
export function filterText(f: WellFilter): string {
  if (f.kind === 'spud') {
    if (f.from === null && f.to === null) return 'Any';
    if (f.from !== null && f.to !== null)
      return f.from === f.to ? String(f.from) : `${String(f.from)} to ${String(f.to)}`;
    return f.from === null ? `Up to ${String(f.to)}` : `${String(f.from)} to now`;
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

/** The earliest year offered whatever the view (F-456-6-D1-02). */
export const FIRST_YEAR = 1900;

/**
 * The years offered, newest first: every year from this one down to 1900, whatever is in view
 * (F-456-6-D1-02), and any year of the wells received or already chosen outside that range.
 */
export function yearOptions(
  thisYear: number,
  wells: readonly WellRow[],
  chosen: readonly (number | null)[],
): number[] {
  const years = new Set<number>();
  for (let y = thisYear; y >= FIRST_YEAR; y -= 1) years.add(y);
  for (const w of wells) {
    const y = spudYear(w);
    if (y !== null) years.add(y);
  }
  for (const c of chosen) if (c !== null) years.add(c);
  return [...years].sort((a, b) => b - a);
}

/** How many wells of the pool a spud filter keeps, and how many of the pool have no year. */
export function spudCounts(
  f: Extract<WellFilter, { kind: 'spud' }>,
  pool: readonly WellRow[],
): { kept: number; of: number; noYear: number } {
  let kept = 0;
  let noYear = 0;
  for (const w of pool) {
    if (spudYear(w) === null) noYear += 1;
    if (passes(f, w)) kept += 1;
  }
  return { kept, of: pool.length, noYear };
}

/** Replaces the filter of one kind, or adds it; at most one filter of each kind. */
export function setFilter(filters: readonly WellFilter[], next: WellFilter): WellFilter[] {
  return filters.some((f) => f.kind === next.kind)
    ? filters.map((f) => (f.kind === next.kind ? next : f))
    : [...filters, next];
}

export const removeFilter = (filters: readonly WellFilter[], kind: FilterKind): WellFilter[] =>
  filters.filter((f) => f.kind !== kind);
