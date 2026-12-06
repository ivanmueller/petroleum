// The township grid on the map (F14; F-456-12), as the board draws it: thin dashed lines, each
// edge once, in a colour chosen by the map type (light grey on the Light map, faint white on the
// Satellite map). One GeoJSON source and one line layer, drawn under every other layer whatever
// order the layers are added in, and never picked: no click or hover reads it (the board's grid
// takes no pointer). Written only while the map's style is loaded; a change of map type drops the
// source and the layer, and the next style load draws the edges kept in memory again, in the new
// type's colour, with no new request.

import { FORMATIONS_LAYERS } from '../formations/mapLayer';
import { LAND_SALES_DOTS, LAND_SALES_EDGE, LAND_SALES_FILL } from '../landSales/mapLayer';
import type { BaseMapKind } from '../map/baseMap';
import { PIPELINES_LAYER } from '../pipelines/mapLayer';
import { GRID_COLOUR, GRID_DASH, GRID_WIDTH } from '../styles/tokens';
import { SHADE_LAYER, WELLS_LAYER, type WellsMap } from '../wells/mapLayer';
import type { GridEdge } from './lines';

export const GRID_SOURCE = 'township-grid';
export const GRID_LAYER = 'township-grid-lines';

/** The layers the grid lies under, lowest first: the first one present is the one it goes under. */
const ABOVE_GRID = [
  LAND_SALES_FILL,
  LAND_SALES_EDGE,
  LAND_SALES_DOTS,
  ...FORMATIONS_LAYERS,
  PIPELINES_LAYER,
  SHADE_LAYER,
  WELLS_LAYER,
];

interface EdgesCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'MultiLineString'; coordinates: GridEdge[] };
    properties: Record<string, never>;
  }[];
}

/** The edges as one feature (none when there are none). */
export function toEdgeFeatures(edges: readonly GridEdge[]): EdgesCollection {
  return {
    type: 'FeatureCollection',
    features:
      edges.length === 0
        ? []
        : [
            {
              type: 'Feature',
              geometry: { type: 'MultiLineString', coordinates: [...edges] },
              properties: {},
            },
          ],
  };
}

/** Draws these edges, replacing what was drawn; an empty list clears the map. */
export function drawGrid(map: WellsMap, edges: readonly GridEdge[], kind: BaseMapKind): void {
  const data = toEdgeFeatures(edges);
  const source = map.getSource(GRID_SOURCE) as { setData(d: EdgesCollection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(GRID_SOURCE, { type: 'geojson', data });
  if (!map.getLayer(GRID_LAYER))
    map.addLayer(
      {
        id: GRID_LAYER,
        type: 'line',
        source: GRID_SOURCE,
        paint: {
          'line-color': GRID_COLOUR[kind],
          'line-width': GRID_WIDTH,
          'line-dasharray': [...GRID_DASH],
        },
      },
      ABOVE_GRID.find((id) => map.getLayer(id) !== undefined),
    );
}
