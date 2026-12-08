// The top bar's search (F8; F-456-9): wells by UWI, licence or well name, and operators by name,
// among the whole Wells layer the page already holds (the made-up records). Pure functions over
// that array; nothing here is kept or sent anywhere. Place names are not searched (section H).

import type { WellRow } from '../wells/answer';
import { drawable } from '../wells/counts';
import { applyFilters, type AppliedFilter } from '../wells/filters';
import { normalise, QUERY_MAX } from '../wells/table';

/** The most wells and operators listed; the totals always say how many matched. */
export const WELLS_SHOWN = 8;
export const OPERATORS_SHOWN = 5;

export interface OperatorHit {
  name: string;
  /** The operator's wells in the whole layer. */
  wells: number;
}

export interface SearchResult {
  wells: WellRow[];
  wellTotal: number;
  operators: OperatorHit[];
  operatorTotal: number;
}

export const NO_RESULT: SearchResult = { wells: [], wellTotal: 0, operators: [], operatorTotal: 0 };

/** The query as compared: cut at the box's longest, then normalised as the table's search. */
export function searchQuery(text: string): string {
  return normalise(text.slice(0, QUERY_MAX));
}

/**
 * How well a text matches the normalised query: 0 the whole text, 1 its start, 2 inside it;
 * null not at all (or no text).
 */
export function rank(text: string | null, query: string): 0 | 1 | 2 | null {
  if (typeof text !== 'string' || query === '') return null;
  const t = normalise(text);
  if (t === query) return 0;
  if (t.startsWith(query)) return 1;
  return t.includes(query) ? 2 : null;
}

const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The best rank of a well over its UWI, licence and well name (never its operator). */
function wellRank(w: WellRow, query: string): number | null {
  let best: number | null = null;
  for (const field of [w.uwi, w.licenceNumber, w.wellName]) {
    const r = rank(field, query);
    if (r !== null && (best === null || r < best)) best = r;
  }
  return best;
}

/**
 * What the query finds in the layer: its drawable wells, then its named operators, each best match
 * first, ties by UWI or name, so the order is stable. An empty query finds nothing.
 */
export function search(layer: readonly WellRow[], text: string): SearchResult {
  const query = searchQuery(text);
  if (query === '') return NO_RESULT;
  const wells = drawable(layer);

  const hits: { w: WellRow; r: number }[] = [];
  const counts = new Map<string, number>();
  for (const w of wells) {
    const r = wellRank(w, query);
    if (r !== null) hits.push({ w, r });
    if (w.licensee !== null) counts.set(w.licensee, (counts.get(w.licensee) ?? 0) + 1);
  }
  hits.sort((a, b) => a.r - b.r || byCodePoint(a.w.uwi, b.w.uwi));

  const ops: { o: OperatorHit; r: number }[] = [];
  for (const [name, n] of counts) {
    const r = rank(name, query);
    if (r !== null) ops.push({ o: { name, wells: n }, r });
  }
  ops.sort((a, b) => a.r - b.r || byCodePoint(a.o.name, b.o.name));

  return {
    wells: hits.slice(0, WELLS_SHOWN).map((h) => h.w),
    wellTotal: hits.length,
    operators: ops.slice(0, OPERATORS_SHOWN).map((h) => h.o),
    operatorTotal: ops.length,
  };
}

/**
 * Why a found well cannot be drawn on the map at all, or null (F-456-9-D1-02): the map cannot be
 * shown, the layer is off, or one of its filters leaves the well out. A well that is only outside
 * the view gets none: the pick flies the map to it.
 */
export function hiddenWhy(
  w: WellRow,
  filters: readonly AppliedFilter[],
  on: boolean,
  mapMissing: boolean,
  /** The group hiding the Wells, their own eye on (F-495-D1-02). */
  group: string | null = null,
): string | null {
  if (mapMissing) return 'The map cannot be shown';
  if (!on) return group === null ? 'The Wells layer is off' : `Hidden with the group ${group}`;
  // The person's own filters first; a limit from the Formations layer's ticks has its own words
  // (F-475-5b), so a well it hides is never put down to a filter the person did not set.
  if (
    applyFilters(
      filters.filter((f) => f.kind !== 'limit'),
      [w],
    ).length === 0
  )
    return 'Hidden by the layer’s filters';
  return applyFilters(filters, [w]).length === 0
    ? 'Hidden by the limit to a formation under Formations'
    : null;
}
