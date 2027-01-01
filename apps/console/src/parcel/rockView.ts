// The rock under the land around a parcel, as its map draws it (F-554; the board "Map for each tab"):
// one zone's depth or thickness in the Survey's model, in equal bands from its least to its most
// (F-558-7), the same that its legend shows. Depth is counted as the zones' table counts it (ground.ts, `columnOf`).
// Where the model has no figure at one of a square's corners the square is left blank.

import type { GroundLayers } from '../api/ground';
import type { Point } from '../home/nearby';
import { ROCK_BANDS } from '../styles/tokens';

export type RockMeasureKey = 'depth' | 'thickness';

export interface RockView {
  /** From the least up, in metres. */
  bands: { colour: string; from: number; to: number; shape: Point[][][] }[];
}

/** At each of the model's points, metres; null where the zone is not there. */
export function valuesOf(
  { zones, columns, rows }: GroundLayers,
  zone: number,
  measure: RockMeasureKey,
): (number | null)[] {
  const here = zones.find((z) => z.zone === zone);
  return Array.from({ length: columns * rows }, (_, i) => {
    const [top, base] = [here?.tops[i] ?? null, here?.bases[i] ?? null];
    if (top === null || base === null || !(top > base)) return null;
    if (measure === 'thickness') return top - base;
    let ground = top;
    for (const z of zones) ground = Math.max(ground, z.tops[i] ?? ground);
    return ground - top;
  });
}

/** Equal bands from the least to the most, one for each colour; one band where they are the same. */
export function bandsOf(low: number, high: number): { colour: string; from: number; to: number }[] {
  if (!(high > low)) return [{ colour: ROCK_BANDS[2], from: low, to: high }];
  const step = (high - low) / ROCK_BANDS.length;
  return ROCK_BANDS.map((colour, i) => ({
    colour,
    from: low + i * step,
    to: i === ROCK_BANDS.length - 1 ? high : low + (i + 1) * step,
  }));
}

type Corner = readonly [at: Point, value: number];
const between = ([a, u]: Corner, [b, v]: Corner, level: number): Point => {
  const t = (level - u) / (v - u);
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
};

/** A place as good as itself: a cut and the corner it falls on can differ in the last digit. */
const key = ([x, y]: Point) => `${x.toFixed(6)},${y.toFixed(6)}`;

/**
 * The part of a piece on one side of a level. A corner just on the level is met twice, by itself and by
 * the cut: once is enough, or a piece with no area would stay.
 */
function cut(piece: readonly Corner[], level: number, above: boolean): Corner[] {
  const kept = (v: number) => (above ? v >= level : v <= level);
  const all = piece.flatMap((corner, i) => {
    const next = piece[(i + 1) % piece.length] ?? corner;
    const crosses = kept(corner[1]) !== kept(next[1]);
    return [
      ...(kept(corner[1]) ? [corner] : []),
      ...(crosses ? [[between(corner, next, level), level] as const] : []),
    ];
  });
  return all.filter(([at], i) => all.findIndex(([o]) => key(o) === key(at)) === i);
}

/** Null when the model has nothing of the zone here. */
export function rockView(
  layers: GroundLayers,
  zone: number,
  measure: RockMeasureKey,
): RockView | null {
  const { lonStep, latStep, x0, y0, columns, rows } = layers;
  const values = valuesOf(layers, zone, measure);
  const known = values.filter((v) => v !== null);
  if (known.length === 0) return null;
  const bands: RockView['bands'] = bandsOf(Math.min(...known), Math.max(...known)).map((b) => ({
    ...b,
    shape: [],
  }));
  const corner = (c: number, r: number): Corner | null => {
    const value = values[r * columns + c] ?? null;
    return value === null ? null : [[(x0 + c) * lonStep, (y0 + r) * latStep], value];
  };
  for (let r = 0; r + 1 < rows; r += 1)
    for (let c = 0; c + 1 < columns; c += 1) {
      const four = [corner(c, r), corner(c + 1, r), corner(c + 1, r + 1), corner(c, r + 1)];
      const [a, b, d, e] = four;
      if (!a || !b || !d || !e) continue;
      const middle: Corner = [
        [(a[0][0] + b[0][0]) / 2, (a[0][1] + e[0][1]) / 2],
        (a[1] + b[1] + d[1] + e[1]) / 4,
      ];
      // Four triangles about the middle: a line crosses each once, so no corner is doubtful.
      for (const [p, q] of [
        [a, b],
        [b, d],
        [d, e],
        [e, a],
      ] as const)
        bands.forEach((band, i) => {
          const above = i === 0 ? [p, q, middle] : cut([p, q, middle], band.from, true);
          const piece = i === bands.length - 1 ? above : cut(above, band.to, false);
          if (piece.length < 3) return;
          const ring = piece.map(([at]) => at);
          band.shape.push([[...ring, ring[0] ?? middle[0]]]);
        });
    }
  return { bands };
}
