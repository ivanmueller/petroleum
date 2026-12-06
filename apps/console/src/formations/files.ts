// The Formations layer's real source (F-475-5c, G7): the 22 outline files the old map fetched,
// open to anyone in the web app's public folder (`apps/web/public/outlines/`, the owner, 2026-12-06:
// "public for now"; a route behind sign-in is for later, F-313-1-R1-13). Same address as the app,
// nothing sent to another service. A file is turned into the layer's answer here and checked whole
// by `checkAnswer` before it is kept (shapes.ts). The files hold outlines only, so zones are "not
// available" (null) until the wells route's formations supply them (G8); nothing is made up here.

import { FORMATION_OUTLINES } from '@grain/domain';

import type { FormationAnswer, FormationsSource, Polygon } from './answer';

/** The largest file the layer reads (the largest real one is about 0.5 MB). */
export const MAX_FILE_BYTES = 4_000_000;

const KNOWN = new Set(FORMATION_OUTLINES.map((f) => f.key));

export const outlineUrl = (key: string) => `/outlines/${key}.geojson`;

/**
 * A file's polygons, or null when it is not a collection of Polygons and MultiPolygons only. One
 * feature of another kind fails the whole file: a formation is drawn whole or not at all.
 */
export function polygonsOf(raw: unknown): Polygon[] | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const c = raw as { type?: unknown; features?: unknown };
  if (c.type !== 'FeatureCollection' || !Array.isArray(c.features)) return null;
  const out: Polygon[] = [];
  for (const f of c.features as unknown[]) {
    const g = (f as { geometry?: { type?: unknown; coordinates?: unknown } } | null)?.geometry;
    // Each feature must bring at least one polygon: one that brings none fails the whole file.
    if (!g || !Array.isArray(g.coordinates) || g.coordinates.length === 0) return null;
    if (g.type === 'Polygon') out.push(g.coordinates as Polygon);
    else if (g.type === 'MultiPolygon') out.push(...(g.coordinates as Polygon[]));
    else return null;
  }
  return out;
}

/** The layer's answer for one file's contents; zones are not available from a file. */
export function answerFromFile(raw: unknown): FormationAnswer | null {
  const outline = polygonsOf(raw);
  return outline ? { outline, zones: null, zonesDate: null } : null;
}

export function fileFormationsSource(
  get: typeof fetch = (input, init) => fetch(input, init),
): FormationsSource {
  return {
    madeUp: false,
    async formation(key, signal) {
      // Only a known key becomes an address: nothing else is ever asked for.
      if (!KNOWN.has(key)) throw new Error('no such formation');
      const res = await get(outlineUrl(key), {
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`the outline file was refused (${String(res.status)})`);
      const text = await res.text();
      if (text.length > MAX_FILE_BYTES) throw new Error('the outline file is over budget');
      const answer = answerFromFile(JSON.parse(text) as unknown);
      if (!answer) throw new Error('the outline file is not outlines');
      return answer;
    },
  };
}
