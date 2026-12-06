// The Wells layer's table (F16; F-456-7): which rows it shows and how each cell is written. Pure
// functions over the wells the page already holds; nothing here is kept or sent anywhere. The
// table, the map and the legend draw from the same `drawable` and `applyFilters`, so they count
// the same wells.

import type { OilMonth, WellRow } from './answer';
import { drawable } from './counts';
import { applyFilters, type AppliedFilter } from './filters';
import { count } from './format';

/** The most rows put into the page at once; the count always says the full number. */
export const ROW_CAP = 1_000;

/** The longest search the box takes. */
export const QUERY_MAX = 100;

/** A text as the search compares it: NFKC, lower case, trimmed. */
export function normalise(text: string): string {
  return text.normalize('NFKC').toLocaleLowerCase('en-CA').trim();
}

/** Does the well match the (already normalised) query? An empty query matches every well. */
export function matches(w: WellRow, query: string): boolean {
  if (query === '') return true;
  for (const field of [w.uwi, w.licenceNumber, w.wellName, w.licensee])
    if (typeof field === 'string' && normalise(field).includes(query)) return true;
  return false;
}

/**
 * The table's rows, in their order: the drawable wells, then the layer's filters, then the search.
 * `layer` is every row the filters and the search are applied to.
 */
export function tableRows(
  wells: readonly WellRow[],
  filters: readonly AppliedFilter[],
  query: string,
): { layer: WellRow[]; rows: WellRow[] } {
  const layer = applyFilters(filters, drawable(wells));
  const q = normalise(query.slice(0, QUERY_MAX));
  return { layer, rows: q === '' ? layer : layer.filter((w) => matches(w, q)) };
}

/** A depth in metres as received, with the locale's separators; null is "—". */
export function depthText(value: number | null): string {
  return typeof value === 'number' && Number.isFinite(value) ? count(value) : '—';
}

/**
 * A well's oil for the month: a number as is, a zero as "0"; no value, or no line for the well, is
 * unknown ("—"), never zero.
 */
export function oilOf(w: WellRow, month: OilMonth): number | null {
  const v = month.oil.get(w.uwi);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export const oilText = (v: number | null): string => (v === null ? '—' : count(v));
