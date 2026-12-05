// A view's grid squares made into the lines drawn (F14; F-456-12). Each shape's outline, its holes
// too, is cut into its edges, and each edge is kept once (F-456-12-D1-01): two cells side by side,
// in one square or in two, share an edge, and drawing it twice would fill the dashes' gaps and
// brighten the line on the Satellite map. Only what holds is read: a Polygon or a MultiPolygon,
// rings of finite [lon, lat] points; anything else in an answer is passed over. Bounded: at most
// MAX_GRID_EDGES edges a view, the rest left out and said.

import type { GridSquareAnswer } from './answer';

/** One edge: [[lon, lat], [lon, lat]]. */
export type GridEdge = [[number, number], [number, number]];

/** The most edges one view draws (far more than the made-up grid or the province gives). */
export const MAX_GRID_EDGES = 200_000;

export interface GridLines {
  edges: GridEdge[];
  /** True when the view held more edges than are drawn. */
  truncated: boolean;
}

const point = (p: unknown): [number, number] | null =>
  Array.isArray(p) &&
  p.length >= 2 &&
  typeof p[0] === 'number' &&
  typeof p[1] === 'number' &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1])
    ? [p[0], p[1]]
    : null;

/** A point's key, to a millionth of a degree (about 10 cm): the same corner in two squares. */
const keyOf = (p: [number, number]) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;

/** The rings of a geometry, when it is a Polygon or a MultiPolygon; none otherwise. */
function rings(geometry: unknown): unknown[] {
  if (typeof geometry !== 'object' || geometry === null) return [];
  const { type, coordinates } = geometry as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(coordinates)) return [];
  const list: unknown[] = coordinates;
  if (type === 'Polygon') return list;
  if (type === 'MultiPolygon')
    return list.flatMap((polygon): unknown[] =>
      Array.isArray(polygon) ? (polygon as unknown[]) : [],
    );
  return [];
}

/** The edges of every shape of the view's answers, each kept once. */
export function gridLines(answers: readonly GridSquareAnswer[]): GridLines {
  const seen = new Set<string>();
  const edges: GridEdge[] = [];
  let truncated = false;
  for (const answer of answers) {
    const features = Array.isArray(answer.features) ? (answer.features as unknown[]) : [];
    for (const feature of features) {
      if (typeof feature !== 'object' || feature === null) continue;
      for (const ring of rings((feature as { geometry?: unknown }).geometry)) {
        if (!Array.isArray(ring)) continue;
        const points = ring.map(point).filter((p): p is [number, number] => p !== null);
        // A ring of fewer than three distinct corners outlines nothing.
        if (new Set(points.map(keyOf)).size < 3) continue;
        // A ring not closed by its publisher is closed here: its last edge is drawn too.
        const first = points[0];
        const last = points.at(-1);
        if (first && last && keyOf(first) !== keyOf(last)) points.push(first);
        for (let k = 1; k < points.length; k += 1) {
          const a = points[k - 1];
          const b = points[k];
          if (!a || !b) continue;
          const ka = keyOf(a);
          const kb = keyOf(b);
          if (ka === kb) continue;
          const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
          if (seen.has(key)) continue;
          if (edges.length >= MAX_GRID_EDGES) {
            truncated = true;
            continue;
          }
          seen.add(key);
          edges.push([a, b]);
        }
      }
    }
  }
  return { edges, truncated };
}
