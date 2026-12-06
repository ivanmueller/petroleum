// The limit of the wells to a formation, with its pool and zone ticks (F-475-5b, F-484; the
// contract, section 3a). A formation limits the wells only while its own tick "Limit the wells to"
// is on (F-484): the formation is otherwise only drawn, and the wells outside it stay. A well is of
// a formation when its surface hole lies inside the outline held for it, never by a field of the
// row. Pure functions: the ticks of a workspace and what its formations hold now give one filter, which
// the wells layer applies with its other filters (wells/filters.ts), so the map, the legend, the
// table and the counts cannot disagree. Nothing here is sent anywhere or kept.

import type { WellRow } from '../wells/answer';
import type { Point, Polygon, Ring } from './answer';
import type { FormationItem } from './useFormations';

/**
 * A pool's key: the field's code and the pool's code together, since the same pool code is used in
 * many fields (ST103; F-485). Null when either is missing: a well with no key has no pool to tick,
 * and a missing code is never read as zero.
 */
export function poolKey(w: Pick<WellRow, 'poolCode' | 'fieldCode'>): string | null {
  const field = w.fieldCode ?? null;
  return field === null || w.poolCode === null ? null : `${String(field)}:${String(w.poolCode)}`;
}

/** What is set under one formation: the limit itself, then pools by key and zones by place. */
export interface FormationTicks {
  /** The limit to the formation is on (F-484); the two lists below refine it and mean nothing without it. */
  only: boolean;
  pools: readonly string[];
  zones: readonly number[];
}

/** The ticks of every formation, by key. A formation absent from it has none ticked. */
export type FormsLimit = Readonly<Record<string, FormationTicks>>;

export const NO_LIMIT: FormsLimit = {};

/** One formation with at least one tick. */
export interface LimitPart {
  formation: string;
  /**
   * The formation's outline as held now. `null` (loading, failed, not held): no well passes, never
   * more than the formation holds.
   */
  outline: readonly Polygon[] | null;
  /** Pool keys ticked (`poolKey`); none means any pool. */
  pools: readonly string[];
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

type Box = [number, number, number, number];
const boxes = new WeakMap<readonly Polygon[], Box[]>();
const memo = new WeakMap<readonly Polygon[], WeakMap<Point, boolean>>();

function boxesOf(outline: readonly Polygon[]): Box[] {
  let b = boxes.get(outline);
  if (!b) {
    b = outline.map((poly) => {
      const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of poly[0] ?? []) {
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
      }
      return box;
    });
    boxes.set(outline, b);
  }
  return b;
}

/**
 * Is the point inside the outline: inside some polygon's outer ring and in none of its holes. The
 * answer is kept per outline and point (both are objects that live as long as what was loaded), and a
 * polygon's box is tried first, so a pass over thousands of wells is made once.
 */
export function inOutline(p: Point, outline: readonly Polygon[]): boolean {
  let m = memo.get(outline);
  if (!m) {
    m = new WeakMap();
    memo.set(outline, m);
  }
  const known = m.get(p);
  if (known !== undefined) return known;
  const bs = boxesOf(outline);
  const found = outline.some((poly, i) => {
    const b = bs[i];
    if (!b || p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) return false;
    const [outer, ...holes] = poly;
    return outer !== undefined && inRing(p, outer) && !holes.some((h) => inRing(p, h));
  });
  m.set(p, found);
  return found;
}

/** Does this part let the well through? */
export function partPasses(part: LimitPart, w: WellRow): boolean {
  if (part.outline === null || w.surface === null || !inOutline(w.surface, part.outline))
    return false;
  if (part.pools.length > 0) {
    const key = poolKey(w);
    if (key === null || !part.pools.includes(key)) return false;
  }
  if (part.zones === null) return true;
  const at = w.surface;
  return part.zones.some((ring) => inRing(at, ring));
}

export const limitPasses = (f: LimitFilter, w: WellRow): boolean =>
  f.parts.some((p) => partPasses(p, w));

/**
 * The filter the limits make, or null when nothing limits the wells. A limit is live only while the
 * Formations layer is on, the formation is among those switched on and its own tick is on; a
 * formation switched off keeps its settings but limits nothing. An outline or a zone that is not held
 * limits to nothing, never to more.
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
    if (!t?.only) continue;
    const own = items?.[key];
    const outline = own?.phase === 'ready' ? own.answer.outline : null;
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
    parts.push({ formation: key, outline, pools: t.pools, zones });
  }
  return parts.length === 0 ? null : { kind: 'limit', parts };
}

/** The settings of one formation, with a part replaced; a formation left with none is dropped. */
export function withTicks(
  limit: FormsLimit,
  key: string,
  change: Partial<FormationTicks>,
): FormsLimit {
  const now = limit[key] ?? { only: false, pools: [], zones: [] };
  const next = { ...now, ...change };
  const rest = Object.fromEntries(Object.entries(limit).filter(([k]) => k !== key));
  return !next.only && next.pools.length === 0 && next.zones.length === 0
    ? rest
    : { ...rest, [key]: next };
}
