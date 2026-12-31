// What Access says of the ground around a parcel (F-557-6): the nearest road on Alberta's map, the nearest
// that only the picture shows, the cleared sites, and the First Nations reserves. No record of its own.
// "None" is said only of land that was read: farmland, cloud and land outside the load are not.

import { GROUND_KM, PICTURE_ZOOM } from '@grain/domain';

import type { GroundSite, OnGround, Reserve } from '../api/onGround';
import type { SaleParcel } from '../api/landSales';
import { fullDay } from '../home/model';
import type { Point } from '../home/nearby';
import type { Box } from '../wells/answer';
import { boxOf, within } from './ground';
import { kmBetween, kmToLine, widened } from './holders';

/** How far the reserves are known around the land asked about (the contract). */
export const RESERVES_KM = 50;
const KM_A_DEGREE = 111.2;
/** The load may draw its edge a little differently: a square touched only there is not missed. */
const EDGE_KM = 0.2;

const SQUARES = 2 ** PICTURE_ZOOM;
/** A place in squares of the picture, from the world's north-west corner. */
const squareAt = ([lon, lat]: Point): Point => [
  ((lon + 180) / 360) * SQUARES,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * SQUARES,
];
export const placeOf = ([x, y]: Point): Point => [
  (x / SQUARES) * 360 - 180,
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / SQUARES))) * 180) / Math.PI,
];

export interface FoundRoad {
  /** The day of its picture or of its drawing; null when not given. */
  seen: string | null;
  /** From the parcel's edge, straight; 0 on the parcel. */
  km: number;
  at: Point;
  /** How much of such road lies on the parcel. */
  inside: number;
}
export interface FoundSite extends GroundSite {
  id: string;
  km: number;
}
export interface FoundReserve extends Reserve {
  id: string;
  km: number;
}
export interface GroundNear {
  /** All of GROUND_KM around the parcel was in the load. */
  whole: boolean;
  truncated: boolean;
  /** The share of the ground read, of the squares the parcel lies in, and of all within GROUND_KM. */
  here: number;
  around: number;
  /** A clear picture was found of some of the parcel. */
  clear: boolean;
  /** The first and the last day of the pictures within GROUND_KM; null when there is none. */
  seen: { from: string; to: string } | null;
  mapped: FoundRoad | null;
  /** On no map: only the picture shows it. */
  unmapped: FoundRoad | null;
  /** Nearest first. */
  sites: { listed: FoundSite[]; unlisted: FoundSite[] };
  /** Within RESERVES_KM, nearest first, each once. */
  reserves: FoundReserve[];
}

/** Kilometres of some lines that lie inside a shape, by short steps along them. */
export function kmInside(shape: SaleParcel['shape'], parts: readonly Point[][]): number {
  let km = 0;
  for (const part of parts)
    part.slice(1).forEach(([x, y], i) => {
      const [u, v] = part[i] ?? [x, y];
      const long = Math.hypot((x - u) * Math.cos((y * Math.PI) / 180), y - v) * KM_A_DEGREE;
      const steps = Math.max(1, Math.ceil(long / 0.02));
      for (let k = 0; k < steps; k += 1) {
        const t = (k + 0.5) / steps;
        if (within([u + (x - u) * t, v + (y - v) * t], shape)) km += long / steps;
      }
    });
  return km;
}

const touches = (parts: readonly Point[][], box: Box) => {
  const all = parts.flat();
  const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
  return (
    Math.min(...xs) <= box.east &&
    Math.max(...xs) >= box.west &&
    Math.min(...ys) <= box.north &&
    Math.max(...ys) >= box.south
  );
};

/** The squares a box touches. */
function squaresOf({ west, south, east, north }: Box): string[] {
  const [x0, y0] = squareAt([west, north]);
  const [x1, y1] = squareAt([east, south]);
  const keys: string[] = [];
  for (let x = Math.floor(x0); x <= Math.floor(x1); x += 1)
    for (let y = Math.floor(y0); y <= Math.floor(y1); y += 1)
      keys.push(`${String(x)}/${String(y)}`);
  return keys;
}

export function groundNear(parcel: SaleParcel, ground: OnGround): GroundNear | null {
  const box = boxOf(parcel);
  if (!box) return null;
  const wide = widened(box, GROUND_KM);
  const squares = new Map(ground.squares.map((s) => [`${String(s.x)}/${String(s.y)}`, s]));
  const [here, around] = [box, widened(box, GROUND_KM - EDGE_KM)].map(squaresOf) as [
    string[],
    string[],
  ];
  const share = (keys: readonly string[]) =>
    keys.reduce((sum, key) => sum + (squares.get(key)?.read ?? 0), 0) / keys.length;
  const days = [...here, ...around].flatMap((key) => squares.get(key)?.seen ?? []).sort();
  const [from, to] = [days[0], days.at(-1)];
  const nearest = (source: 'map' | 'picture'): FoundRoad | null => {
    let best: Omit<FoundRoad, 'inside'> | null = null;
    let inside = 0;
    for (const road of ground.roads) {
      if (road.source !== source || road.parts.length === 0 || !touches(road.parts, wide)) continue;
      const way = kmToLine(parcel.shape, road.parts);
      if (way === null || way.km > GROUND_KM) continue;
      if (best === null || way.km < best.km) best = { ...way, seen: road.seen };
      if (way.km === 0) inside += kmInside(parcel.shape, road.parts);
    }
    return best && { ...best, inside };
  };
  const sites = ground.sites
    .flatMap((site, i): FoundSite[] => {
      const way = kmToLine(parcel.shape, [[site.at, site.at]]);
      return way === null || way.km > GROUND_KM
        ? []
        : [{ ...site, id: `cleared:${String(i)}`, km: way.km }];
    })
    .sort((a, b) => a.km - b.km);
  const reserves = new Map<string, FoundReserve>();
  for (const r of ground.reserves) {
    const km = kmBetween(parcel.shape, r.shape);
    if (km === null || km > RESERVES_KM) continue;
    const id = `reserve:${r.name}:${r.nation}`;
    const before = reserves.get(id);
    // One reserve can be several pieces of land.
    reserves.set(id, {
      ...{ id, name: r.name, nation: r.nation },
      km: Math.min(km, before?.km ?? Infinity),
      shape: [...(before?.shape ?? []), ...r.shape],
    });
  }
  return {
    whole: around.every((key) => squares.has(key)),
    truncated: ground.truncated,
    here: share(here),
    around: share(around),
    clear: here.some((key) => typeof squares.get(key)?.seen === 'string'),
    seen: from !== undefined && to !== undefined ? { from, to } : null,
    mapped: nearest('map'),
    unmapped: nearest('picture'),
    sites: {
      listed: sites.filter((s) => s.wells > 0),
      unlisted: sites.filter((s) => s.wells === 0),
    },
    reserves: [...reserves.values()].sort((a, b) => a.km - b.km),
  };
}

/** Nearly all of it was read; too little of it to say anything. */
const ENOUGH = 0.9;
const LITTLE = 0.1;
export const wasRead = (share: number) => share >= LITTLE;
/** What nothing found means, by how much of the land was read. */
export const noneSeen = (share: number) =>
  share >= ENOUGH ? 'None' : wasRead(share) ? 'None seen' : 'Not read';
export const allRead = (share: number) => share >= ENOUGH;

/** "Aug 16, 2026", or "Jul 15 to …" where the parcel lies in pictures of two days. */
export const seenText = ({ from, to }: { from: string; to: string }) =>
  from === to ? fullDay(to) : `${fullDay(from)} to ${fullDay(to)}`;
