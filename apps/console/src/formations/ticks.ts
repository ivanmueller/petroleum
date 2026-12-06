// What the editor offers to tick under a formation, and its counts (F-475-5b). Counts are of the
// wells in view that were received (a truncated answer says so elsewhere), by the same rules the
// limit applies: a well counts for a zone when it is of that formation and its surface hole lies
// inside the zone's ring. Pure functions.

import type { WellRow } from '../wells/answer';
import type { Zone } from './answer';
import { inRing } from './limit';

export interface PoolOption {
  code: number;
  /** "Pool 1001 Name", or "Pool 1001" when no loaded well names it. */
  name: string;
  /** Wells of this formation and pool among those in view. */
  wells: number;
}

/**
 * The pools of a formation among the wells in view, by code; a pool ticked that the wells in view no
 * longer hold stays in the list with 0, so it can be unticked. A well with no pool code has no
 * pool to tick.
 */
export function poolOptions(
  wells: readonly WellRow[],
  formation: string,
  ticked: readonly number[],
): PoolOption[] {
  const found = new Map<number, { wells: number; name: string | null }>();
  for (const w of wells) {
    if (w.formation !== formation || w.poolCode === null) continue;
    const at = found.get(w.poolCode) ?? { wells: 0, name: null };
    at.wells += 1;
    at.name ??= w.poolName;
    found.set(w.poolCode, at);
  }
  for (const c of ticked) if (!found.has(c)) found.set(c, { wells: 0, name: null });
  return [...found.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([code, v]) => ({
      code,
      name: v.name ? `Pool ${String(code)} ${v.name}` : `Pool ${String(code)}`,
      wells: v.wells,
    }));
}

/** How many wells in view each zone of a formation holds, in the zones' order. */
export function zoneWells(
  zones: readonly Zone[],
  wells: readonly WellRow[],
  formation: string,
): number[] {
  const of = wells.filter((w) => w.formation === formation && w.surface !== null);
  return zones.map((z) =>
    of.reduce((n, w) => (w.surface && inRing(w.surface, z.ring) ? n + 1 : n), 0),
  );
}
