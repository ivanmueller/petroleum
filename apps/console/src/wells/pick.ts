// Picking a well on the map (F-456-8; F-475-3): a click on a well's mark or leg names its UWI to
// the workspace, which opens the panel only for a well among the rows it holds. The pointer is a
// hand over a mark or a line, and from zoom 8 the leg under it is lit. One rule decides which well
// a point is (F-475-3-D1-02): the wells' marks first, then their lines, among the layers drawn and
// visible, the lit layers never a hit; the click, the hand and the lit leg all read it, so they
// cannot name different wells. The pipelines and parcels ask the same rule (`wellAt`). Nothing is
// asked of any source here.

import { useEffect, useRef } from 'react';

import { setHover } from '../map/hover';
import {
  WELLS_HIT_LAYERS,
  WELLS_LAYER,
  WELLS_LINE_LAYERS,
  WELLS_MARK_LAYERS,
  setLit,
  type LayerEvent,
  type LayerHost,
} from './mapLayer';

/** The UWI of the first well under the pointer, or null (a property that is not a string). */
export function uwiOf(e: LayerEvent): string | null {
  const v = e.features?.[0]?.properties?.uwi;
  return typeof v === 'string' && v !== '' ? v : null;
}

const uwiIn = (features: { properties?: Record<string, unknown> | null }[]): string | null =>
  uwiOf({ features });

/**
 * The well drawn at a point: a mark before a line, among the layers that exist (a layer not
 * visible answers nothing). An event with no point, which Mapbox never makes, is read from its own
 * features.
 */
export function wellAt(host: LayerHost, e: LayerEvent): string | null {
  if (!e.point) return uwiOf(e);
  for (const group of [WELLS_MARK_LAYERS, WELLS_LINE_LAYERS]) {
    const layers = group.filter((l) => host.gl.getLayer(l));
    if (layers.length === 0) continue;
    const found = uwiIn(host.pick.queryRenderedFeatures(e.point, { layers }));
    if (found !== null) return found;
  }
  return null;
}

/**
 * Whether any feature of the wells, a mark or a leg, is drawn at the click's point, so the click is
 * theirs (the pipelines' and the parcels' guard): the same layers the click itself reads.
 */
export function wellUnder(host: LayerHost, e: LayerEvent): boolean {
  if (!e.point) return false;
  const layers = WELLS_HIT_LAYERS.filter((l) => host.gl.getLayer(l));
  return layers.length > 0 && host.pick.queryRenderedFeatures(e.point, { layers }).length > 0;
}

export function usePickOnMap(host: LayerHost | null, onPick: (uwi: string) => void): void {
  const latest = useRef(onPick);
  useEffect(() => {
    latest.current = onPick;
  }, [onPick]);
  useEffect(() => {
    if (!host) return;
    const { pick } = host;
    const named = new WeakSet();
    const click = (e: LayerEvent) => {
      // One click reaches each wells layer it is over: it picks once.
      if (e.originalEvent) {
        if (named.has(e.originalEvent)) return;
        named.add(e.originalEvent);
      }
      const uwi = wellAt(host, e);
      if (uwi !== null) latest.current(uwi);
    };
    const move = (e: LayerEvent) => {
      const uwi = wellAt(host, e);
      setHover(pick.getCanvas(), WELLS_LAYER, uwi !== null);
      setLit(host.gl, uwi);
    };
    for (const layer of WELLS_HIT_LAYERS) {
      pick.on('click', layer, click);
      pick.on('mousemove', layer, move);
      pick.on('mouseleave', layer, move);
    }
    return () => {
      for (const layer of WELLS_HIT_LAYERS) {
        pick.off('click', layer, click);
        pick.off('mousemove', layer, move);
        pick.off('mouseleave', layer, move);
      }
      setHover(pick.getCanvas(), WELLS_LAYER, false);
      if (host.isStyled()) setLit(host.gl, null);
    };
  }, [host]);
}
