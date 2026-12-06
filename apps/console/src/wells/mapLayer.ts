// The wells on the map (F11): one GeoJSON source and one symbol layer, each well its status's mark.
// Written only while the map's style is loaded; a change of map type drops the source, the layer
// and the images, and the map's next style load draws the wells kept in memory again, with no new
// request (F-456-5-D1-03).

import { ST37_STATUS_CLASSES } from '@grain/domain';

import type { WellRow } from './answer';
import { WELL_LEG_COLOURS, WELL_STATUS_COLOURS } from '../styles/tokens';
import { legFeatures } from './legs';
import {
  MARK_PIXEL_RATIO,
  MARKS,
  SQUARE,
  SQUARE_IMAGE_ID,
  markImageId,
  type MarkImage,
} from './marks';

/** The part of Mapbox's map the wells use. */
export interface WellsMap {
  getBounds(): {
    getWest(): number;
    getSouth(): number;
    getEast(): number;
    getNorth(): number;
  } | null;
  /** The map's zoom, which chooses the pipelines' level (F-456-10). */
  getZoom(): number;
  on(type: 'moveend', listener: () => void): unknown;
  off(type: 'moveend', listener: () => void): unknown;
  hasImage(id: string): boolean;
  addImage(id: string, image: MarkImage, options: { pixelRatio: number }): void;
  getSource(id: string): unknown;
  addSource(id: string, source: { type: 'geojson'; data: unknown }): void;
  getLayer(id: string): unknown;
  /** `beforeId`: the layer to draw under (the pipelines under the wells, F-456-10). */
  addLayer(layer: Record<string, unknown>, beforeId?: string): void;
  setLayoutProperty(layer: string, name: string, value: unknown): void;
  /** The lit leg's layers show only the features their filter lets through (F-475-3). */
  setFilter(layer: string, filter: unknown): void;
  /** The picked well's larger marks and lines are set again at every draw (F-475-3). */
  setPaintProperty(layer: string, name: string, value: unknown): void;
}

/** A click or a pointer on the wells' layer, as Mapbox gives it: the features under the pointer. */
export interface LayerEvent {
  features?: { properties?: Record<string, unknown> | null }[];
  /** Where on the map's canvas, in pixels. */
  point?: { x: number; y: number };
  /** The browser's own event: one click names it once, however many layers it reaches. */
  originalEvent?: object;
}

/** The part of Mapbox's map that picking a well uses (F-456-8). */
export interface PickMap {
  on(
    type: 'click' | 'mouseenter' | 'mouseleave' | 'mousemove',
    layer: string,
    listener: (e: LayerEvent) => void,
  ): unknown;
  off(
    type: 'click' | 'mouseenter' | 'mouseleave' | 'mousemove',
    layer: string,
    listener: (e: LayerEvent) => void,
  ): unknown;
  getCanvas(): { style: { cursor: string } };
  /** The features drawn at a point, of these layers only: which thing a click picks first. A layer
   * that is not visible draws nothing and answers nothing. */
  queryRenderedFeatures(
    point: { x: number; y: number },
    options: { layers: string[] },
  ): { properties?: Record<string, unknown> | null }[];
}

/** What the base map hands the layers once it has loaded (map/BaseMap.tsx). */
export interface LayerHost {
  gl: WellsMap;
  /** Picking a well on the map (F-456-8). */
  pick: PickMap;
  /** True while the current style is loaded and the map may be written to. */
  isStyled(): boolean;
  /** Called after each style load (a change of map type); returns the way to stop. */
  onStyled(listener: () => void): () => void;
}

interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { uwi: string; status: string };
  }[];
}

export const WELLS_SOURCE = 'wells';
export const WELLS_LAYER = 'wells-points';
export const WELLS_LEGS_SOURCE = 'wells-legs';
export const LEGS_LINE = 'wells-legs-line';
export const LEGS_PLANNED = 'wells-legs-planned';
export const LEGS_BOTTOM = 'wells-legs-bottom';
export const LEGS_SURFACE = 'wells-legs-surface';
export const HOVER_LINE = 'wells-hover-line';
export const HOVER_PLANNED = 'wells-hover-planned';
export const HOVER_BOTTOM = 'wells-hover-bottom';
export const HOVER_SURFACE = 'wells-hover-surface';

/** The layers that draw a mark (a point), then those that draw a line: a mark is picked first. */
export const WELLS_MARK_LAYERS = [WELLS_LAYER, LEGS_SURFACE, LEGS_BOTTOM] as const;
export const WELLS_LINE_LAYERS = [LEGS_LINE, LEGS_PLANNED] as const;
/** Every base layer of the wells that answers a pointer; the lit layers never do. */
export const WELLS_HIT_LAYERS: readonly string[] = [...WELLS_MARK_LAYERS, ...WELLS_LINE_LAYERS];

/** The zoom from which a leg's line is drawn, fading in to DETAIL_FULL (the old map's numbers). */
export const DETAIL_GONE = 7.3;
export const DETAIL_FULL = 7.8;
/** The zoom from which the leg under the pointer is lit (the old map's). */
export const HOVER_FROM = 8;

export type ShowAs = 'dots' | 'legs';

/** How the wells are drawn: a setting of the layer, kept with the workspace. */
export interface WellsDisplay {
  showAs: ShowAs;
  planned: boolean;
}

export const DEFAULT_DISPLAY: WellsDisplay = { showAs: 'dots', planned: true };

/** What the legs drawn came to: the legend's planned-line count and the budget's notice. */
export interface LegsSummary {
  paths: number;
  planned: number;
  omitted: number;
}

const NO_LEGS: LegsSummary = { paths: 0, planned: 0, omitted: 0 };

interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { uwi: string; status: string };
  }[];
}

export function toFeatures(wells: readonly WellRow[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: wells.flatMap((w) =>
      w.surface
        ? [
            {
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: w.surface },
              properties: { uwi: w.uwi, status: w.statusClass },
            },
          ]
        : [],
    ),
  };
}

/** The picked well's mark is drawn larger, as the board draws it (F-456-8). */
export const PICKED_SIZE = 1.6;

/** The marks' size: the picked well's larger, every other well's as drawn. */
export function iconSize(picked: string | null): unknown {
  return picked === null ? 1 : ['case', ['==', ['get', 'uwi'], picked], PICKED_SIZE, 1];
}

const isPicked = (picked: string | null): unknown =>
  picked === null ? false : ['==', ['get', 'uwi'], picked];

const statusColour = [
  'match',
  ['get', 'status'],
  ...ST37_STATUS_CLASSES.flatMap((s) => [s, WELL_STATUS_COLOURS[s]]),
  WELL_LEG_COLOURS.unknown,
];

const INK = WELL_LEG_COLOURS.ink;

/** A zoom ramp whose stops may differ for the picked well (`case` inside a zoom interpolation). */
function ramp(picked: string | null, stops: [number, number, number][]): unknown {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    ...stops.flatMap(([z, normal, big]) => [
      z,
      picked === null ? normal : ['case', isPicked(picked), big, normal],
    ]),
  ];
}

const fade = (top: number): unknown => [
  'interpolate',
  ['linear'],
  ['zoom'],
  DETAIL_GONE,
  0,
  DETAIL_FULL,
  top,
];

const role = (r: string): unknown => ['==', ['get', 'role'], r];
/** A filter that lets nothing through: no leg is lit. */
export const NONE_LIT = ['==', ['get', 'uwi'], ''];
const lit = (r: string, uwi: string): unknown => ['all', role(r), ['==', ['get', 'uwi'], uwi]];

/** Lights the leg of this well, only its own line, bottom hole and surface hole, or none. */
export function setLit(map: WellsMap, uwi: string | null): void {
  if (!map.getLayer(HOVER_LINE)) return;
  map.setFilter(HOVER_LINE, uwi === null ? NONE_LIT : lit('path', uwi));
  map.setFilter(HOVER_PLANNED, uwi === null ? NONE_LIT : lit('planned', uwi));
  map.setFilter(HOVER_BOTTOM, uwi === null ? NONE_LIT : lit('bottom', uwi));
  map.setFilter(HOVER_SURFACE, uwi === null ? NONE_LIT : lit('surface', uwi));
}

const LINE_WIDTH: [number, number, number][] = [
  [DETAIL_GONE, 0.5, 1.2],
  [11, 1, 2],
  [14, 1.8, 3],
];
const PLANNED_WIDTH: [number, number, number][] = [
  [DETAIL_GONE, 1, 1.6],
  [11, 1.4, 2.2],
  [14, 2, 3],
];
const BOTTOM_RADIUS: [number, number, number][] = [
  [DETAIL_FULL, 1.6, 2.6],
  [11, 2.8, 4],
  [14, 5.6, 7],
];
const SURFACE_RADIUS: [number, number, number][] = [
  [5, 3.5, 5],
  [7.8, 3.5, 5],
  [9, 4, 6],
  [11, 5, 7],
  [13, 7, 9],
];

function addLegLayers(map: WellsMap, picked: string | null): void {
  const line = (id: string, r: string, dash: boolean) => {
    if (map.getLayer(id)) return;
    map.addLayer({
      id,
      type: 'line',
      source: WELLS_LEGS_SOURCE,
      minzoom: DETAIL_GONE,
      filter: role(r),
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': statusColour,
        'line-width': ramp(picked, dash ? PLANNED_WIDTH : LINE_WIDTH),
        'line-opacity': fade(dash ? 1 : 0.9),
        ...(dash ? { 'line-dasharray': [2, 2] } : {}),
      },
    });
  };
  line(LEGS_LINE, 'path', false);
  line(LEGS_PLANNED, 'planned', true);
  if (!map.getLayer(LEGS_BOTTOM))
    map.addLayer({
      id: LEGS_BOTTOM,
      type: 'circle',
      source: WELLS_LEGS_SOURCE,
      minzoom: DETAIL_GONE,
      filter: role('bottom'),
      layout: { visibility: 'none' },
      paint: {
        'circle-color': statusColour,
        'circle-radius': ramp(picked, BOTTOM_RADIUS),
        'circle-opacity': fade(1),
      },
    });
  if (!map.getLayer(LEGS_SURFACE))
    map.addLayer({
      id: LEGS_SURFACE,
      type: 'circle',
      source: WELLS_LEGS_SOURCE,
      filter: role('surface'),
      layout: { visibility: 'none' },
      paint: {
        'circle-color': statusColour,
        'circle-radius': ramp(picked, SURFACE_RADIUS),
        'circle-stroke-color': WELL_LEG_COLOURS.edge,
        'circle-stroke-width': 1.4,
      },
    });
  // The lit leg, over everything else of the wells, shown from zoom 8 and never a hit.
  const litLine = (id: string, dash: boolean) => {
    if (map.getLayer(id)) return;
    map.addLayer({
      id,
      type: 'line',
      source: WELLS_LEGS_SOURCE,
      minzoom: HOVER_FROM,
      filter: NONE_LIT,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': INK,
        'line-width': 2.2,
        ...(dash ? { 'line-dasharray': [2, 2] } : {}),
      },
    });
  };
  litLine(HOVER_LINE, false);
  litLine(HOVER_PLANNED, true);
  if (!map.getLayer(HOVER_BOTTOM))
    map.addLayer({
      id: HOVER_BOTTOM,
      type: 'circle',
      source: WELLS_LEGS_SOURCE,
      minzoom: HOVER_FROM,
      filter: NONE_LIT,
      paint: {
        'circle-color': INK,
        'circle-radius': 4,
        'circle-stroke-color': WELL_LEG_COLOURS.edge,
        'circle-stroke-width': 1.5,
      },
    });
  if (!map.getLayer(HOVER_SURFACE))
    map.addLayer({
      id: HOVER_SURFACE,
      type: 'symbol',
      source: WELLS_LEGS_SOURCE,
      minzoom: HOVER_FROM,
      filter: NONE_LIT,
      layout: {
        'icon-image': SQUARE_IMAGE_ID,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
}

/**
 * Draws these wells, replacing what was drawn; an empty list clears the map. `picked` is the UWI
 * of the well whose panel is open, drawn larger. Every layer of both ways to draw is made on the
 * first call, the dots first, so the layers drawn under the wells keep their place; the way not
 * chosen is hidden, and the lit leg is cleared by every redraw (its hit is of the last render).
 */
export function drawWells(
  map: WellsMap,
  wells: readonly WellRow[],
  picked: string | null = null,
  display: WellsDisplay = DEFAULT_DISPLAY,
): LegsSummary {
  for (const status of ST37_STATUS_CLASSES) {
    const id = markImageId(status);
    const image = MARKS.get(status);
    if (image && !map.hasImage(id)) map.addImage(id, image, { pixelRatio: MARK_PIXEL_RATIO });
  }
  if (!map.hasImage(SQUARE_IMAGE_ID))
    map.addImage(SQUARE_IMAGE_ID, SQUARE, { pixelRatio: MARK_PIXEL_RATIO });
  const legs = display.showAs === 'legs';
  const data = toFeatures(legs ? [] : wells);
  const source = map.getSource(WELLS_SOURCE) as { setData(d: FeatureCollection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(WELLS_SOURCE, { type: 'geojson', data });
  const built = legs ? legFeatures(wells, display.planned) : null;
  const legData = built?.data ?? { type: 'FeatureCollection' as const, features: [] };
  const legSource = map.getSource(WELLS_LEGS_SOURCE) as { setData(d: unknown): void } | undefined;
  if (legSource) legSource.setData(legData);
  else map.addSource(WELLS_LEGS_SOURCE, { type: 'geojson', data: legData });
  if (!map.getLayer(WELLS_LAYER))
    map.addLayer({
      id: WELLS_LAYER,
      type: 'symbol',
      source: WELLS_SOURCE,
      layout: {
        'icon-image': [
          'match',
          ['get', 'status'],
          ...ST37_STATUS_CLASSES.flatMap((s) => [s, markImageId(s)]),
          '',
        ],
        'icon-size': iconSize(picked),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  else map.setLayoutProperty(WELLS_LAYER, 'icon-size', iconSize(picked));
  addLegLayers(map, picked);
  for (const id of [LEGS_LINE, LEGS_PLANNED, LEGS_BOTTOM, LEGS_SURFACE])
    map.setLayoutProperty(id, 'visibility', legs ? 'visible' : 'none');
  map.setLayoutProperty(WELLS_LAYER, 'visibility', legs ? 'none' : 'visible');
  map.setPaintProperty(LEGS_LINE, 'line-width', ramp(picked, LINE_WIDTH));
  map.setPaintProperty(LEGS_PLANNED, 'line-width', ramp(picked, PLANNED_WIDTH));
  map.setPaintProperty(LEGS_BOTTOM, 'circle-radius', ramp(picked, BOTTOM_RADIUS));
  map.setPaintProperty(LEGS_SURFACE, 'circle-radius', ramp(picked, SURFACE_RADIUS));
  setLit(map, null);
  return built ? { paths: built.paths, planned: built.planned, omitted: built.omitted } : NO_LEGS;
}
