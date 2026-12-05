// The squares a view of the map asks the township grid for (F14; F-456-12): the finest level the
// map's zoom has reached (the Worker's own table, `gridSquareZoom`: townships from zoom 7, sections
// from 11, quarters from 13, legal subdivisions from 14), and that level's squares covering the
// view, inside Alberta only (the route answers no other), each once. Farther out than zoom 7 the
// route answers nothing, so nothing is asked. The view's boxes come from wells/box.ts, so a view
// across 180° is split as the wells' is.

import { gridSquareZoom, squareInAlberta, type GridLevel, type Tile } from '@grain/domain';

import { viewBoxes, type Bounds } from '../wells/box';

/** The most squares one view asks for; a view needing more asks for none (a bound only). */
export const MAX_GRID_SQUARES = 64;

/** The levels, finest first: the first the zoom has reached is the one drawn. */
const FINEST_FIRST: readonly GridLevel[] = ['lsd', 'quarter', 'section', 'township'];

const MAX_LAT = 85.0511287798;

const lonToX = (lon: number, z: number) =>
  Math.min(2 ** z - 1, Math.max(0, Math.floor(((lon + 180) / 360) * 2 ** z)));
const latToY = (lat: number, z: number) => {
  const r = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
  return Math.min(2 ** z - 1, Math.max(0, Math.floor(y)));
};

export type GridViewSquares =
  | { kind: 'squares'; level: GridLevel; tiles: Tile[] }
  | { kind: 'zoom-in' }
  | { kind: 'none' }
  | { kind: 'too-many' };

/** The level drawn at a zoom, with its squares' zoom; null farther out than any level. */
export function gridLevelAt(zoom: number): { level: GridLevel; z: number } | null {
  if (!Number.isFinite(zoom)) return null;
  for (const level of FINEST_FIRST) {
    const z = gridSquareZoom(level, zoom);
    if (z !== null) return { level, z };
  }
  return null;
}

/** The squares to ask for: none outside Alberta or for a view with no area. */
export function gridViewSquares(bounds: Bounds, zoom: number): GridViewSquares {
  if (!Number.isFinite(zoom)) return { kind: 'none' };
  const at = gridLevelAt(zoom);
  if (!at) return { kind: 'zoom-in' };
  const { level, z } = at;
  const seen = new Set<string>();
  const tiles: Tile[] = [];
  for (const b of viewBoxes(bounds)) {
    const x0 = lonToX(b.west, z);
    const x1 = lonToX(b.east, z);
    const y0 = latToY(b.north, z);
    const y1 = latToY(b.south, z);
    // Bounded before the loop: a world-wide view is never walked square by square.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) return { kind: 'too-many' };
    for (let x = x0; x <= x1; x += 1)
      for (let y = y0; y <= y1; y += 1) {
        const tile = { z, x, y };
        const key = `${String(x)}/${String(y)}`;
        if (seen.has(key) || !squareInAlberta(tile)) continue;
        seen.add(key);
        tiles.push(tile);
        if (tiles.length > MAX_GRID_SQUARES) return { kind: 'too-many' };
      }
  }
  return tiles.length === 0 ? { kind: 'none' } : { kind: 'squares', level, tiles };
}
