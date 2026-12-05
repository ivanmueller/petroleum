// The wells on the map (F11): one GeoJSON source and one symbol layer, each well its status's mark.
// Written only while the map's style is loaded; a change of map type drops the source, the layer
// and the images, and the map's next style load draws the wells kept in memory again, with no new
// request (F-456-5-D1-03).

import { ST37_STATUS_CLASSES } from '@grain/domain';

import type { WellRow } from './answer';
import { MARK_PIXEL_RATIO, MARKS, markImageId, type MarkImage } from './marks';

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
}

/** A click or a pointer on the wells' layer, as Mapbox gives it: the features under the pointer. */
export interface LayerEvent {
  features?: { properties?: Record<string, unknown> | null }[];
  /** Where on the map's canvas, in pixels. */
  point?: { x: number; y: number };
}

/** The part of Mapbox's map that picking a well uses (F-456-8). */
export interface PickMap {
  on(
    type: 'click' | 'mouseenter' | 'mouseleave',
    layer: string,
    listener: (e: LayerEvent) => void,
  ): unknown;
  off(
    type: 'click' | 'mouseenter' | 'mouseleave',
    layer: string,
    listener: (e: LayerEvent) => void,
  ): unknown;
  getCanvas(): { style: { cursor: string } };
  /** The features drawn at a point, of these layers only: which thing a click picks first. */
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

/**
 * Draws these wells, replacing what was drawn; an empty list clears the map. `picked` is the UWI
 * of the well whose panel is open, drawn larger.
 */
export function drawWells(
  map: WellsMap,
  wells: readonly WellRow[],
  picked: string | null = null,
): void {
  for (const status of ST37_STATUS_CLASSES) {
    const id = markImageId(status);
    const image = MARKS.get(status);
    if (image && !map.hasImage(id)) map.addImage(id, image, { pixelRatio: MARK_PIXEL_RATIO });
  }
  const data = toFeatures(wells);
  const source = map.getSource(WELLS_SOURCE) as { setData(d: FeatureCollection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(WELLS_SOURCE, { type: 'geojson', data });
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
}
