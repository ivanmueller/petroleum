// Picking a pipeline segment on the map (F-456-10): a click on a line, or within about 4.5 px of
// its middle (the unseen hit line, F-515), names its segment's id to
// the workspace, which opens the segment's panel only for a line among those it holds. Which thing
// a click picks first is kept through the redesign: the topmost, and the wells' marks are drawn
// over the lines, so a click with a well's mark under it is the well's (wells/pick.ts) and does
// nothing here. The pointer is a hand over a line. Nothing is asked of any source here.

import { useEffect, useRef } from 'react';

import { setHover } from '../map/hover';
import type { LayerEvent, LayerHost } from '../wells/mapLayer';
import { wellUnder } from '../wells/pick';
import { PIPELINES_HIT } from './mapLayer';

/** The id of the first segment under the pointer, or null (anything but a positive integer). */
export function segmentIdOf(e: LayerEvent): number | null {
  const v = e.features?.[0]?.properties?.id;
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null;
}

/** Whether a pipeline is drawn at the click's point (F-495-D1-01). */
export function segmentUnder(host: LayerHost, e: LayerEvent): boolean {
  if (!e.point || !host.gl.getLayer(PIPELINES_HIT)) return false;
  return host.pick.queryRenderedFeatures(e.point, { layers: [PIPELINES_HIT] }).length > 0;
}

/**
 * Picks a segment unless something drawn above the pipelines is at the click's point: by default
 * the wells, as in a new workspace's column; the workspace passes its column's order (F-495-D1-01).
 */
export function usePickSegment(
  host: LayerHost | null,
  onPick: (id: number) => void,
  covered: (host: LayerHost, e: LayerEvent) => boolean = wellUnder,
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
    const click = (e: LayerEvent) => {
      if (over.current(host, e)) return;
      const id = segmentIdOf(e);
      if (id !== null) latest.current(id);
    };
    const enter = () => {
      setHover(pick.getCanvas(), PIPELINES_HIT, true);
    };
    const leave = () => {
      setHover(pick.getCanvas(), PIPELINES_HIT, false);
    };
    pick.on('click', PIPELINES_HIT, click);
    pick.on('mouseenter', PIPELINES_HIT, enter);
    pick.on('mouseleave', PIPELINES_HIT, leave);
    return () => {
      pick.off('click', PIPELINES_HIT, click);
      pick.off('mouseenter', PIPELINES_HIT, enter);
      pick.off('mouseleave', PIPELINES_HIT, leave);
      leave();
    };
  }, [host]);
}
