// The made-up pipelines (F-456-10; the contract, section 5): served with the app, open to anyone,
// which is allowed only because none is real. Generated from a fixed seed, so every load of the
// page draws the same lines, over the made-up wells' area. Identifiers that cannot be real ones
// (F-451's rule): every licence number begins with X; made-up companies and dates.
//
// A square is answered as the Worker answers it (apps/api/src/petro-pipelines.ts and
// petro-pipelines-db.ts): the segments whose box meets the square; at a level with a size rule,
// only those of at least its diameter or at least its length (every segment when both are 0,
// F-456-10-D1-01); thinned by the level's distance, a segment left with under two points dropped;
// at most PIPELINE_SQUARE_MAX, the largest first, with `truncated` beyond.

import {
  decodeParts,
  encodeParts,
  PIPELINE_LEVELS,
  PIPELINE_STATUSES,
  thinParts,
  tileBounds,
  type PipelineLevel,
  type PipelineParts,
} from '@grain/domain';

import type { Box } from '../wells/answer';
import {
  PIPELINE_SQUARE_MAX,
  type PipelineLoad,
  type PipelineSquareAnswer,
  type PipelinesSource,
  type PipelineTuple,
} from './answer';

/** One made-up segment, as the database would hold it. */
export interface MadeUpSegment {
  id: number;
  licence: string;
  line: string | null;
  status: string | null;
  substance: string | null;
  company: { code: string | null; name: string | null } | null;
  diameterMm: number | null;
  lengthKm: number | null;
  path: number[];
  breaks: number[];
}

/** A small seeded generator (mulberry32): the same numbers on every load, never Math.random. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMPANIES = [
  { code: 'X0A1', name: 'Example Pipelines Ltd.' },
  { code: 'X0B2', name: 'Sample Midstream Inc.' },
  { code: 'X0C3', name: 'Placeholder Gathering Corp.' },
] as const;
// Every kind the map draws (F-515), "Nitrogen" among them as a substance outside the named groups.
const SUBSTANCES = [
  'Natural Gas',
  'Crude Oil',
  'Oil-Well Effluent',
  'Salt Water',
  'Sour Natural Gas',
  'Condensate',
  'Fresh Water',
  'Nitrogen',
] as const;
const DIAMETERS = [60.3, 88.9, 114.3, 168.3, 219.1, 273.1, 323.9, null] as const;

export const MADE_UP_PIPELINE_COUNT = 48;

/** About how long a line is, in kilometres (for the made-up records' length only). */
function lengthKm(parts: PipelineParts): number {
  let km = 0;
  for (const part of parts)
    for (let i = 1; i < part.length; i += 1) {
      const [a, b] = [part[i - 1], part[i]];
      if (!a || !b) continue;
      const dx = (b[0] - a[0]) * 111.32 * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
      const dy = (b[1] - a[1]) * 110.57;
      km += Math.hypot(dx, dy);
    }
  return Math.round(km * 1000) / 1000;
}

function generate(): MadeUpSegment[] {
  const next = seeded(45610);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const segments: MadeUpSegment[] = [];
  for (let i = 0; i < MADE_UP_PIPELINE_COUNT; i += 1) {
    // A walk of a few points from a start inside the made-up wells' area.
    const walk = (lon: number, lat: number, points: number, step: number) => {
      const part: [number, number][] = [[lon, lat]];
      let heading = next() * Math.PI * 2;
      for (let k = 1; k < points; k += 1) {
        heading += (next() - 0.5) * 1.2;
        // Kept inside Alberta, well clear of its borders.
        lon = Math.min(-110.6, Math.max(-119.4, lon + Math.cos(heading) * step * (0.5 + next())));
        lat = Math.min(59.4, Math.max(49.4, lat + Math.sin(heading) * step * 0.6 * (0.5 + next())));
        part.push([lon, lat]);
      }
      return part;
    };
    const long = i % 4 === 0;
    const startLon = -116.5 + next() * 5.9;
    const startLat = 49.6 + next() * 9.8;
    const parts: PipelineParts = [
      walk(startLon, startLat, 3 + Math.floor(next() * 8), long ? 0.25 : 0.03),
    ];
    // Every tenth segment in two parts, drawn apart (the contract's `breaks`).
    if (i % 10 === 3) parts.push(walk(startLon + 0.2, startLat + 0.1, 4, long ? 0.2 : 0.03));
    const { path, breaks } = encodeParts(thinParts(parts, 0));
    const diameter = pick(DIAMETERS);
    const status = pick(PIPELINE_STATUSES);
    segments.push({
      id: 1001 + i,
      licence: `X${String(70_000 + Math.floor(i / 2))}`,
      line: i % 7 === 5 ? null : String(1 + (i % 2)),
      // One in nine gives no status; one more a word that is not one of the five (F-515).
      status: i % 9 === 8 ? null : i === 20 ? 'Shut In' : status,
      substance: i % 11 === 10 ? null : pick(SUBSTANCES),
      // One segment in thirteen names no company (the answer's -1).
      company: i % 13 === 12 ? null : pick(COMPANIES),
      diameterMm: diameter,
      lengthKm: i % 17 === 16 ? null : lengthKm(decodeParts(path, breaks)),
      path,
      breaks,
    });
  }
  return segments;
}

export const MADE_UP_PIPELINES: readonly MadeUpSegment[] = generate();

export const MADE_UP_PIPELINE_LOAD: PipelineLoad = {
  loadedAt: '2026-01-16T10:15:00Z',
  fileDate: '2026-01-15',
  area: { west: -120, south: 49, east: -110, north: 60 },
  segments: MADE_UP_PIPELINES.length,
};

/** A segment's box, in degrees, from its stored points. */
export function segmentBox(s: Pick<MadeUpSegment, 'path'>): Box | null {
  if (s.path.length < 2) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (let i = 0; i + 1 < s.path.length; i += 2) {
    const lon = (s.path[i] ?? 0) / 1e5;
    const lat = (s.path[i + 1] ?? 0) / 1e5;
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return { west, south, east, north };
}

const meets = (a: Box, b: Box) =>
  a.west <= b.east && a.east >= b.west && a.south <= b.north && a.north >= b.south;

/** Whether a segment is sent at a level: the Worker's rule (petro-pipelines-db.ts). */
export function atLevel(
  s: Pick<MadeUpSegment, 'diameterMm' | 'lengthKm'>,
  level: PipelineLevel,
): boolean {
  const { minDiameterMm, minLengthKm }: { minDiameterMm: number; minLengthKm: number } =
    PIPELINE_LEVELS[level];
  if (minDiameterMm === 0 && minLengthKm === 0) return true;
  return (
    (minDiameterMm > 0 && s.diameterMm !== null && s.diameterMm >= minDiameterMm) ||
    (minLengthKm > 0 && s.lengthKm !== null && s.lengthKm >= minLengthKm)
  );
}

/** A square's answer from these segments, as the Worker builds it. */
export function squareAnswer(
  segments: readonly MadeUpSegment[],
  box: Box,
  level: PipelineLevel,
  load: PipelineLoad | null = MADE_UP_PIPELINE_LOAD,
  limit = PIPELINE_SQUARE_MAX,
): PipelineSquareAnswer {
  const found = segments
    .filter((s) => {
      const b = segmentBox(s);
      return b !== null && meets(b, box) && atLevel(s, level);
    })
    // The largest first, as the Worker orders them (diameter, unknown last, then id).
    .sort((a, b) => (b.diameterMm ?? -1) - (a.diameterMm ?? -1) || a.id - b.id);
  const statuses: (string | null)[] = [];
  const substances: (string | null)[] = [];
  const companies: PipelineSquareAnswer['companies'] = [];
  const indexIn = <T>(list: T[], value: T, same: (a: T, b: T) => boolean) => {
    const at = list.findIndex((v) => same(v, value));
    return at >= 0 ? at : list.push(value) - 1;
  };
  const metres = PIPELINE_LEVELS[level].simplifyM;
  const lines: PipelineTuple[] = [];
  for (const s of found.slice(0, limit)) {
    let { path, breaks } = s;
    if (metres > 0) {
      const thin = encodeParts(thinParts(decodeParts(path, breaks), metres));
      if (thin.path.length < 4) continue;
      ({ path, breaks } = thin);
    }
    lines.push([
      s.id,
      s.line === null ? s.licence : `${s.licence}-${s.line}`,
      indexIn(statuses, s.status, (a, b) => a === b),
      indexIn(substances, s.substance, (a, b) => a === b),
      s.company === null
        ? -1
        : indexIn(companies, s.company, (a, b) => a.code === b.code && a.name === b.name),
      s.diameterMm,
      path,
      breaks,
    ]);
  }
  return {
    load,
    level,
    truncated: found.length > limit,
    statuses,
    substances,
    companies,
    lines,
  };
}

function abortError(): DOMException {
  return new DOMException('The request was stopped.', 'AbortError');
}

/** The made-up source: answers in the route's shape, a moment later, as a request would. */
export function madeUpPipelinesSource(
  segments: readonly MadeUpSegment[] = MADE_UP_PIPELINES,
  limit = PIPELINE_SQUARE_MAX,
): PipelinesSource {
  return {
    madeUp: true,
    square(tile, level, signal) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) {
          reject(abortError());
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(abortError());
        };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve(squareAnswer(segments, tileBounds(tile), level, MADE_UP_PIPELINE_LOAD, limit));
        }, 0);
        signal.addEventListener('abort', onAbort, { once: true });
      });
    },
  };
}
