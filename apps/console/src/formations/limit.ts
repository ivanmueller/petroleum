// The pool and zone ticks that limit the wells (F-475-5b; the contract, section 3a). Pure
// functions: the ticks of a workspace and the zones its formations hold now give one filter, which
// the wells layer applies with its other filters (wells/filters.ts), so the map, the legend, the
// table and the counts cannot disagree. Nothing here is sent anywhere or kept.

import type { WellRow } from '../wells/answer';
import type { Point, Ring } from './answer';
import type { FormationItem } from './useFormations';

/** What is ticked under one formation: pools by their code, zones by their place in its list. */
export interface FormationTicks {
  pools: readonly number[];
  zones: readonly number[];
}

/** The ticks of every formation, by key. A formation absent from it has none ticked. */
export type FormsLimit = Readonly<Record<string, FormationTicks>>;

export const NO_LIMIT: FormsLimit = {};

/** One formation with at least one tick. */
export interface LimitPart {
  formation: string;
  /** Pool codes ticked; none means any pool. */
  pools: readonly number[];
  /**
   * `null`: no zone is ticked, any place. A list: the rings of the zones ticked that the formation
   * holds now; an empty one (a zone not loaded, not available, or gone) lets no well through.
   */
  zones: readonly Ring[] | null;
}

export interface LimitFilter {
  kind: 'limit';
  /** At least one; a well passes when any part lets it through. */
  parts: readonly LimitPart[];
}

/** Even-odd ray casting on `[lon, lat]` degrees; a point on an edge may fall either way. */
export function inRing(p: Point, ring: Ring): boolean {
  const [x, y] = p;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i];
    const b = ring[j];
    if (!a || !b) continue;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
  }
  return inside;
}

/** Does this part let the well through? */
export function partPasses(part: LimitPart, w: WellRow): boolean {
  if (w.formation !== part.formation) return false;
  if (part.pools.length > 0 && (w.poolCode === null || !part.pools.includes(w.poolCode)))
    return false;
  if (part.zones === null) return true;
  const at = w.surface;
  return at !== null && part.zones.some((ring) => inRing(at, ring));
}

export const limitPasses = (f: LimitFilter, w: WellRow): boolean =>
  f.parts.some((p) => partPasses(p, w));

/**
 * The filter the ticks make, or null when nothing limits the wells. A limit is live only while the
 * Formations layer is on and the formation is among those switched on; a formation switched off keeps
 * its ticks but limits nothing. A tick of a zone that is not held limits to nothing, never to more.
 */
export function buildLimit(
  layerOn: boolean,
  shown: readonly string[],
  limit: FormsLimit,
  items: Readonly<Record<string, FormationItem>> | null,
): LimitFilter | null {
  if (!layerOn) return null;
  const parts: LimitPart[] = [];
  for (const key of shown) {
    const t = limit[key];
    if (!t || (t.pools.length === 0 && t.zones.length === 0)) continue;
    let zones: Ring[] | null = null;
    if (t.zones.length > 0) {
      const item = items?.[key];
      const held = item?.phase === 'ready' ? item.answer.zones : null;
      zones = [];
      for (const n of t.zones) {
        const z = held?.[n];
        if (z) zones.push(z.ring);
      }
    }
    parts.push({ formation: key, pools: t.pools, zones });
  }
  return parts.length === 0 ? null : { kind: 'limit', parts };
}

/** The ticks of one formation, with a list replaced; a formation left with none is dropped. */
export function withTicks(
  limit: FormsLimit,
  key: string,
  change: Partial<FormationTicks>,
): FormsLimit {
  const now = limit[key] ?? { pools: [], zones: [] };
  const next = { ...now, ...change };
  const rest = Object.fromEntries(Object.entries(limit).filter(([k]) => k !== key));
  return next.pools.length === 0 && next.zones.length === 0 ? rest : { ...rest, [key]: next };
}
