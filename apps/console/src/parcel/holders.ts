// What a parcel's Land works out (F-552-4): who holds rights in the zones offered on the land around it,
// what else is offered or held on the same land, and whether a parcel sold took in the zones offered
// here. Two rights are set against each other on the Survey's scale of zones (@grain/domain
// rightsDepths.ts), our reading, which needs no model at the place. What is not read is null, never "no".

import { readRights, RIGHTS_SCALE, type RightsReach } from '@grain/domain';

import type { HeldAgreement, HeldLand } from '../api/ground';
import type { SaleParcel } from '../api/landSales';
import { daysUntil, type Day } from '../home/model';
import { companyName } from '../home/names';
import type { Point } from '../home/nearby';
import type { Box } from '../wells/answer';
import { boxOf, shareOver, TOUCH, within } from './ground';

/** How far around the parcel's edge the land held is listed. */
export const LAND_KM = 2;
/** Closer than this the two touch: a road allowance lies between sections, and the files differ a little. */
export const TOUCHING_KM = 0.05;
const KM_A_DEGREE = 111.2;

/** A box with a stretch of land around it. */
export function widened(box: Box, km: number): Box {
  const up = km / KM_A_DEGREE;
  const across =
    up / Math.cos((Math.max(Math.abs(box.south), Math.abs(box.north)) * Math.PI) / 180);
  return {
    west: box.west - across,
    south: box.south - up,
    east: box.east + across,
    north: box.north + up,
  };
}

type Shape = HeldAgreement['shape'] | SaleParcel['shape'];

type Lines = readonly (readonly (readonly [number, number])[])[];
const ringsOf = (shape: Shape): Lines => shape.flat();

/** Kilometres between the edges of two shapes, on a flat sheet laid at the first; 0 where they overlap. */
export function kmBetween(a: Shape, b: Shape): number | null {
  if (!b[0]?.[0]?.[0]) return null;
  // Each piece is tried: one may lie whole inside the other while the rest are apart.
  const inside = (shape: Shape, other: Shape) =>
    shape.some((rings) => {
      const at = rings[0]?.[0];
      return at !== undefined && within(at, other);
    });
  if (inside(a, b) || inside(b, a)) return 0;
  return nearestOf(ringsOf(a), ringsOf(b))?.km ?? null;
}

/** From a parcel's edge to a line: how far, and the line's place nearest it; 0 where it is on the parcel. */
export function kmToLine(shape: Shape, parts: Lines): { km: number; at: Point } | null {
  for (const part of parts) {
    const [first] = part;
    // One that starts outside and comes in crosses the edge, which is found below.
    if (first && within([first[0], first[1]], shape)) return { km: 0, at: [first[0], first[1]] };
  }
  return nearestOf(ringsOf(shape), parts);
}

/** The least way between the sides of two sets of lines, and the place on the second where it ends. */
function nearestOf(a: Lines, b: Lines): { km: number; at: Point } | null {
  const start = a[0]?.[0];
  if (!start) return null;
  const across = KM_A_DEGREE * Math.cos((start[1] * Math.PI) / 180);
  const flat = (lines: Lines) =>
    lines.map((line) =>
      line.map(([x, y]): Point => [(x - start[0]) * across, (y - start[1]) * KM_A_DEGREE]),
    );
  const back = ([x, y]: Point): Point => [start[0] + x / across, start[1] + y / KM_A_DEGREE];
  const [one, two] = [flat(a), flat(b)];
  let least = Infinity;
  let place: Point = [0, 0];
  const sides = (rings: Point[][]) =>
    rings.flatMap((ring) => ring.slice(1).map((to, i): [Point, Point] => [ring[i] ?? to, to]));
  const [mine, theirs] = [sides(one), sides(two)];
  const side = ([a1, a2]: [Point, Point], [x, y]: Point) =>
    Math.sign((a2[0] - a1[0]) * (y - a1[1]) - (a2[1] - a1[1]) * (x - a1[0]));
  /** The place on a side closest to a point. */
  const onto = ([[x1, y1], [x2, y2]]: [Point, Point], [x, y]: Point): Point => {
    const [dx, dy] = [x2 - x1, y2 - y1];
    const long = dx * dx + dy * dy;
    const along = long === 0 ? 0 : Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / long));
    return [x1 + along * dx, y1 + along * dy];
  };
  const take = (from: Point, to: Point) => {
    const km = Math.hypot(from[0] - to[0], from[1] - to[1]);
    if (km < least) [least, place] = [km, to];
  };
  for (const p of mine)
    for (const q of theirs) {
      if (side(p, q[0]) * side(p, q[1]) < 0 && side(q, p[0]) * side(q, p[1]) < 0)
        return { km: 0, at: back(crossing(p, q)) };
      for (const end of q) take(onto(p, end), end);
      for (const end of p) take(end, onto(q, end));
    }
  return Number.isFinite(least) ? { km: least, at: back(place) } : null;
}

/** Where two sides known to cross meet. */
function crossing(
  [[x1, y1], [x2, y2]]: [Point, Point],
  [[x3, y3], [x4, y4]]: [Point, Point],
): Point {
  const t =
    ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) /
    ((x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3));
  return [x3 + t * (x4 - x3), y3 + t * (y4 - y3)];
}

/** A parcel's rights as the notice writes them, tract by tract where it was kept so. */
export const wordsOf = (parcel: SaleParcel): readonly string[] =>
  parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);

type Reaches = ReadonlyMap<number, RightsReach>;
/** The rights on the scale; null when some of their words are not read. */
export function onScale(words: readonly string[]): Reaches | null {
  const { zones, unread } = readRights(words, RIGHTS_SCALE);
  return unread.length > 0 ? null : zones;
}

/**
 * How much of the zones offered other rights take in: every one whole, some, or none. Null when that
 * is not settled: words not read, or the two meet only inside a zone neither has whole.
 */
export function takesIn(offered: Reaches | null, other: Reaches | null): RightsReach | null {
  if (!offered || !other) return null;
  let [whole, some, may] = [true, false, false];
  for (const [zone, here] of offered) {
    if (here === 'none') continue;
    const there = other.get(zone) ?? 'none';
    if (there !== 'all') whole = false;
    if (there === 'none') continue;
    if (here === 'part' && there === 'part') may = true;
    else some = true;
  }
  return some ? (whole ? 'all' : 'part') : may ? null : 'none';
}

export interface AroundHolding {
  agreement: HeldAgreement;
  company: string;
  /** Between the edges. */
  km: number;
  /** Its rights are known to reach a zone offered here; else it could not be settled. */
  settled: boolean;
}
export interface LandAround {
  holdings: AroundHolding[];
  /** Agreements within reach whose rights are in none of the zones offered. */
  otherZones: number;
  /** The notice's own rights were read; when not, every agreement is listed, whatever its depths. */
  read: boolean;
  /** The land loaded reaches all of LAND_KM around. */
  whole: boolean;
}

/** Who holds land beside the parcel, the closest first; null when no land is loaded here. */
export function landAround(parcel: SaleParcel, held: HeldLand): LandAround | null {
  const box = boxOf(parcel);
  const { area } = held;
  if (!box || !area) return null;
  const wide = widened(box, LAND_KM);
  if (box.east < area.west || box.west > area.east) return null;
  if (box.north < area.south || box.south > area.north) return null;
  const offered = onScale(wordsOf(parcel));
  const holdings: AroundHolding[] = [];
  let otherZones = 0;
  for (const agreement of held.agreements) {
    const km = kmBetween(parcel.shape, agreement.shape);
    if (km === null || km > LAND_KM) continue;
    // What lies over the parcel itself is under "Same land, other depths".
    if (km === 0 && (shareOver(parcel, agreement.shape) ?? 1) >= TOUCH) continue;
    const takes = takesIn(offered, onScale(agreement.zone === null ? [] : [agreement.zone]));
    if (takes === 'none') {
      otherZones += 1;
      continue;
    }
    holdings.push({
      agreement,
      company: agreement.holder === null ? '– not given' : companyName(agreement.holder),
      km,
      settled: takes !== null,
    });
  }
  const step = (h: AroundHolding) => (h.km <= TOUCHING_KM ? 0 : h.km);
  return {
    holdings: holdings.sort(
      (a, b) =>
        step(a) - step(b) ||
        // Of two as close, the one that runs out first: "INDEFINITE" sorts after any day.
        (a.agreement.ends ?? '~').localeCompare(b.agreement.ends ?? '~', 'en') ||
        a.agreement.number.localeCompare(b.agreement.number),
    ),
    otherZones,
    read: offered !== null,
    whole:
      !held.truncated &&
      wide.west >= area.west &&
      wide.east <= area.east &&
      wide.south >= area.south &&
      wide.north <= area.north,
  };
}

/** Who holds the most of them, all who hold as many, by name; null when no holder is given. */
export function mostHeld(
  holdings: readonly AroundHolding[],
): { companies: string[]; leases: number } | null {
  const held = new Map<string, number>();
  for (const { agreement, company } of holdings)
    if (agreement.holder !== null) held.set(company, (held.get(company) ?? 0) + 1);
  const leases = Math.max(0, ...held.values());
  if (leases === 0) return null;
  const companies = [...held].filter(([, n]) => n === leases).map(([name]) => name);
  return { companies: companies.sort((a, b) => a.localeCompare(b)), leases };
}

/** The other parcels on offer that lie over the same land, the soonest sale first. */
export function offeredHere(parcel: SaleParcel, coming: readonly SaleParcel[]): SaleParcel[] {
  const box = boxOf(parcel);
  if (!box) return [];
  return coming
    .filter((p) => {
      if (p.id === parcel.id || p.status !== null) return false;
      const there = boxOf(p);
      if (!there || there.west > box.east || there.east < box.west) return false;
      if (there.south > box.north || there.north < box.south) return false;
      return (shareOver(parcel, p.shape) ?? 0) >= TOUCH;
    })
    .sort(
      (a, b) => a.saleDate.localeCompare(b.saleDate) || a.contractNo.localeCompare(b.contractNo),
    );
}

/** A year ahead is near enough to count the months. */
const SOON_DAYS = 365;
export type Runs = { text: string; soon: boolean } | null;
/** "5 months" to an agreement's own last day, "Past" after it; null when it has none, or it is far off. */
export function runsOut(ends: string | null, today: Day): Runs {
  if (ends === null || !/^\d/.test(ends)) return null;
  const days = daysUntil(ends, today);
  if (days < 0) return { text: 'Past', soon: false };
  if (days > SOON_DAYS) return null;
  const months = Math.floor(days / 30.4);
  return {
    text:
      days === 0
        ? 'Today'
        : months < 1
          ? `${String(days)} ${days === 1 ? 'day' : 'days'}`
          : `${String(months)} ${months === 1 ? 'month' : 'months'}`,
    soon: true,
  };
}
