// The ground around the parcels on offer (F-557-5): the province's mapped roads, the First Nations
// reserves, and what a satellite picture shows, the cleared sites and the roads on no map. Shared by the
// loader (scripts/load-ground.js) and the Worker.

/** The satellite picture is kept as map squares of this zoom, 256 pixels a side: about 11 m a pixel. */
export const PICTURE_ZOOM = 13;
/** How far around each parcel the ground is read, in kilometres. */
export const GROUND_KM = 5;

export const ROADS_URL =
  'https://geospatial.alberta.ca/titan/rest/services/base_access/base_access_road_roadevent/MapServer/6';
export const RESERVES_URL =
  'https://geospatial.alberta.ca/titan/rest/services/boundary/first_nations_land/MapServer/0';

export type RoadKind = 'paved' | 'gravel' | 'trail';
/** The province's own kinds of road (FEATURE_TYPE), as the page draws them. */
const ROAD_TYPES: Readonly<Record<number, RoadKind | 'left out'>> = {
  1: 'left out', // Ferry Crossing
  2: 'trail', // Ford/Winter Crossing
  3: 'paved', // Interchange Ramp
  4: 'gravel', // One Lane Gravel Road
  5: 'gravel', // Two Lane Gravel Road
  6: 'paved', // Divided Paved Road
  7: 'paved', // One Lane Undivided Paved Road
  8: 'paved', // Two Lane Undivided Paved Road
  9: 'paved', // Four Lane Undivided Paved Road
  10: 'trail', // Driveway
  12: 'trail', // Winter Road
  14: 'trail', // Dry-Weather Road
};

export interface MappedRoad {
  kind: RoadKind;
  /** The day the province last drew it; null when it gives none. */
  drawn: string | null;
  parts: [number, number][][];
}
interface Feature {
  properties?: Record<string, unknown> | null;
  geometry?: { type?: unknown; coordinates?: unknown } | null;
}
const isPoint = (v: unknown): v is [number, number] =>
  Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]);

/** One road of the province's; 'left out' for a ferry, null when it cannot be read. */
export function mappedRoad(feature: Feature): MappedRoad | 'left out' | null {
  const { FEATURE_TYPE: type, GEO_DATE: day } = feature.properties ?? {};
  const kind = typeof type === 'number' ? ROAD_TYPES[type] : undefined;
  if (kind === undefined || kind === 'left out') return kind ?? null;
  const { type: shape, coordinates } = feature.geometry ?? {};
  const parts: unknown =
    shape === 'LineString' ? [coordinates] : shape === 'MultiLineString' ? coordinates : null;
  if (!Array.isArray(parts) || parts.length === 0) return null;
  const lines: [number, number][][] = [];
  for (const part of parts as unknown[]) {
    if (!Array.isArray(part) || part.length < 2 || !part.every(isPoint)) return null;
    lines.push(part.map(([lon, lat]) => [lon, lat]));
  }
  const drawn = typeof day === 'string' ? day.slice(0, 10) : null;
  if (drawn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(drawn)) return null;
  return { kind, drawn, parts: lines };
}
