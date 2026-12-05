// The made-up township grid (F-456-12; the contract, section 5): served with the app, open to
// anyone, which is allowed only because none of it is real. Not the Alberta Township System: a
// plain lattice of made-up size from a fixed made-up corner, computed for each square asked, so
// neighbouring squares join. Its shapes are named as the province names them, by meridian, range,
// township and the level's own part, with meridian 0 (W0, F-451's rule: no real meridian) and
// made-up numbers. Answered as the Worker answers a square: the shapes of the level that meet it.

import { ALBERTA_BOX, tileBounds, type GridLevel } from '@grain/domain';

import type { GridSource, GridSquareAnswer } from './answer';

/** A made-up section, in degrees (about one section of land at these latitudes). */
export const MADE_UP_SECTION = { lon: 0.024, lat: 0.0145 } as const;

/** How many cells of a level lie along one side of a township. */
export const CELLS_PER_TOWNSHIP: Record<GridLevel, number> = {
  township: 1,
  section: 6,
  quarter: 12,
  lsd: 24,
};

const QUARTERS = ['SW', 'SE', 'NW', 'NE'] as const;

/**
 * Whether a point lies in Alberta, roughly (F-456-12-R1-02): between 49° and 60° north, west of
 * 110° W, and east of its western edge: 120° W north of about 53.8° N, and south of it a straight
 * line down to 114.06° W at 49° N, in place of the mountains' divide. Enough to keep the made-up
 * lines out of the neighbouring provinces and states; it is not a boundary.
 */
export function inAlbertaRoughly(lon: number, lat: number): boolean {
  if (!(lat >= 49 && lat <= 60 && lon <= -110)) return false;
  const west = lat >= 53.8 ? -120 : -114.06 - ((lat - 49) / (53.8 - 49)) * (120 - 114.06);
  return lon >= west;
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

interface Shape {
  type: 'Feature';
  geometry: { type: 'Polygon'; coordinates: [number, number][][] };
  properties: Record<string, number | string>;
}

/** The fields that name cell (i, j) of a level: meridian 0, made-up numbers. */
export function madeUpFields(
  level: GridLevel,
  i: number,
  j: number,
): Record<string, number | string> {
  const f = CELLS_PER_TOWNSHIP[level];
  const fields: Record<string, number | string> = {
    M: 0,
    RGE: Math.floor(i / f) + 1,
    TWP: Math.floor(j / f) + 1,
  };
  if (level === 'township') return fields;
  const a = i % f;
  const b = j % f;
  const perSection = f / 6;
  fields.SEC = Math.floor(b / perSection) * 6 + Math.floor(a / perSection) + 1;
  if (level === 'quarter') fields.QS = QUARTERS[(b % 2) * 2 + (a % 2)] ?? 'SW';
  if (level === 'lsd') fields.LS = (b % 4) * 4 + (a % 4) + 1;
  return fields;
}

/** The made-up shapes of a level that meet the box, inside Alberta only, roughly. */
export function madeUpGridShapes(
  level: GridLevel,
  box: { west: number; south: number; east: number; north: number },
): Shape[] {
  const f = CELLS_PER_TOWNSHIP[level];
  const w = (MADE_UP_SECTION.lon * 6) / f;
  const h = (MADE_UP_SECTION.lat * 6) / f;
  const cols = Math.floor((ALBERTA_BOX.east - ALBERTA_BOX.west) / w);
  const rows = Math.floor((ALBERTA_BOX.north - ALBERTA_BOX.south) / h);
  const i0 = Math.max(0, Math.floor((box.west - ALBERTA_BOX.west) / w));
  const i1 = Math.min(cols - 1, Math.ceil((box.east - ALBERTA_BOX.west) / w) - 1);
  const j0 = Math.max(0, Math.floor((box.south - ALBERTA_BOX.south) / h));
  const j1 = Math.min(rows - 1, Math.ceil((box.north - ALBERTA_BOX.south) / h) - 1);
  const shapes: Shape[] = [];
  for (let j = j0; j <= j1; j += 1)
    for (let i = i0; i <= i1; i += 1) {
      const west = round6(ALBERTA_BOX.west + i * w);
      const east = round6(ALBERTA_BOX.west + (i + 1) * w);
      const south = round6(ALBERTA_BOX.south + j * h);
      const north = round6(ALBERTA_BOX.south + (j + 1) * h);
      // Only a cell wholly in Alberta is drawn, so no edge lies outside it (F-456-12-R1-02).
      const corners: [number, number][] = [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
      ];
      if (!corners.every(([lon, lat]) => inAlbertaRoughly(lon, lat))) continue;
      shapes.push({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [west, south],
              [east, south],
              [east, north],
              [west, north],
              [west, south],
            ],
          ],
        },
        properties: madeUpFields(level, i, j),
      });
    }
  return shapes;
}

const abortError = () => new DOMException('The request was stopped.', 'AbortError');

/** The made-up grid, answering each square after the current task, as a request would. */
export function madeUpGridSource(): GridSource {
  return {
    madeUp: true,
    square(tile, level, signal) {
      return new Promise<GridSquareAnswer>((resolve, reject) => {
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
          resolve({
            type: 'FeatureCollection',
            features: madeUpGridShapes(level, tileBounds(tile)),
          });
        }, 0);
        signal.addEventListener('abort', onAbort, { once: true });
      });
    },
  };
}
