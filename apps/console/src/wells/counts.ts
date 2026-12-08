// What the legend counts, over the wells of one answer (F15; the contract: counts are of the wells
// in the answer, "in view"). Pure functions. An unknown value is never zero and never added.

import { ST37_STATUS_CLASSES, type St37StatusClass } from '@grain/domain';

import type { OilMonth, WellRow } from './answer';
import { wellSymbol, type WellSymbol } from './symbol';

const STATUSES = new Set<string>(ST37_STATUS_CLASSES);

/** The wells that can be drawn: one of the seven statuses and a surface location in range. */
export function drawable(wells: readonly WellRow[]): WellRow[] {
  return wells.filter(
    (w) =>
      STATUSES.has(w.statusClass) &&
      w.surface !== null &&
      Array.isArray(w.surface) &&
      Number.isFinite(w.surface[0]) &&
      Number.isFinite(w.surface[1]) &&
      Math.abs(w.surface[0]) <= 180 &&
      Math.abs(w.surface[1]) <= 90,
  );
}

/** Each status that occurs, in the legend's fixed order, with its count. */
export function statusCounts(
  wells: readonly WellRow[],
): { status: St37StatusClass; count: number }[] {
  const counts = new Map<St37StatusClass, number>();
  for (const w of wells) counts.set(w.statusClass, (counts.get(w.statusClass) ?? 0) + 1);
  return ST37_STATUS_CLASSES.filter((s) => (counts.get(s) ?? 0) > 0).map((s) => ({
    status: s,
    count: counts.get(s) ?? 0,
  }));
}

/** How many wells of each symbol (F-510-3b); a symbol with none is not in the map. */
export function symbolCounts(wells: readonly WellRow[]): Map<WellSymbol, number> {
  const counts = new Map<WellSymbol, number>();
  for (const w of wells) {
    const s = wellSymbol(w);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return counts;
}

/** The operators with the most wells, at most `limit`; ties by name, so the order is stable. */
export function topOperators(
  wells: readonly WellRow[],
  limit = 4,
): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const w of wells) if (w.licensee) counts.set(w.licensee, (counts.get(w.licensee) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, limit);
}

export interface OilTotal {
  /** The sum of the known values, or null when none is known. */
  total: number | null;
  /** How many wells' oil is known. */
  known: number;
  /** How many wells are shown: every one counts, its oil known or not. */
  of: number;
}

/**
 * The month's oil over the wells shown (F-456-5-D1-04, R1-02): a well with no value, or with no
 * line at all, is unknown, so it is left out of the sum and counted apart, and the total says from
 * how many of the wells shown it comes. The values are whole cubic metres in the made-up month, so
 * the sum is exact.
 */
export function oilTotal(wells: readonly WellRow[], month: OilMonth): OilTotal {
  let total = 0;
  let known = 0;
  let of = 0;
  for (const w of wells) {
    of += 1;
    const v = month.oil.get(w.uwi);
    if (typeof v === 'number' && Number.isFinite(v)) {
      total += v;
      known += 1;
    }
  }
  return { total: known > 0 ? total : null, known, of };
}
