// What a parcel's restrictions mean, as its sale's notice words them (F-555):
// `GET /petroleum/land-sales/conditions`, docs/contracts/map-workspace.md section 3. Checked field by
// field: an answer out of the contract's shape is refused whole.

import type { Ring } from './landSales';

export interface Condition {
  code: string;
  /** Its words and its line on the surface, as published; null when the notice gives none. */
  says: string | null;
  access: string | null;
  /** It covers the parcel's land whole; else the land keys it covers, whole or a portion of. */
  all: boolean;
  land: readonly string[];
  part: readonly string[];
}
export interface ParcelConditions {
  /** Null when what the restrictions mean has not been loaded yet. */
  conditions: readonly Condition[] | null;
  /** The land with no surface access, as far as the notice outlines it; null when none is known. */
  closed: { shape: Ring[][]; whole: boolean } | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string | null =>
  v === null || (typeof v === 'string' && v !== '');
const isKeys = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((k) => typeof k === 'string' && k !== '');
const isShape = (v: unknown): v is Ring[][] =>
  Array.isArray(v) &&
  v.every(
    (polygon) =>
      Array.isArray(polygon) &&
      polygon.every(
        (ring) =>
          Array.isArray(ring) &&
          ring.every(
            (p) =>
              Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]),
          ),
      ),
  );

export function parseConditions(body: unknown): ParcelConditions | null {
  if (!isRecord(body)) return null;
  const { closed } = body;
  if (
    closed !== null &&
    !(isRecord(closed) && isShape(closed.shape) && typeof closed.whole === 'boolean')
  )
    return null;
  const land = closed as ParcelConditions['closed'];
  if (body.conditions === null) return { conditions: null, closed: land };
  if (!Array.isArray(body.conditions)) return null;
  const conditions: Condition[] = [];
  for (const c of body.conditions as unknown[]) {
    if (!isRecord(c) || typeof c.code !== 'string' || typeof c.all !== 'boolean') return null;
    if (!isText(c.says) || !isText(c.access) || !isKeys(c.land) || !isKeys(c.part)) return null;
    const { code, says, access, all, land: whole, part } = c;
    conditions.push({ code, says, access, all, land: whole, part });
  }
  return { conditions, closed: land };
}
