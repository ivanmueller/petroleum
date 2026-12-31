import {
  parseBbox,
  PICTURE_ZOOM,
  unpackLandShape,
  type Bbox,
  type LandShape,
  type RoadKind,
} from '@grain/domain';

import type { GroundRows, SquareSpan } from './petro-ground-db';

/** The Worker's ground routes need this oil and gas schema (20261231010000). */
export const GROUND_SCHEMA_VERSION = 38;

/** The widest box answered: a parcel and the land around it, never a region. */
export const GROUND_BOX = { width: 0.8, height: 0.5 };
/** The most mapped and seen roads one answer gives, those seen on a picture first. */
export const GROUND_ROADS_MAX = 6000;
/** How far past the box the reserves are given, in kilometres: "none within 50 km" is then known. */
export const RESERVES_KM = 50;

const NEEDED = 'bbox must be west,south,east,north in degrees.';

/** The box asked for, or a sentence saying what is wrong with it. */
export function parseGroundBox(raw: string | undefined): Bbox | string {
  const box = parseBbox(raw ?? '');
  if (box === null) return NEEDED;
  if (box.east - box.west > GROUND_BOX.width || box.north - box.south > GROUND_BOX.height)
    return `bbox must be at most ${String(GROUND_BOX.width)} by ${String(GROUND_BOX.height)} degrees.`;
  // Alberta and a little around it.
  if (box.west < -121 || box.east > -109 || box.south < 48 || box.north > 61)
    return 'bbox must be in Alberta.';
  return box;
}

/** The picture's squares a box touches. */
export function squareSpan({ west, south, east, north }: Bbox): SquareSpan {
  const n = 2 ** PICTURE_ZOOM;
  const x = (lon: number) => Math.floor(((lon + 180) / 360) * n);
  const y = (lat: number) =>
    Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  return { west: x(west), north: y(north), east: x(east), south: y(south) };
}

export function reservesReach({ west, south, east, north }: Bbox): Bbox {
  const up = RESERVES_KM / 111.2;
  const over = up / Math.cos((north * Math.PI) / 180);
  return { west: west - over, south: south - up, east: east + over, north: north + up };
}

export interface GroundAnswer {
  load: GroundRows['load'];
  /** The picture's squares loaded here; `seen` null where no clear picture was found. */
  squares: { x: number; y: number; seen: string | null; read: number }[];
  roads: {
    source: 'map' | 'picture';
    kind: RoadKind | null;
    seen: string | null;
    path: number[];
    breaks: number[];
  }[];
  /** More roads are here than are sent. */
  truncated: boolean;
  sites: { seen: string; at: [number, number]; hectares: number; wells: number }[];
  reserves: { code: string; name: string; nation: string; shape: LandShape }[];
}

/** Throws when a stored shape does not unpack: a reserve is never left out unsaid. */
export function groundAnswer(rows: GroundRows, limit = GROUND_ROADS_MAX): GroundAnswer {
  return {
    load: rows.load,
    squares: rows.squares.map(({ x, y, seen, read_share: read }) => ({ x, y, seen, read })),
    roads: rows.roads.slice(0, limit) as GroundAnswer['roads'],
    truncated: rows.roads.length > limit,
    sites: rows.sites.map(({ seen, lon, lat, hectares, wells }) => ({
      ...{ seen, at: [lon, lat] as [number, number], hectares, wells },
    })),
    reserves: rows.reserves.map(({ code, name, nation, path, rings }) => {
      const shape = unpackLandShape(path, rings);
      if (shape === null) throw new Error('A stored reserve does not unpack.');
      return { code, name, nation, shape };
    }),
  };
}
