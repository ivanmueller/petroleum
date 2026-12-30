// The rock under the land around a parcel, as its map draws it (F-554; the board "Map for each tab"):
// one zone's depth or thickness in the Survey's model, in bands of round steps with a line and its
// figure where one band ends. Depth is counted as the zones' table counts it (ground.ts, `columnOf`).
// Where the model has no figure at one of a square's corners the square is left blank.

import type { GroundLayers } from '../api/ground';
import type { Point } from '../home/nearby';
import { ROCK_BANDS } from '../styles/tokens';

export type RockMeasureKey = 'depth' | 'thickness';

export interface RockView {
  /** The bands from the least up; `from` is the first one's start, each `step` metres wide. */
  bands: { colour: string; from: number; to: number; shape: Point[][][] }[];
  lines: { metres: number; path: Point[] }[];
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

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];

/** The roundest step that covers the figures in no more bands than there are colours. */
export function bandsOf(low: number, high: number): { from: number; step: number; count: number } {
  for (const step of STEPS) {
    const from = Math.floor(low / step) * step;
    const count = Math.max(1, Math.ceil((high - from) / step));
    if (count <= ROCK_BANDS.length) return { from, step, count };
  }
  return { from: 0, step: Math.ceil(high / ROCK_BANDS.length), count: ROCK_BANDS.length };
}

/** `count` of the ramp's colours, spread over all of it. */
export const bandColours = (count: number): string[] =>
  Array.from(
    { length: count },
    (_, i) =>
      ROCK_BANDS[
        count === 1
          ? Math.floor(ROCK_BANDS.length / 2)
          : Math.round((i * (ROCK_BANDS.length - 1)) / (count - 1))
      ] ?? '',
  );

type Corner = readonly [at: Point, value: number];
const between = ([a, u]: Corner, [b, v]: Corner, level: number): Point => {
  const t = (level - u) / (v - u);
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
};

/** A place as good as itself: a cut and the corner it falls on can differ in the last digit. */
const key = ([x, y]: Point) => `${x.toFixed(6)},${y.toFixed(6)}`;

/**
 * The part of a piece on one side of a level. A corner just on the level is met twice, by itself and by
 * the cut: once is enough, or a piece with no area would stay and its line be drawn twice.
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

/** Pieces of a line, end to end, as whole lines. */
function joined(pieces: readonly [Point, Point][]): Point[][] {
  const at = new Map<string, number[]>();
  pieces.forEach((piece, i) => {
    for (const end of piece) at.set(key(end), [...(at.get(key(end)) ?? []), i]);
  });
  const used = new Set<number>();
  const follow = (line: Point[]) => {
    for (;;) {
      const end = line.at(-1);
      const next = end && at.get(key(end))?.find((i) => !used.has(i));
      const piece = next === undefined ? undefined : pieces[next];
      if (!end || next === undefined || !piece) return line;
      used.add(next);
      line.push(key(piece[0]) === key(end) ? piece[1] : piece[0]);
    }
  };
  return pieces.flatMap((piece, i) => {
    if (used.has(i)) return [];
    used.add(i);
    return [follow(follow([...piece]).reverse())];
  });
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
  const { from, step, count } = bandsOf(Math.min(...known), Math.max(...known));
  const colours = bandColours(count);
  const bands: RockView['bands'] = colours.map((colour, i) => ({
    colour,
    from: from + i * step,
    to: from + (i + 1) * step,
    shape: [],
  }));
  const edges: [Point, Point][][] = colours.map(() => []);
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
          const piece = i === count - 1 ? above : cut(above, band.to, false);
          if (piece.length < 3) return;
          const ring = piece.map(([at]) => at);
          band.shape.push([[...ring, ring[0] ?? middle[0]]]);
          if (i === 0) return;
          const on = piece.filter(([, v]) => v === band.from).map(([at]) => at);
          const [s, t] = on;
          if (on.length === 2 && s && t) edges[i]?.push([s, t]);
        });
    }
  return {
    bands: bands.filter((b) => b.shape.length > 0),
    lines: edges.flatMap((pieces, i) =>
      joined(pieces).map((path) => ({ metres: from + i * step, path })),
    ),
  };
}
