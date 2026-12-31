// What is on the ground around a parcel (F-557-6; docs/contracts/map-workspace.md, section 3): the roads
// on Alberta's map, the roads and cleared sites read from a satellite picture, the First Nations
// reserves (`GET /petroleum/ground`), and the picture itself (`/ground/pictures`). An answer out of
// shape is refused whole, never used in part.

import { decodeParts } from '@grain/domain';

import type { Point } from '../home/nearby';
import type { Outline } from '../home/model';

/** One square of the picture, of zoom PICTURE_ZOOM. */
export interface GroundSquare {
  x: number;
  y: number;
  /** The picture's day; null where no clear picture was found. */
  seen: string | null;
  /** The share of it that could be read: farmland, cloud and shadow cannot. */
  read: number;
}
export interface GroundRoad {
  /** Alberta's map, or only the picture. */
  source: 'map' | 'picture';
  kind: 'paved' | 'gravel' | 'trail' | null;
  /** The day of its picture, or the day the province drew it; null when not given. */
  seen: string | null;
  parts: Point[][];
}
export interface GroundSite {
  /** The day of its own picture: the land around a parcel can lie in pictures of several days. */
  seen: string;
  at: Point;
  hectares: number;
  /** The regulator's wells listed on it. */
  wells: number;
}
export interface Reserve {
  name: string;
  nation: string;
  shape: Outline['shape'];
}
export interface OnGround {
  loadedAt: string;
  /** The day of the regulator's list the sites were set against, or null when it came undated. */
  wellsDate: string | null;
  squares: GroundSquare[];
  roads: GroundRoad[];
  /** More roads are here than were sent; those on no map come first. */
  truncated: boolean;
  sites: GroundSite[];
  /** Every one within 50 km of the land asked about. */
  reserves: Reserve[];
}
export interface PictureSquare {
  x: number;
  y: number;
  jpeg: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isWhole = (v: unknown): v is number => Number.isSafeInteger(v);
const isWholes = (v: unknown): v is number[] => Array.isArray(v) && v.every(isWhole);
const isPoint = (v: unknown): v is Point =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n));
const isShape = (v: unknown): v is Outline['shape'] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((p) => Array.isArray(p) && p.every((r) => Array.isArray(r) && r.every(isPoint)));
const KINDS = ['paved', 'gravel', 'trail', null] as const;

export function parseOnGround(body: unknown): OnGround | 'none' | null {
  if (!isRecord(body) || typeof body.truncated !== 'boolean') return null;
  const { load, squares, roads, sites, reserves } = body;
  if (![squares, roads, sites, reserves].every(Array.isArray)) return null;
  if (load === null) return 'none';
  if (!isRecord(load) || typeof load.loadedAt !== 'string') return null;
  if (load.wellsDate !== null && !isDay(load.wellsDate)) return null;
  if (Number.isNaN(Date.parse(load.loadedAt))) return null;
  const answer: OnGround = {
    loadedAt: load.loadedAt,
    wellsDate: load.wellsDate,
    truncated: body.truncated,
    ...{ squares: [], roads: [], sites: [], reserves: [] },
  };
  for (const s of squares as unknown[]) {
    if (!isRecord(s) || !isWhole(s.x) || !isWhole(s.y)) return null;
    if (!(s.seen === null || isDay(s.seen)) || typeof s.read !== 'number') return null;
    if (!(s.read >= 0 && s.read <= 1)) return null;
    answer.squares.push({ x: s.x, y: s.y, seen: s.seen, read: s.read });
  }
  for (const r of roads as unknown[]) {
    if (!isRecord(r) || (r.source !== 'map' && r.source !== 'picture')) return null;
    const kind = KINDS.find((k) => k === r.kind);
    if (!(r.seen === null || isDay(r.seen))) return null;
    if (kind === undefined || !isWholes(r.path) || !isWholes(r.breaks)) return null;
    answer.roads.push({
      source: r.source,
      kind,
      seen: r.seen,
      parts: decodeParts(r.path, r.breaks),
    });
  }
  for (const s of sites as unknown[]) {
    if (!isRecord(s) || !isPoint(s.at) || !isDay(s.seen) || !isWhole(s.wells) || s.wells < 0)
      return null;
    if (typeof s.hectares !== 'number' || !(s.hectares > 0)) return null;
    answer.sites.push({ seen: s.seen, at: s.at, hectares: s.hectares, wells: s.wells });
  }
  for (const r of reserves as unknown[]) {
    if (!isRecord(r) || typeof r.name !== 'string' || typeof r.nation !== 'string') return null;
    if (!isShape(r.shape)) return null;
    answer.reserves.push({ name: r.name, nation: r.nation, shape: r.shape });
  }
  return answer;
}

export function parsePictures(body: unknown): PictureSquare[] | null {
  if (!isRecord(body) || !Array.isArray(body.squares)) return null;
  const squares: PictureSquare[] = [];
  for (const s of body.squares as unknown[]) {
    if (!isRecord(s) || !isWhole(s.x) || !isWhole(s.y) || typeof s.jpeg !== 'string') return null;
    if (!/^[A-Za-z0-9+/]+=*$/.test(s.jpeg)) return null;
    squares.push({ x: s.x, y: s.y, jpeg: s.jpeg });
  }
  return squares;
}
