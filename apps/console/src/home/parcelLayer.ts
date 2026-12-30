// The chosen sale's parcels on the home page's map (F-540, F-541): each a dot far out, its outline
// close in, blue when it is in view and grey when it is not; the picked parcel larger, in a ring, and
// drawn over the others. Written only while the map's style is loaded.

import { drawableShape } from '../landSales/mapLayer';
import { LAND_SALE_DOT_EDGE, PARCEL_COLOURS } from '../styles/tokens';
import type { WellsMap } from '../wells/mapLayer';
import { boundsOf, type Outline } from './model';

export const PARCEL_SHAPES = 'home-parcel-shapes';
export const PARCEL_DOTS = 'home-parcel-dots';
export const PARCEL_RING = 'home-parcel-ring';
export const PARCEL_FILL = 'home-parcel-fill';
export const PARCEL_EDGE = 'home-parcel-edge';

/** The zoom at which a section is wide enough to see: outlines from here, dots before it. */
export const SHAPES_FROM = 8;

export interface DrawnParcel {
  parcel: Outline;
  colour: string;
}

export function parcelFeatures(drawn: readonly DrawnParcel[], picked: string | null) {
  const shapes: object[] = [];
  const dots: object[] = [];
  for (const { parcel, colour } of drawn) {
    const coordinates = drawableShape(parcel.shape);
    const box = boundsOf([parcel]);
    if (coordinates.length === 0 || !box) continue;
    const properties = { id: parcel.id, colour, picked: parcel.id === picked };
    shapes.push({
      type: 'Feature',
      geometry: { type: 'MultiPolygon', coordinates },
      properties,
    });
    dots.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [(box.west + box.east) / 2, (box.south + box.north) / 2],
      },
      properties,
    });
  }
  return {
    shapes: { type: 'FeatureCollection' as const, features: shapes },
    dots: { type: 'FeatureCollection' as const, features: dots },
  };
}

function setSource(map: WellsMap, id: string, data: unknown) {
  const source = map.getSource(id) as { setData(d: unknown): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(id, { type: 'geojson', data });
}

const PICKED = ['get', 'picked'];
const COLOUR = ['get', 'colour'];
// A parcel's own page draws it in the text's black: a light wash, so the land under it stays in sight.
const FILL = ['case', ['==', COLOUR, PARCEL_COLOURS.own], 0.08, PICKED, 0.55, 0.3];

export function drawParcels(
  map: WellsMap,
  drawn: readonly DrawnParcel[],
  picked: string | null,
): void {
  const { shapes, dots } = parcelFeatures(drawn, picked);
  setSource(map, PARCEL_SHAPES, shapes);
  setSource(map, PARCEL_DOTS, dots);
  if (map.getLayer(PARCEL_FILL)) return;
  map.addLayer({
    id: PARCEL_FILL,
    type: 'fill',
    source: PARCEL_SHAPES,
    minzoom: SHAPES_FROM,
    paint: { 'fill-color': COLOUR, 'fill-opacity': FILL },
  });
  map.addLayer({
    id: PARCEL_EDGE,
    type: 'line',
    source: PARCEL_SHAPES,
    minzoom: SHAPES_FROM,
    layout: { 'line-join': 'round', 'line-sort-key': ['case', PICKED, 1, 0] },
    paint: {
      'line-color': COLOUR,
      'line-width': ['case', PICKED, 3, 1.5],
    },
  });
  map.addLayer({
    id: PARCEL_RING,
    type: 'circle',
    source: PARCEL_DOTS,
    maxzoom: SHAPES_FROM,
    filter: PICKED,
    paint: {
      'circle-radius': 9,
      'circle-color': LAND_SALE_DOT_EDGE,
      'circle-stroke-color': PARCEL_COLOURS.shown,
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: PARCEL_DOTS,
    type: 'circle',
    source: PARCEL_DOTS,
    maxzoom: SHAPES_FROM,
    layout: { 'circle-sort-key': ['case', PICKED, 1, 0] },
    paint: {
      'circle-radius': ['case', PICKED, 6, 4],
      'circle-color': COLOUR,
      'circle-stroke-color': LAND_SALE_DOT_EDGE,
      'circle-stroke-width': 2,
    },
  });
}
