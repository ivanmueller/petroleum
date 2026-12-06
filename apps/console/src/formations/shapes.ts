// What the Formations layer lets through to the map (F-475-5a). An answer is checked whole before it
// is kept: a formation whose answer is not valid, or is over budget, is a failure of that formation,
// never a drawing cut short (F-475-5a-D1-06): a polygon is drawn with every hole or not at all, so
// no excluded area is ever filled and no edge is invented by closing a cut ring.

import type { FormationAnswer, Point, Polygon, Ring } from './answer';

/** The most vertices one answer's outline may hold (the largest real file holds 11,641). */
export const MAX_OUTLINE_VERTICES = 20_000;
/** The most zones one answer may hold, and the most vertices all its zones together. */
export const MAX_ZONES = 64;
export const MAX_ZONE_VERTICES = 5_000;

const isPoint = (p: unknown): p is Point =>
  Array.isArray(p) &&
  p.length === 2 &&
  typeof p[0] === 'number' &&
  typeof p[1] === 'number' &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) &&
  p[0] >= -180 &&
  p[0] <= 180 &&
  p[1] >= -90 &&
  p[1] <= 90;

/** A closed ring of four points or more, every one in range. */
export function isRing(r: unknown): r is Ring {
  if (!Array.isArray(r) || r.length < 4) return false;
  if (!r.every(isPoint)) return false;
  const a: Point | undefined = r[0];
  const b: Point | undefined = r[r.length - 1];
  return a?.[0] === b?.[0] && a?.[1] === b?.[1];
}

function polygonsOk(list: unknown): list is Polygon[] {
  return (
    Array.isArray(list) &&
    list.length > 0 &&
    list.every((poly) => Array.isArray(poly) && poly.length > 0 && poly.every(isRing))
  );
}

const vertices = (polys: readonly Polygon[]): number =>
  polys.reduce((n, poly) => n + poly.reduce((m, ring) => m + ring.length, 0), 0);

/**
 * The answer as a checked `FormationAnswer`, or null when anything is wrong or over budget. Nothing
 * of an unchecked answer is kept.
 */
export function checkAnswer(raw: unknown): FormationAnswer | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const a = raw as Record<string, unknown>;
  if (!polygonsOk(a.outline) || vertices(a.outline) > MAX_OUTLINE_VERTICES) return null;
  let zones: FormationAnswer['zones'] = null;
  if (a.zones !== null) {
    const z = a.zones;
    if (!Array.isArray(z) || z.length > MAX_ZONES) return null;
    let n = 0;
    for (const zone of z as unknown[]) {
      if (typeof zone !== 'object' || zone === null) return null;
      const { wells, ring } = zone as Record<string, unknown>;
      if (typeof wells !== 'number' || !Number.isInteger(wells) || wells < 0) return null;
      if (!isRing(ring)) return null;
      n += ring.length;
    }
    if (n > MAX_ZONE_VERTICES) return null;
    zones = z as NonNullable<FormationAnswer['zones']>;
  }
  const date = a.zonesDate;
  if (date !== null && typeof date !== 'string') return null;
  return { outline: a.outline, zones, zonesDate: date };
}

export interface Collection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'MultiPolygon'; coordinates: Polygon[] };
    properties: { key: string };
  }[];
}

/** The outlines of the formations that are on and held, each feature marked with its key. */
export function toOutlineFeatures(held: ReadonlyMap<string, FormationAnswer>): Collection {
  return {
    type: 'FeatureCollection',
    features: [...held].map(([key, a]) => ({
      type: 'Feature' as const,
      geometry: { type: 'MultiPolygon' as const, coordinates: a.outline },
      properties: { key },
    })),
  };
}

/** The zones of those formations, one feature each (none for a formation whose zones are null). */
export function toZoneFeatures(held: ReadonlyMap<string, FormationAnswer>): Collection {
  return {
    type: 'FeatureCollection',
    features: [...held].flatMap(([key, a]) =>
      (a.zones ?? []).map((z) => ({
        type: 'Feature' as const,
        geometry: { type: 'MultiPolygon' as const, coordinates: [[z.ring]] },
        properties: { key },
      })),
    ),
  };
}
