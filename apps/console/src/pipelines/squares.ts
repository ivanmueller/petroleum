// The squares a view of the map asks the pipelines for (F-456-10): the level the map's zoom has
// reached (the Worker's four levels, `pipelineLevelAt`), and the squares at that level's own zoom
// that cover the view, inside Alberta only (the route answers no other), each once. The view's
// boxes come from wells/box.ts, so a view across 180° is split as the wells' is.

import {
  PIPELINE_LEVELS,
  pipelineLevelAt,
  squareInAlberta,
  type PipelineLevel,
  type Tile,
} from '@grain/domain';

import { viewBoxes, type Bounds } from '../wells/box';

/** The most squares one view asks for; a view needing more asks for none (a bound only). */
export const MAX_SQUARES = 64;

const MAX_LAT = 85.0511287798;

const lonToX = (lon: number, z: number) =>
  Math.min(2 ** z - 1, Math.max(0, Math.floor(((lon + 180) / 360) * 2 ** z)));
const latToY = (lat: number, z: number) => {
  const r = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
  return Math.min(2 ** z - 1, Math.max(0, Math.floor(y)));
};

export type ViewSquares =
  | { kind: 'squares'; level: PipelineLevel; tiles: Tile[] }
  | { kind: 'none' }
  | { kind: 'too-many' };

/** The squares to ask for: none outside Alberta or for a view with no area. */
export function viewSquares(bounds: Bounds, zoom: number): ViewSquares {
  if (!Number.isFinite(zoom)) return { kind: 'none' };
  const level = pipelineLevelAt(zoom);
  const z = PIPELINE_LEVELS[level].squareZoom;
  const seen = new Set<string>();
  const tiles: Tile[] = [];
  for (const b of viewBoxes(bounds)) {
    const x0 = lonToX(b.west, z);
    const x1 = lonToX(b.east, z);
    const y0 = latToY(b.north, z);
    const y1 = latToY(b.south, z);
    // Bounded before the loop: a world-wide view at a fine level is never walked square by square.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) return { kind: 'too-many' };
    for (let x = x0; x <= x1; x += 1)
      for (let y = y0; y <= y1; y += 1) {
        const tile = { z, x, y };
        const key = `${String(x)}/${String(y)}`;
        if (seen.has(key) || !squareInAlberta(tile)) continue;
        seen.add(key);
        tiles.push(tile);
        if (tiles.length > MAX_SQUARES) return { kind: 'too-many' };
      }
  }
  return tiles.length === 0 ? { kind: 'none' } : { kind: 'squares', level, tiles };
}
