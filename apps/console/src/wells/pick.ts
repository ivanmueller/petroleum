// Picking a well on the map (F-456-8): a click on a well's mark names its UWI to the workspace,
// which opens the panel only for a well among the rows it holds. The pointer is a hand over a
// mark. Nothing is asked of any source here.

import { useEffect, useRef } from 'react';

import { setHover } from '../map/hover';
import { WELLS_LAYER, type LayerEvent, type LayerHost } from './mapLayer';

/** The UWI of the first well under the pointer, or null (a property that is not a string). */
export function uwiOf(e: LayerEvent): string | null {
  const v = e.features?.[0]?.properties?.uwi;
  return typeof v === 'string' && v !== '' ? v : null;
}

export function usePickOnMap(host: LayerHost | null, onPick: (uwi: string) => void): void {
  const latest = useRef(onPick);
  useEffect(() => {
    latest.current = onPick;
  }, [onPick]);
  useEffect(() => {
    if (!host) return;
    const { pick } = host;
    const click = (e: LayerEvent) => {
      const uwi = uwiOf(e);
      if (uwi !== null) latest.current(uwi);
    };
    const enter = () => {
      setHover(pick.getCanvas(), WELLS_LAYER, true);
    };
    const leave = () => {
      setHover(pick.getCanvas(), WELLS_LAYER, false);
    };
    pick.on('click', WELLS_LAYER, click);
    pick.on('mouseenter', WELLS_LAYER, enter);
    pick.on('mouseleave', WELLS_LAYER, leave);
    return () => {
      pick.off('click', WELLS_LAYER, click);
      pick.off('mouseenter', WELLS_LAYER, enter);
      pick.off('mouseleave', WELLS_LAYER, leave);
      leave();
    };
  }, [host]);
}
