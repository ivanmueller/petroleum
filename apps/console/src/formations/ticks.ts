// What the editor offers to tick under a formation, and its counts (F-475-5b, F-484). Counts are of
// the wells in view that were received (a truncated answer says so elsewhere), by the same rules the
// limit applies: a well is of a formation when its surface hole lies inside the formation's outline,
// and counts for a zone when it lies inside the zone's ring too. Pure functions.

import type { WellRow } from '../wells/answer';
import type { Polygon, Zone } from './answer';
import { inOutline, inRing, poolKey } from './limit';

export interface PoolOption {
  /** `poolKey`: the field's code and the pool's code together. */
  key: string;
  fieldCode: number;
  code: number;
  /** "Pool 1001 Name", or "Pool 1001" when no loaded well names it; with the field's name when another pool listed has the same code. */
  name: string;
  /** Wells inside the formation's outline and of this pool among those in view. */
  wells: number;
}

/**
 * The pools of a formation among the wells in view, by field and pool code together; a pool ticked
 * that the wells in view no longer hold stays in the list with 0, so it can be unticked. A well with
 * no pool code or no field code has no pool to tick. Pools that share a pool code across fields are
 * told apart by the field's name (or its code when no loaded well names it).
 */
export function poolOptions(
  wells: readonly WellRow[],
  outline: readonly Polygon[] | null,
  ticked: readonly string[],
): PoolOption[] {
  const found = new Map<
    string,
    { field: number; code: number; wells: number; name: string | null; fieldName: string | null }
  >();
  for (const w of wells) {
    const key = poolKey(w);
    if (outline === null || key === null || !w.surface || !inOutline(w.surface, outline)) continue;
    const at = found.get(key) ?? {
      field: w.fieldCode ?? 0,
      code: w.poolCode ?? 0,
      wells: 0,
      name: null,
      fieldName: null,
    };
    at.wells += 1;
    at.name ??= w.poolName;
    at.fieldName ??= w.fieldName;
    found.set(key, at);
  }
  for (const k of ticked) {
    if (found.has(k)) continue;
    const [f, c] = k.split(':').map(Number);
    found.set(k, { field: f ?? 0, code: c ?? 0, wells: 0, name: null, fieldName: null });
  }
  const sharing = new Map<number, number>();
  for (const v of found.values()) sharing.set(v.code, (sharing.get(v.code) ?? 0) + 1);
  return [...found.entries()]
    .sort((a, b) => a[1].field - b[1].field || a[1].code - b[1].code)
    .map(([key, v]) => {
      const base = v.name ? `Pool ${String(v.code)} ${v.name}` : `Pool ${String(v.code)}`;
      const apart = (sharing.get(v.code) ?? 0) > 1;
      return {
        key,
        fieldCode: v.field,
        code: v.code,
        name: apart ? `${base}, ${v.fieldName ?? `field ${String(v.field)}`}` : base,
        wells: v.wells,
      };
    });
}

/** How many wells in view each zone of a formation holds, in the zones' order. */
export function zoneWells(
  zones: readonly Zone[],
  wells: readonly WellRow[],
  outline: readonly Polygon[] | null,
): number[] {
  const of = wells.filter((w) => outline !== null && w.surface && inOutline(w.surface, outline));
  return zones.map((z) =>
    of.reduce((n, w) => (w.surface && inRing(w.surface, z.ring) ? n + 1 : n), 0),
  );
}
