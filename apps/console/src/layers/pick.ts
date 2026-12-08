// Which thing a click picks first: the topmost (the specification, section 10), so, now that the
// column's order is the map's (F-491-2), the topmost in the column among the layers drawn at the
// click's point (F-495-D1-01). Each pickable layer asks whether a layer above it in the column has
// something there; a layer not drawn answers nothing. Within the wells, a mark before a leg is kept
// (wells/pick.ts). The Formations are not picked on the map.

import { parcelUnder } from '../landSales/pick';
import { segmentUnder } from '../pipelines/pick';
import type { LayerEvent, LayerHost } from '../wells/mapLayer';
import { wellUnder } from '../wells/pick';
import type { LayerKey } from './column';

const UNDER: Partial<Record<LayerKey, (host: LayerHost, e: LayerEvent) => boolean>> = {
  wells: wellUnder,
  pipes: segmentUnder,
  sales: parcelUnder,
};

/** Whether a layer above `key` in the column (top first) has something drawn at the click's point. */
export function coveredAbove(
  host: LayerHost,
  e: LayerEvent,
  order: readonly LayerKey[],
  key: LayerKey,
): boolean {
  for (const k of order) {
    if (k === key) return false;
    if (UNDER[k]?.(host, e)) return true;
  }
  return false;
}
