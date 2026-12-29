// What a parcel's own map draws over its shape (F-550): the pipelines in dashed grey, each producing
// well as the line it was drilled, in the colour of what it produces, and the new licences as rings.
// The well picked is drawn thicker. Written only while the map's style is loaded.

import type { PipelineLine } from '../pipelines/lines';
import { AROUND_COLOURS, LAND_SALE_DOT_EDGE } from '../styles/tokens';
import type { WellsMap } from '../wells/mapLayer';
import type { Point } from '../home/nearby';
import type { NearWell } from './around';

export const PIPES = 'parcel-pipes';
export const WELL_LINES = 'parcel-well-lines';
export const WELL_HEADS = 'parcel-well-heads';
export const LICENCES = 'parcel-licences';

export interface Drawn {
  wells: readonly NearWell[];
  licences: readonly Point[];
  pipes: readonly PipelineLine[];
}

const collection = (features: object[]) => ({ type: 'FeatureCollection' as const, features });
const feature = (type: string, coordinates: unknown, properties: object = {}) => ({
  type: 'Feature',
  geometry: { type, coordinates },
  properties,
});

export function drawAround(
  map: WellsMap,
  { wells, licences, pipes }: Drawn,
  picked: string | null,
): void {
  const told = (w: NearWell) => ({
    uwi: w.uwi,
    colour: AROUND_COLOURS[w.type ?? 'other'],
    picked: w.uwi === picked,
  });
  const data = {
    [PIPES]: collection(pipes.map((p) => feature('MultiLineString', p.parts))),
    [WELL_LINES]: collection(
      wells.flatMap((w) => (w.path === null ? [] : [feature('LineString', w.path, told(w))])),
    ),
    [WELL_HEADS]: collection(wells.map((w) => feature('Point', w.at, told(w)))),
    [LICENCES]: collection(licences.map((at) => feature('Point', at))),
  };
  for (const [id, features] of Object.entries(data)) {
    const source = map.getSource(id) as { setData(d: unknown): void } | undefined;
    if (source) source.setData(features);
    else map.addSource(id, { type: 'geojson', data: features });
  }
  if (map.getLayer(PIPES)) return;
  const PICKED = ['get', 'picked'];
  const COLOUR = ['get', 'colour'];
  map.addLayer({
    id: PIPES,
    type: 'line',
    source: PIPES,
    paint: { 'line-color': AROUND_COLOURS.pipeline, 'line-width': 1, 'line-dasharray': [4, 3] },
  });
  map.addLayer({
    id: WELL_LINES,
    type: 'line',
    source: WELL_LINES,
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', PICKED, 1, 0] },
    paint: { 'line-color': COLOUR, 'line-width': ['case', PICKED, 5, 2.5] },
  });
  map.addLayer({
    id: WELL_HEADS,
    type: 'circle',
    source: WELL_HEADS,
    layout: { 'circle-sort-key': ['case', PICKED, 1, 0] },
    paint: {
      'circle-radius': ['case', PICKED, 5, 3],
      'circle-color': COLOUR,
      'circle-stroke-color': LAND_SALE_DOT_EDGE,
      'circle-stroke-width': 1,
    },
  });
  map.addLayer({
    id: LICENCES,
    type: 'circle',
    source: LICENCES,
    paint: {
      'circle-radius': 4,
      'circle-color': LAND_SALE_DOT_EDGE,
      'circle-stroke-color': AROUND_COLOURS.licence,
      'circle-stroke-width': 2,
    },
  });
}
