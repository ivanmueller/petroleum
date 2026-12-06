// The formations on the map (F-475-5a; the old map's `formationsMap.ts`): each formation that is on
// is a faint fill and a line in its own colour; the zones, a soft shading. Two GeoJSON sources, five
// layers, never picked. Written only while the map's style is loaded; a change of map type drops
// them, and the next style load draws what is kept, in the new type's colours, with no new request.
//
// Where they lie (F-475-5a-D1-01), bottom to top: the township grid, the parcels, the formations,
// the pipelines, the shading, the wells' marks. Every layer that lies under another names what it
// goes under from one ordered list, so the order is the same whatever order they arrive in.

import type { ExpressionSpecification } from 'mapbox-gl';

import { PIPELINES_LAYER } from '../pipelines/mapLayer';
import { FORMATION_COLOURS, FORMATION_ZONE_INK } from '../styles/tokens';
import { wellsAnchor, type WellsMap } from '../wells/mapLayer';
import type { Tone } from './answer';
import type { Collection } from './shapes';

export const FORMATIONS_SOURCE = 'formations-outlines';
export const FORMATION_ZONES_SOURCE = 'formations-zones';
export const FORMATIONS_FILL = 'formations-fill';
export const FORMATIONS_LINE = 'formations-line';
export const FORMATION_ZONES_SOFT = 'formations-zones-soft';
export const FORMATION_ZONES_FILL = 'formations-zones-fill';
export const FORMATION_ZONES_RING = 'formations-zones-ring';

/** The formations' layers, lowest first. */
export const FORMATIONS_LAYERS = [
  FORMATIONS_FILL,
  FORMATIONS_LINE,
  FORMATION_ZONES_SOFT,
  FORMATION_ZONES_FILL,
  FORMATION_ZONES_RING,
] as const;

/** The layer the formations go under: the pipelines, else the wells' shading or marks. */
export function formationsAnchor(map: WellsMap): string | undefined {
  if (map.getLayer(PIPELINES_LAYER)) return PIPELINES_LAYER;
  return wellsAnchor(map);
}

/** The first of the formations' layers on the map: what the parcels and the grid go under. */
export function formationsFirst(map: { getLayer(id: string): unknown }): string | undefined {
  return FORMATIONS_LAYERS.find((id) => map.getLayer(id) !== undefined);
}

export interface FormationsView {
  outlines: Collection;
  zones: Collection;
}

const EMPTY: Collection = { type: 'FeatureCollection', features: [] };

function setSource(map: WellsMap, id: string, data: Collection) {
  const source = map.getSource(id) as { setData(d: Collection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(id, { type: 'geojson', data });
}

const colourOf = (tone: Tone): ExpressionSpecification => [
  'match',
  ['get', 'key'],
  ...Object.entries(FORMATION_COLOURS[tone]).flat(),
  FORMATION_COLOURS[tone].duvernay ?? FORMATION_ZONE_INK[tone],
];

/** Draws these formations, replacing what was drawn; null clears the map. */
export function drawFormations(map: WellsMap, view: FormationsView | null, tone: Tone): void {
  setSource(map, FORMATIONS_SOURCE, view?.outlines ?? EMPTY);
  setSource(map, FORMATION_ZONES_SOURCE, view?.zones ?? EMPTY);
  const before = formationsAnchor(map);
  const ink = FORMATION_ZONE_INK[tone];
  const add = (layer: Record<string, unknown>) => {
    if (!map.getLayer(layer.id as string)) map.addLayer(layer, before);
  };
  add({
    id: FORMATIONS_FILL,
    type: 'fill',
    source: FORMATIONS_SOURCE,
    paint: {
      'fill-color': colourOf(tone),
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.07, 10, 0.03],
    },
  });
  add({
    id: FORMATIONS_LINE,
    type: 'line',
    source: FORMATIONS_SOURCE,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': colourOf(tone),
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.2, 10, 1.8],
      'line-opacity': 0.75,
    },
  });
  add({
    id: FORMATION_ZONES_SOFT,
    type: 'line',
    source: FORMATION_ZONES_SOURCE,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': ink,
      'line-opacity': 0.3,
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 8, 10, 14],
      'line-blur': ['interpolate', ['linear'], ['zoom'], 5, 3, 10, 7],
    },
  });
  add({
    id: FORMATION_ZONES_FILL,
    type: 'fill',
    source: FORMATION_ZONES_SOURCE,
    paint: {
      'fill-color': ink,
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.1, 9, 0.08, 12, 0.05],
    },
  });
  add({
    id: FORMATION_ZONES_RING,
    type: 'line',
    source: FORMATION_ZONES_SOURCE,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ink, 'line-opacity': 0.35, 'line-width': 1.2 },
  });
}
