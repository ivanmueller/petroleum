// The pipelines on the map (F12; F-456-10; the old map's look, F-515): one GeoJSON source, each
// segment a MultiLineString of its parts, coloured by what it carries (or all in one colour,
// F-515-2), wider for a larger pipe and as the map comes closer, solid at its status's strength,
// dashed when permitted, dotted when its status is not given; the picked segment bolder, in its own
// pattern and strength (F-516); and over them an unseen, wider line that a click and the pointer
// find (the old map's 9 px). A kind switched off, or a line the filters leave out (F-515-2), is not
// put in the source: it is neither drawn nor found. Drawn under the wells' marks, whatever order
// the layers are added in. Written only while the map's style is loaded; a change of map type
// drops the source and the layers, and the next style load draws the lines kept in memory again,
// with no new request.

import type { ExpressionSpecification } from 'mapbox-gl';

import { wellsAnchor, type WellsMap } from '../wells/mapLayer';
import { PIPELINE_COLOUR, PIPELINE_KIND_COLOURS } from '../styles/tokens';
import { passes, START_FILTERS, type PipelineColourBy, type PipelineFilters } from './filters';
import {
  kindOf,
  sizeClassOf,
  STATUS_CLASSES,
  statusClassOf,
  STATUS_LOOK,
  type PipelineKind,
} from './kinds';
import type { PipelineLine } from './lines';

export const PIPELINES_SOURCE = 'pipelines';
/** The solid lines: the lowest of the pipelines' layers, which the others' anchors name. */
export const PIPELINES_LAYER = 'pipelines-lines';
export const PIPELINES_PERMITTED = 'pipelines-permitted';
export const PIPELINES_UNKNOWN = 'pipelines-unknown';
/** The picked line, bolder, in each status's look: solid, dashed, dotted (F-516). */
export const PIPELINES_PICKED = 'pipelines-picked';
export const PIPELINES_PICKED_PERMITTED = 'pipelines-picked-permitted';
export const PIPELINES_PICKED_UNKNOWN = 'pipelines-picked-unknown';
/** The unseen, wider line a click and the pointer find. */
export const PIPELINES_HIT = 'pipelines-hit';

/** The pipelines' layers, lowest first. */
export const PIPELINES_LAYERS = [
  PIPELINES_LAYER,
  PIPELINES_PERMITTED,
  PIPELINES_UNKNOWN,
  PIPELINES_PICKED,
  PIPELINES_PICKED_PERMITTED,
  PIPELINES_PICKED_UNKNOWN,
  PIPELINES_HIT,
] as const;

/**
 * A line's width in pixels at each zoom, by its size class (20-inch and up, 8-inch and up, 4-inch
 * and up, smaller or not given): the old map's table (apps/web/src/lib/pipelinesMap.ts).
 */
export const PIPELINE_WIDTHS: readonly [
  zoom: number,
  widths: readonly [number, number, number, number],
][] = [
  [4, [1, 0.7, 0.5, 0.4]],
  [8, [2.2, 1.5, 1, 0.7]],
  [11, [3.2, 2.3, 1.6, 1.1]],
  [14, [5, 3.6, 2.6, 1.9]],
  [18, [10, 7, 5, 3.5]],
];
/** How much wider the picked line is drawn. */
export const PICKED_EXTRA = 2.5;
/**
 * The unseen line's least width: about 4.5 px either side of a line's middle; wider with a wide
 * line, so it covers the line, picked and bolder, at every zoom (F-515-1-R1-02).
 */
export const HIT_WIDTH = 9;
export const HIT_WIDTH_BY = widthBy(PICKED_EXTRA, HIT_WIDTH);

/** The width expression, `extra` pixels wider than the line and never under `least`. */
export function widthBy(extra = 0, least = 0): ExpressionSpecification {
  const w = (n: number) => Math.max(least, n + extra);
  const stops = PIPELINE_WIDTHS.flatMap(([zoom, [huge, large, middle, small]]) => [
    zoom,
    [
      'match',
      ['get', 'size'],
      0,
      w(huge),
      1,
      w(large),
      2,
      w(middle),
      w(small),
    ] as ExpressionSpecification,
  ]);
  return ['interpolate', ['exponential', 1.3], ['zoom'], ...stops] as ExpressionSpecification;
}

/** Each line at its status's strength; a little lighter far out, where lines crowd. */
export const OPACITY: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  5,
  ['*', 0.7, ['get', 'strength']],
  10,
  ['*', 0.85, ['get', 'strength']],
];

interface LineProperties {
  id: number;
  line: string;
  kind: PipelineKind;
  colour: string;
  strength: number;
  size: number;
  dash: 'solid' | 'dashed' | 'dotted';
}

interface LinesCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'MultiLineString'; coordinates: [number, number][][] };
    properties: LineProperties;
  }[];
}

/**
 * What is drawn besides the lines: the kinds switched off, the picked segment's id, the filters
 * (F-515-2) and the colouring.
 */
export interface PipelinesDisplay {
  hiddenKinds: readonly PipelineKind[];
  picked: number | null;
  filters: PipelineFilters;
  colourBy: PipelineColourBy;
}

/** Every line drawn, coloured by what it carries: the tests' and an empty draw's display. */
export const NO_PIPELINES_DISPLAY: PipelinesDisplay = {
  hiddenKinds: [],
  picked: null,
  filters: { ...START_FILTERS, statuses: [...STATUS_CLASSES] },
  colourBy: 'carries',
};

export function toLineFeatures(
  lines: readonly PipelineLine[],
  display: Pick<PipelinesDisplay, 'hiddenKinds' | 'filters' | 'colourBy'> = NO_PIPELINES_DISPLAY,
): LinesCollection {
  const off = new Set(display.hiddenKinds);
  const features: LinesCollection['features'] = [];
  for (const l of lines) {
    const kind = kindOf(l.substance);
    if (off.has(kind) || !passes(l, display.filters)) continue;
    const look = STATUS_LOOK[statusClassOf(l.status)];
    features.push({
      type: 'Feature',
      geometry: { type: 'MultiLineString', coordinates: l.parts },
      properties: {
        id: l.id,
        line: l.line,
        kind,
        colour: display.colourBy === 'one' ? PIPELINE_COLOUR : PIPELINE_KIND_COLOURS[kind],
        strength: look.strength,
        size: sizeClassOf(l.diameterMm),
        dash: look.dash,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

const COLOUR: ExpressionSpecification = ['get', 'colour'];

/**
 * How each status's line is drawn, its pattern and its ends, and its layers: the lines, and the
 * picked line in the same look (F-516).
 */
const LOOKS = [
  {
    dash: 'solid',
    cap: 'round',
    dasharray: undefined,
    lines: PIPELINES_LAYER,
    picked: PIPELINES_PICKED,
  },
  {
    dash: 'dashed',
    cap: 'butt',
    dasharray: [2, 1.5],
    lines: PIPELINES_PERMITTED,
    picked: PIPELINES_PICKED_PERMITTED,
  },
  {
    dash: 'dotted',
    cap: 'round',
    dasharray: [0.1, 2],
    lines: PIPELINES_UNKNOWN,
    picked: PIPELINES_PICKED_UNKNOWN,
  },
] as const;
type Look = (typeof LOOKS)[number];

/** Draws these lines, replacing what was drawn; an empty list clears the map. */
export function drawPipelines(
  map: WellsMap,
  lines: readonly PipelineLine[],
  display: PipelinesDisplay = NO_PIPELINES_DISPLAY,
): void {
  const data = toLineFeatures(lines, display);
  const source = map.getSource(PIPELINES_SOURCE) as
    { setData(d: LinesCollection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(PIPELINES_SOURCE, { type: 'geojson', data });
  const before = wellsAnchor(map);
  const addLine = (
    id: string,
    look: Look,
    filter: ExpressionSpecification,
    extra: number,
  ): void => {
    map.addLayer(
      {
        id,
        type: 'line',
        source: PIPELINES_SOURCE,
        filter,
        layout: { 'line-join': 'round', 'line-cap': look.cap },
        paint: {
          'line-color': COLOUR,
          'line-width': widthBy(extra),
          'line-opacity': OPACITY,
          ...(look.dasharray ? { 'line-dasharray': [...look.dasharray] } : {}),
        },
      },
      before,
    );
  };
  // The lines of each look, lowest first; then each look's picked line, bolder, in its own
  // pattern and at its own strength, over all of them.
  // The picked segment is left out of its ordinary layer, so the thin stroke's pattern does not
  // show through the bolder one's gaps nor its strength add to it (F-516-D1-01).
  const id: ExpressionSpecification = ['get', 'id'];
  // No segment's id is 0 or less: with nothing picked, -1 is, which no segment is.
  const picked = display.picked ?? -1;
  const set = (layer: string, look: Look, filter: ExpressionSpecification, extra: number) => {
    if (!map.getLayer(layer)) addLine(layer, look, filter, extra);
    else map.setFilter(layer, filter);
  };
  for (const look of LOOKS)
    set(look.lines, look, ['all', ['==', ['get', 'dash'], look.dash], ['!=', id, picked]], 0);
  for (const look of LOOKS)
    set(
      look.picked,
      look,
      ['all', ['==', ['get', 'dash'], look.dash], ['==', id, picked]],
      PICKED_EXTRA,
    );
  if (!map.getLayer(PIPELINES_HIT))
    map.addLayer(
      {
        id: PIPELINES_HIT,
        type: 'line',
        source: PIPELINES_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': COLOUR, 'line-width': HIT_WIDTH_BY, 'line-opacity': 0 },
      },
      before,
    );
}
