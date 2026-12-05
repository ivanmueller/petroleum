// The pipelines on the map (F12; F-456-10): one GeoJSON source and one line layer, each segment a
// MultiLineString of its parts, in the layer's one colour. Drawn under the wells' marks, whatever
// order the two layers are added in: the wells, drawn on top, are what a click picks first.
// Written only while the map's style is loaded; a change of map type drops the source and the
// layer, and the next style load draws the lines kept in memory again, with no new request.

import { WELLS_LAYER, type WellsMap } from '../wells/mapLayer';
import { PIPELINE_COLOUR } from '../styles/tokens';
import type { PipelineLine } from './lines';

export const PIPELINES_SOURCE = 'pipelines';
export const PIPELINES_LAYER = 'pipelines-lines';

/** The line's width on the map, as the board draws it. */
export const PIPELINE_WIDTH = 2.5;

interface LinesCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'MultiLineString'; coordinates: [number, number][][] };
    properties: { id: number; line: string };
  }[];
}

export function toLineFeatures(lines: readonly PipelineLine[]): LinesCollection {
  return {
    type: 'FeatureCollection',
    features: lines.map((l) => ({
      type: 'Feature' as const,
      geometry: { type: 'MultiLineString' as const, coordinates: l.parts },
      properties: { id: l.id, line: l.line },
    })),
  };
}

/** Draws these lines, replacing what was drawn; an empty list clears the map. */
export function drawPipelines(map: WellsMap, lines: readonly PipelineLine[]): void {
  const data = toLineFeatures(lines);
  const source = map.getSource(PIPELINES_SOURCE) as
    { setData(d: LinesCollection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(PIPELINES_SOURCE, { type: 'geojson', data });
  if (!map.getLayer(PIPELINES_LAYER))
    map.addLayer(
      {
        id: PIPELINES_LAYER,
        type: 'line',
        source: PIPELINES_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': PIPELINE_COLOUR, 'line-width': PIPELINE_WIDTH },
      },
      map.getLayer(WELLS_LAYER) ? WELLS_LAYER : undefined,
    );
}
