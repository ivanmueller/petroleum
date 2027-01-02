// What a parcel's own map draws over its shape (F-550-3): the one thing picked in the tables, a well
// as the line it was drilled with its head, licences and rigs as grey rings, a site as a larger ring in
// the colour of what it gathers. Nothing else. Written only while the map's style is loaded.

import { LAND_SALE_DOT_EDGE } from '../styles/tokens';
import type { WellsMap } from '../wells/mapLayer';
import type { Shown } from './shown';

export const SHOWN_LINE = 'parcel-shown-line';
export const SHOWN_DOTS = 'parcel-shown-dots';

const RADIUS = { well: 5, licence: 5, site: 8 } as const;

const collection = (features: object[]) => ({ type: 'FeatureCollection' as const, features });
const feature = (type: string, coordinates: unknown, properties: object) => ({
  type: 'Feature',
  geometry: { type, coordinates },
  properties,
});

export function drawShown(map: WellsMap, shown: Shown | null): void {
  const whole = shown?.mark === 'well' && shown.hollow !== true;
  const told = shown && {
    colour: shown.colour,
    fill: whole ? shown.colour : LAND_SALE_DOT_EDGE,
    edge: whole ? LAND_SALE_DOT_EDGE : shown.colour,
    radius: RADIUS[shown.mark],
  };
  const data = {
    [SHOWN_LINE]: collection(shown?.path && told ? [feature('LineString', shown.path, told)] : []),
    [SHOWN_DOTS]: collection(
      // Land is drawn as a parcel is, by its outline.
      shown && told && shown.land === null
        ? shown.places.map((at) => feature('Point', at, told))
        : [],
    ),
  };
  for (const [id, features] of Object.entries(data)) {
    const source = map.getSource(id) as { setData(d: unknown): void } | undefined;
    if (source) source.setData(features);
    else map.addSource(id, { type: 'geojson', data: features });
  }
  if (map.getLayer(SHOWN_LINE)) return;
  map.addLayer({
    id: SHOWN_LINE,
    type: 'line',
    source: SHOWN_LINE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'colour'], 'line-width': 5 },
  });
  map.addLayer({
    id: SHOWN_DOTS,
    type: 'circle',
    source: SHOWN_DOTS,
    paint: {
      'circle-radius': ['get', 'radius'],
      'circle-color': ['get', 'fill'],
      'circle-stroke-color': ['get', 'edge'],
      'circle-stroke-width': 2,
    },
  });
}
