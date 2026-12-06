// Picking a land sale parcel on the map (F-456-11): a click on a parcel's fill or its dot names its
// id to the workspace, which opens the parcel's place only for a parcel among those it holds.
// Which thing a click picks first is kept through the redesign: the topmost. The wells' marks and
// the pipelines are drawn over the parcels, so a click with either under its point is theirs
// (wells/pick.ts, pipelines/pick.ts) and does nothing here. The pointer is a hand over a parcel.
// Nothing is asked of any source here.

import { useEffect, useRef } from 'react';

import { setHover } from '../map/hover';
import { PIPELINES_LAYER } from '../pipelines/mapLayer';
import type { LayerEvent, LayerHost } from '../wells/mapLayer';
import { wellUnder } from '../wells/pick';
import { LAND_SALES_DOTS, LAND_SALES_FILL } from './mapLayer';

/** The id of the first parcel under the pointer, or null (anything but a whole number's text). */
export function parcelIdOf(e: LayerEvent): string | null {
  const v = e.features?.[0]?.properties?.id;
  return typeof v === 'string' && /^[1-9]\d{0,17}$/.test(v) ? v : null;
}

/** Whether a well's mark or a pipeline is drawn at the click's point, so the click is theirs. */
export function aboveUnder(host: LayerHost, e: LayerEvent): boolean {
  if (!e.point) return false;
  if (wellUnder(host, e)) return true;
  if (!host.gl.getLayer(PIPELINES_LAYER)) return false;
  return host.pick.queryRenderedFeatures(e.point, { layers: [PIPELINES_LAYER] }).length > 0;
}

export function usePickParcel(host: LayerHost | null, onPick: (id: string) => void): void {
  const latest = useRef(onPick);
  useEffect(() => {
    latest.current = onPick;
  }, [onPick]);
  useEffect(() => {
    if (!host) return;
    const { pick } = host;
    const click = (e: LayerEvent) => {
      if (aboveUnder(host, e)) return;
      const id = parcelIdOf(e);
      if (id !== null) latest.current(id);
    };
    const offs: (() => void)[] = [];
    for (const layer of [LAND_SALES_FILL, LAND_SALES_DOTS]) {
      const enter = () => {
        setHover(pick.getCanvas(), layer, true);
      };
      const leave = () => {
        setHover(pick.getCanvas(), layer, false);
      };
      pick.on('click', layer, click);
      pick.on('mouseenter', layer, enter);
      pick.on('mouseleave', layer, leave);
      offs.push(() => {
        pick.off('click', layer, click);
        pick.off('mouseenter', layer, enter);
        pick.off('mouseleave', layer, leave);
        leave();
      });
    }
    return () => {
      for (const off of offs) off();
    };
  }, [host]);
}
