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
  DETAIL_GONE,
  WELLS_HIT_LAYERS,
  WELLS_LAYER,
  WELLS_LINE_LAYERS,
  WELLS_MARK_LAYERS,
  markIsShown,
  setLit,
  type LayerEvent,
  type LayerHost,
} from './mapLayer';

/** The UWI of the first well under the pointer, or null (a property that is not a string). */
export function uwiOf(e: LayerEvent): string | null {
  const v = e.features?.[0]?.properties?.uwi;
  return typeof v === 'string' && v !== '' ? v : null;
}

type Found = { properties?: Record<string, unknown> | null }[];

const uwiIn = (features: Found): string | null => uwiOf({ features });

/** The marks drawn at a point: a mark the shading has made invisible is no hit (F-475-4-D1-01). */
function marksAt(host: LayerHost, point: { x: number; y: number }, layers: string[]): Found {
  return host.pick
    .queryRenderedFeatures(point, { layers })
    .filter((f) => markIsShown(host.gl, f.properties));
}

/**
 * The lines drawn at a point: a lateral is faded out up to DETAIL_GONE, itself included, picked or
 * not, so there it is no hit (F-514-D1-03), as a bottom hole is not.
 */
function linesAt(host: LayerHost, point: { x: number; y: number }, layers: string[]): Found {
  if (host.gl.getZoom() <= DETAIL_GONE) return [];
  return host.pick.queryRenderedFeatures(point, { layers });
}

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
    const features =
      group === WELLS_MARK_LAYERS ? marksAt(host, e.point, layers) : linesAt(host, e.point, layers);
    const found = uwiIn(features);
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
  const marks = WELLS_MARK_LAYERS.filter((l) => host.gl.getLayer(l));
  if (marks.length > 0 && marksAt(host, e.point, marks).length > 0) return true;
  const lines = WELLS_LINE_LAYERS.filter((l) => host.gl.getLayer(l));
  return lines.length > 0 && linesAt(host, e.point, lines).length > 0;
}

/**
 * Picks a well unless something drawn above the wells is at the click's point: nothing, in a new
 * workspace's column, where the wells are on top; the workspace passes its column's order
 * (F-495-D1-01).
 */
export function usePickOnMap(
  host: LayerHost | null,
  onPick: (uwi: string) => void,
  covered: (host: LayerHost, e: LayerEvent) => boolean = () => false,
): void {
  const latest = useRef(onPick);
  const over = useRef(covered);
  useEffect(() => {
    latest.current = onPick;
    over.current = covered;
  }, [onPick, covered]);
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
      if (over.current(host, e)) return;
      const uwi = wellAt(host, e);
      if (uwi !== null) latest.current(uwi);
    };
    const move = (e: LayerEvent) => {
      // Lit and a hand only where a click would pick the well (F-495-R2-03).
      const uwi = over.current(host, e) ? null : wellAt(host, e);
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
