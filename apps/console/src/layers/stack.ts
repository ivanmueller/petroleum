// The map draws the layers in the column's order, the top of the column on top (F-491-2; the board
// "Layer groups and reordering"). Each layer draws with several of the map's own layers; their order
// among themselves is kept as each layer's module set it. The Township grid, a map setting, is not
// in the column and stays under them all. Which thing a click picks first is not changed by this
// (the specification, section 10): picking asks each layer in its own fixed order.

import { useEffect } from 'react';

import { FORMATIONS_LAYERS } from '../formations/mapLayer';
import { LAND_SALES_DOTS, LAND_SALES_EDGE, LAND_SALES_FILL } from '../landSales/mapLayer';
import { PIPELINES_LAYERS } from '../pipelines/mapLayer';
import {
  HOVER_BOTTOM,
  HOVER_LINE,
  HOVER_PLANNED,
  HOVER_SURFACE,
  LEGS_BOTTOM,
  LEGS_BOTTOM_SYMBOL,
  LEGS_LINE,
  LEGS_PLANNED,
  LEGS_SURFACE,
  LEGS_SURFACE_SYMBOL,
  SHADE_LAYER,
  WELLS_LABEL_LAYERS,
  WELLS_LAYER,
  type LayerHost,
} from '../wells/mapLayer';
import type { LayerKey } from './column';

/** The map's layers each of ours draws with. */
export const MAP_LAYERS: Record<LayerKey, readonly string[]> = {
  wells: [
    SHADE_LAYER,
    WELLS_LAYER,
    LEGS_LINE,
    LEGS_PLANNED,
    LEGS_BOTTOM,
    LEGS_BOTTOM_SYMBOL,
    LEGS_SURFACE,
    LEGS_SURFACE_SYMBOL,
    HOVER_LINE,
    HOVER_PLANNED,
    HOVER_BOTTOM,
    HOVER_SURFACE,
    ...WELLS_LABEL_LAYERS,
  ],
  pipes: PIPELINES_LAYERS,
  forms: FORMATIONS_LAYERS,
  sales: [LAND_SALES_FILL, LAND_SALES_EDGE, LAND_SALES_DOTS],
};

/** The part of Mapbox's map the order uses. */
export interface StackMap {
  getStyle(): { layers?: readonly { id: string }[] } | undefined;
  moveLayer(id: string, beforeId?: string): void;
  on(type: 'styledata', listener: () => void): unknown;
  off(type: 'styledata', listener: () => void): unknown;
}

/**
 * The map's layers of ours, bottom first, as they should be for this column order (top first):
 * those on the map now, each layer's own in the order they stand on the map.
 */
export function wanted(onMap: readonly string[], order: readonly LayerKey[]): string[] {
  // Each of our map layers, with its layer's place in the column (0 at the top).
  const rank = new Map<string, number>();
  order.forEach((key, i) => {
    for (const id of MAP_LAYERS[key]) rank.set(id, i);
  });
  // Bottom first: the last in the column first; within a layer, as they stand (a stable sort).
  return onMap
    .flatMap((id, at) => {
      const r = rank.get(id);
      return r === undefined ? [] : [{ id, at, r }];
    })
    .sort((a, b) => b.r - a.r || a.at - b.at)
    .map((x) => x.id);
}

/**
 * Puts our layers in the column's order, on top of the rest, moving none when they already stand
 * so: a move makes the map tell of a change to its style again, and this then finds nothing to do.
 */
export function restack(map: StackMap, order: readonly LayerKey[]): void {
  const onMap = (map.getStyle()?.layers ?? []).map((l) => l.id);
  const want = wanted(onMap, order);
  const ours = new Set(want);
  const now = onMap.filter((id) => ours.has(id));
  const top = onMap.slice(onMap.length - want.length);
  if (now.every((id, i) => id === want[i]) && top.every((id, i) => id === want[i])) return;
  for (const id of want) map.moveLayer(id);
}

/**
 * What to run whenever the map's style changes: the order put right, once at a time. A move can make
 * the map tell of a change at once, inside the move; that call is skipped, since the moves under way
 * finish the order (F-495-R1-01).
 */
export function keepOrder(
  map: StackMap,
  order: readonly LayerKey[],
  isStyled: () => boolean,
): () => void {
  let busy = false;
  return () => {
    if (busy || !isStyled()) return;
    busy = true;
    try {
      restack(map, order);
    } finally {
      busy = false;
    }
  };
}

/**
 * Keeps the map in the column's order: now, at each change of the order, and whenever the map's
 * style changes (a layer drawn for the first time, or a change of map type, adds its layers where its
 * module puts them).
 */
export function useLayerOrder(host: LayerHost | null, order: readonly LayerKey[]): void {
  const key = order.join(' ');
  useEffect(() => {
    if (!host) return;
    const map = host.gl as unknown as StackMap;
    if (typeof map.moveLayer !== 'function' || typeof map.getStyle !== 'function') return;
    // An empty column orders nothing (F-481-1-D1-01): ''.split(' ') would give one blank key.
    const keys = (key ? key.split(' ') : []) as LayerKey[];
    const apply = keepOrder(map, keys, () => host.isStyled());
    apply();
    map.on('styledata', apply);
    return () => {
      map.off('styledata', apply);
    };
  }, [host, key]);
}
