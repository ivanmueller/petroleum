// A square of the township grid, in the shape of the Worker's `GET /grid/{level}/{z}/{x}/{y}` as
// the workspace's contract gives it (docs/contracts/map-workspace.md, section 3): the province's
// own GeoJSON, passed on by the Worker as it came, each shape an outline with the fields that name
// it (meridian, range, township, and by level section, quarter or legal subdivision). Nothing in
// it is trusted: lines.ts reads only what holds. A layer reads one source, the made-up records or
// the route, never both.

import type { GridLevel, Tile } from '@grain/domain';

/** The fields that name a shape, as the province sends them (numbers or text, or missing). */
export interface GridShapeFields {
  M?: unknown;
  RGE?: unknown;
  TWP?: unknown;
  SEC?: unknown;
  QS?: unknown;
  LS?: unknown;
}

export interface GridSquareAnswer {
  type?: unknown;
  features?: unknown;
}

export interface GridSource {
  /** Says on screen that the records are made up. */
  readonly madeUp: boolean;
  square(tile: Tile, level: GridLevel, signal: AbortSignal): Promise<GridSquareAnswer>;
}
