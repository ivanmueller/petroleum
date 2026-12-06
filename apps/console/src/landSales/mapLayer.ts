// The land sales on the map (F13; F-456-11): far out, each parcel a dot at the middle of its box;
// close in, its outline, filled faintly, as the board draws it. Two GeoJSON sources, one per form,
// the other kept empty; three layers. Drawn under the pipelines and the wells, whatever order the
// layers are added in: the wells, then the pipelines, are what a click picks first. Written only
// while the map's style is loaded; a change of map type drops the sources and the layers, and the
// next style load draws what is kept in memory again, with no new request.

import { formationsFirst } from '../formations/mapLayer';
import { PIPELINES_LAYER } from '../pipelines/mapLayer';
import { LAND_SALE_COLOUR, LAND_SALE_DOT_EDGE, LAND_SALE_FILL_OPACITY } from '../styles/tokens';
import { wellsAnchor, type WellsMap } from '../wells/mapLayer';
import type { LandSaleParcel } from './answer';
import type { LandSalesForm } from './useLandSales';

export const LAND_SALES_SOURCE = 'land-sales';
export const LAND_DOTS_SOURCE = 'land-sales-dots';
export const LAND_SALES_FILL = 'land-sales-fill';
export const LAND_SALES_EDGE = 'land-sales-edge';
export const LAND_SALES_DOTS = 'land-sales-dots';

/** The edge's width (the board) and the dot's size. */
export const LAND_SALE_EDGE_WIDTH = 2;
export const LAND_SALE_DOT_RADIUS = 3.5;

type Ring = [number, number][];

interface Collection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry:
      | { type: 'MultiPolygon'; coordinates: Ring[][] }
      | { type: 'Point'; coordinates: [number, number] };
    properties: { id: string };
  }[];
}

const finite = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** A ring closed as GeoJSON wants it; null for one of fewer than three points. */
function closed(ring: readonly [number, number][]): Ring | null {
  const points = ring.filter(finite);
  const first = points[0];
  const last = points.at(-1);
  const open =
    first && last && (first[0] !== last[0] || first[1] !== last[1]) ? [...points, first] : points;
  // Three distinct points and the closing one.
  return open.length >= 4 ? open : null;
}

/** A parcel's shape as drawn: polygons whose outer ring holds; holes kept that hold. */
export function drawableShape(shape: LandSaleParcel['shape']): Ring[][] {
  const out: Ring[][] = [];
  for (const polygon of shape) {
    const [outer, ...holes] = polygon;
    const ring = outer ? closed(outer) : null;
    if (!ring) continue;
    const kept = holes.map(closed).filter((h): h is Ring => h !== null);
    out.push([ring, ...kept]);
  }
  return out;
}

export function toParcelFeatures(form: LandSalesForm, parcels: readonly LandSaleParcel[]) {
  const outlines: Collection = { type: 'FeatureCollection', features: [] };
  const dots: Collection = { type: 'FeatureCollection', features: [] };
  for (const p of parcels) {
    if (form === 'dots') {
      if (finite(p.centre))
        dots.features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [p.centre[0], p.centre[1]] },
          properties: { id: p.id },
        });
    } else {
      const coordinates = drawableShape(p.shape);
      if (coordinates.length > 0)
        outlines.features.push({
          type: 'Feature',
          geometry: { type: 'MultiPolygon', coordinates },
          properties: { id: p.id },
        });
    }
  }
  return { outlines, dots };
}

/** The layer to draw under: the formations' if there, else the pipelines', else the wells'. */
function under(map: WellsMap): string | undefined {
  const forms = formationsFirst(map);
  if (forms) return forms;
  if (map.getLayer(PIPELINES_LAYER)) return PIPELINES_LAYER;
  return wellsAnchor(map);
}

function setSource(map: WellsMap, id: string, data: Collection) {
  const source = map.getSource(id) as { setData(d: Collection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(id, { type: 'geojson', data });
}

/** Draws these parcels in this form, replacing what was drawn; an empty list clears the map. */
export function drawLandSales(
  map: WellsMap,
  form: LandSalesForm,
  parcels: readonly LandSaleParcel[],
): void {
  const { outlines, dots } = toParcelFeatures(form, parcels);
  setSource(map, LAND_SALES_SOURCE, outlines);
  setSource(map, LAND_DOTS_SOURCE, dots);
  if (!map.getLayer(LAND_SALES_FILL))
    map.addLayer(
      {
        id: LAND_SALES_FILL,
        type: 'fill',
        source: LAND_SALES_SOURCE,
        paint: { 'fill-color': LAND_SALE_COLOUR, 'fill-opacity': LAND_SALE_FILL_OPACITY },
      },
      under(map),
    );
  if (!map.getLayer(LAND_SALES_EDGE))
    map.addLayer(
      {
        id: LAND_SALES_EDGE,
        type: 'line',
        source: LAND_SALES_SOURCE,
        layout: { 'line-join': 'round' },
        paint: { 'line-color': LAND_SALE_COLOUR, 'line-width': LAND_SALE_EDGE_WIDTH },
      },
      under(map),
    );
  if (!map.getLayer(LAND_SALES_DOTS))
    map.addLayer(
      {
        id: LAND_SALES_DOTS,
        type: 'circle',
        source: LAND_DOTS_SOURCE,
        paint: {
          'circle-radius': LAND_SALE_DOT_RADIUS,
          'circle-color': LAND_SALE_COLOUR,
          'circle-stroke-color': LAND_SALE_DOT_EDGE,
          'circle-stroke-width': 1,
        },
      },
      under(map),
    );
}
