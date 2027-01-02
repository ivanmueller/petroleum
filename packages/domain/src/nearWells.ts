// The wells around a place, whatever their zone (F-569-5): when every producing well there is known to
// be loaded, and when a zone's wells there may be counted, or said to be none. One set of rules for
// every page. Not known is never "none".

import { kilometresApart } from './st37';
import { commingledZones, zoneOfWellPool, type CommingledZones } from './wellMonths';

type At = readonly [number, number];

/** A place every producing well within `km` of was loaded for (`petro.st37_circles`). */
export interface WellCircle {
  at: At;
  km: number;
}
export interface AskedBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A degree of latitude on the sphere of `kilometresApart`. */
const DEGREE_KM = (6_371 * Math.PI) / 180;

/** Whether a box holds every point within `km` of a place. */
export function boxHolds(box: AskedBox, [x, y]: At, km: number): boolean {
  const up = km / DEGREE_KM;
  // Where the circle is widest is a little toward the pole from its middle.
  const widest = Math.sin((up * Math.PI) / 180) / Math.cos((y * Math.PI) / 180);
  if (!(widest >= 0 && widest < 1)) return false;
  const across = (Math.asin(widest) * 180) / Math.PI;
  return (
    box.south <= y - up && box.north >= y + up && box.west <= x - across && box.east >= x + across
  );
}

/**
 * Whether every producing well within `km` of a place is in an answer asked for by `box`, when the
 * answer is not cut off: the whole search lies in one circle, so a middle inside one is not enough
 * (F-569-4-D1-03), and in the box, which leaves out the wells beyond it (F-569-5-D1-01).
 */
export const coveredBy = (
  circles: readonly WellCircle[],
  box: AskedBox,
  at: At,
  km: number,
): boolean => boxHolds(box, at, km) && circles.some((c) => kilometresApart(c.at, at) + km <= c.km);

/** Where a producing well makes from, of the zones present. */
export type WellPlace =
  | { kind: 'zone'; zone: number }
  /** Several pools, one volume: in no zone's count, middle or chart. */
  | ({ kind: 'mixed' } & CommingledZones)
  | { kind: 'unsettled' };

export function placeOfWell(
  well: { poolCode: number | null; poolName: string | null; pools: readonly string[] | null },
  present: ReadonlySet<number>,
): WellPlace {
  // Before any zone rule: a play's own pool code may be a commingled pool's.
  const mixed = commingledZones(well.poolName, well.pools ?? [], present);
  if (mixed) return { kind: 'mixed', ...mixed };
  const zone = zoneOfWellPool(well, present);
  return zone === null ? { kind: 'unsettled' } : { kind: 'zone', zone };
}

/**
 * Whether the wells found in one zone alone are all there are, so that none may be said, or a whole
 * count: every producing well there is in `places` (`whole`), and no other of them could be in it.
 */
export const countsWhole = (places: readonly WellPlace[], zone: number, whole: boolean): boolean =>
  whole &&
  places.every(
    (p) => p.kind === 'zone' || (p.kind === 'mixed' && p.whole && !p.zones.includes(zone)),
  );
