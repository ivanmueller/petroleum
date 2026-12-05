// The boxes asked for a view of the map (F-456-5-D1-02). Mapbox gives a view's bounds in
// longitudes that can run past ±180 (a view across the antimeridian, or a world copy); the route
// takes ordered boxes inside -180..180. So the longitudes are brought into range and a view that
// crosses 180° is split in two. A view as wide as the world is one box of the whole range.

import type { Box } from './answer';

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

const clampLat = (v: number) => Math.min(90, Math.max(-90, v));

/** The boxes to ask for, one or two; none when the bounds are not numbers or hold no area. */
export function viewBoxes(bounds: Bounds): Box[] {
  const { west, east } = bounds;
  const south = clampLat(bounds.south);
  const north = clampLat(bounds.north);
  if (![west, east, south, north].every(Number.isFinite)) return [];
  if (!(south < north)) return [];
  const span = east - west;
  if (!(span > 0)) return [];
  if (span >= 360) return [{ west: -180, south, east: 180, north }];
  // West brought into [-180, 180); east follows it by the same span.
  const w = ((((west + 180) % 360) + 360) % 360) - 180;
  const e = w + span;
  if (e <= 180) return [{ west: w, south, east: e, north }];
  return [
    { west: w, south, east: 180, north },
    { west: -180, south, east: e - 360, north },
  ].filter((b) => b.west < b.east);
}
