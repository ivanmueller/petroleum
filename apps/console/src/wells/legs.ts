// The wells' legs as map features (F-475-3; the contract, section 3a). Pure: rows in, features out.
// A row is a leg. A leg with a usable drilled `path` is that line; a leg with no usable path and a
// `plannedBottom` is a straight planned line from its surface hole (only while Planned lines is
// on); a missing or malformed value is unknown, never a line to nowhere, and the well keeps its
// dot. Bounded against hostile answers: a path past MAX_PATH_VERTICES is not used, and the
// features of one paint hold at most LEG_VERTEX_BUDGET vertices; a leg past the budget keeps its
// dot and is counted in `omitted`, so the screen can say so (F-475-3-D1-06).

import type { WellRow } from './answer';
import { labelFields, type LabelFields } from './labels';
import { wellSymbol, type WellSymbol } from './symbol';

export const MAX_PATH_VERTICES = 5_000;
export const LEG_VERTEX_BUDGET = 400_000;

export type LegRole = 'path' | 'planned' | 'bottom' | 'surface';

export interface LegProperties extends LabelFields {
  uwi: string;
  status: string;
  role: LegRole;
  /** The well's symbol, on its surface and bottom holes (F-512): drawn there under Symbol. */
  symbol?: WellSymbol;
}

export type LegFeature =
  | {
      type: 'Feature';
      geometry: { type: 'LineString'; coordinates: [number, number][] };
      properties: LegProperties;
    }
  | {
      type: 'Feature';
      geometry: { type: 'Point'; coordinates: [number, number] };
      properties: LegProperties;
    };

export interface LegFeatures {
  type: 'FeatureCollection';
  features: LegFeature[];
}

export interface LegsResult {
  data: LegFeatures;
  /** Rows whose drilled path is drawn as a line. */
  paths: number;
  /** Rows whose planned line is drawn. */
  planned: number;
  /** Rows that have a line to draw but were left to their dot by the budget. */
  omitted: number;
}

/** A point in range: both numbers finite, longitude within 180, latitude within 90. */
export function validPoint(p: unknown): p is [number, number] {
  return (
    Array.isArray(p) &&
    p.length >= 2 &&
    typeof p[0] === 'number' &&
    typeof p[1] === 'number' &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  );
}

/** The drilled path as a line, or null: fewer than two vertices, too many, or one out of range. */
export function usablePath(path: unknown): [number, number][] | null {
  if (!Array.isArray(path) || path.length < 2 || path.length > MAX_PATH_VERTICES) return null;
  const out: [number, number][] = [];
  for (const p of path) {
    if (!validPoint(p)) return null;
    out.push([p[0], p[1]]);
  }
  return out;
}

/**
 * The features for these rows (already through the status and other filters, so a row the filters
 * removed has no line and no dot). Every row keeps a small dot at its surface hole.
 */
export function legFeatures(rows: readonly WellRow[], planned: boolean): LegsResult {
  const features: LegFeature[] = [];
  let paths = 0;
  let plannedDrawn = 0;
  let omitted = 0;
  let budget = LEG_VERTEX_BUDGET;
  for (const w of rows) {
    if (!validPoint(w.surface)) continue;
    const surface: [number, number] = [w.surface[0], w.surface[1]];
    const base = { uwi: w.uwi, status: w.statusClass };
    const symbol = wellSymbol(w);
    // The label's fields only on what a label is drawn on: the lines and the surface hole.
    const named = { ...base, ...labelFields(w) };
    const path = usablePath(w.path);
    const plannedEnd =
      path === null && planned && validPoint(w.plannedBottom) ? w.plannedBottom : null;
    const need = path ? path.length : plannedEnd ? 2 : 0;
    if (need > 0 && need <= budget) {
      budget -= need;
      if (path) {
        paths += 1;
        features.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: path },
          properties: { ...named, role: 'path' },
        });
        // A bottom hole is drawn only where the publisher gives one (D1-05).
        if (validPoint(w.bottom))
          features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [w.bottom[0], w.bottom[1]] },
            properties: { ...base, symbol, role: 'bottom' },
          });
      } else if (plannedEnd) {
        plannedDrawn += 1;
        features.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: [surface, [plannedEnd[0], plannedEnd[1]]] },
          properties: { ...named, role: 'planned' },
        });
      }
    } else if (need > 0) omitted += 1;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: surface },
      properties: { ...named, symbol, role: 'surface' },
    });
  }
  return {
    data: { type: 'FeatureCollection', features },
    paths,
    planned: plannedDrawn,
    omitted,
  };
}
