// The part of the map a panel leaves free (F-456-8-R1-01): Zoom to well flies the well to the
// middle of it, not under the panel. A panel wider than half the map lies across its bottom (a
// phone); a narrower one stands at its right (the board).

export interface Padding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

/** Keeps at least this much of the map free on each axis, whatever the panel covers. */
const LEAST_FREE = 40;

export function freePadding(map: Rect, panel: Rect | null): Padding {
  const none = { top: 0, bottom: 0, left: 0, right: 0 };
  if (!panel || map.width <= 0 || map.height <= 0) return none;
  if (panel.width > map.width / 2) {
    const bottom = Math.min(Math.max(0, map.bottom - panel.top), map.height - LEAST_FREE);
    return { ...none, bottom: Math.max(0, bottom) };
  }
  const right = Math.min(Math.max(0, map.right - panel.left), map.width - LEAST_FREE);
  return { ...none, right: Math.max(0, right) };
}
