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

/**
 * The part of the map every open panel leaves free (F-456-13-D1-01): the Layers panel and the
 * layer's editor at the left, the well's panel at the right, or a panel across the bottom on a
 * phone. A panel wider than half the map pads the bottom; the narrower ones leave the map the
 * widest stretch across that none of them covers, and the padding is the rest. When that stretch is
 * narrower than LEAST_FREE, nothing is padded across and the point goes to the map's middle.
 */
export function clearOfPanels(map: Rect, panels: readonly Rect[]): Padding {
  const none = { top: 0, bottom: 0, left: 0, right: 0 };
  if (map.width <= 0 || map.height <= 0) return none;
  let bottom = 0;
  const across: [number, number][] = [];
  for (const panel of panels) {
    if (panel.width <= 0 || panel.height <= 0) continue;
    if (panel.right <= map.left || panel.left >= map.right) continue;
    if (panel.bottom <= map.top || panel.top >= map.bottom) continue;
    if (panel.width > map.width / 2) bottom = Math.max(bottom, map.bottom - panel.top);
    else across.push([Math.max(panel.left, map.left), Math.min(panel.right, map.right)]);
  }
  across.sort((a, b) => a[0] - b[0]);
  let best: [number, number] = [map.left, map.left];
  let from = map.left;
  for (const [left, right] of [...across, [map.right, map.right] as [number, number]]) {
    if (left - from > best[1] - best[0]) best = [from, left];
    from = Math.max(from, right);
  }
  const wide = best[1] - best[0] >= LEAST_FREE;
  return {
    top: 0,
    bottom: Math.max(0, Math.min(bottom, map.height - LEAST_FREE)),
    left: wide ? best[0] - map.left : 0,
    right: wide ? map.right - best[1] : 0,
  };
}
