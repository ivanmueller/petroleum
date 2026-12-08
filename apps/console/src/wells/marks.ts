// The seven well marks (the owner, 2026-12-05, "Build it from version 1796435451-7dc5"), drawn as
// pixels for the map: an 18 px mark, a thin black edge (radius 6.5), a white ring (5.5), and inside
// it the status: a filled dot (4.25) for five; an open ring (3.4, 1.7 wide) for licensed, not
// drilled; the filled dot struck through in white (6.2,11.8 to 11.8,6.2, 1.6 wide, round ends) for
// abandoned. Drawn without a canvas, so the tests see the same pixels the map does.

import { ST37_STATUS_CLASSES, type St37StatusClass } from '@grain/domain';

import { parseHex, type Srgb } from '../styles/colour';
import { WELL_MARK_RINGS, WELL_STATUS_COLOURS, type SwatchKey } from '../styles/tokens';

export const MARK_SIZE = 18;
/** Drawn at twice the size, for sharp marks on high-density screens. */
export const MARK_PIXEL_RATIO = 2;

export type MarkShape = 'filled' | 'ring' | 'slash';

export const MARK_SHAPES: Record<St37StatusClass, MarkShape> = {
  producing: 'filled',
  awaiting: 'filled',
  drilling: 'filled',
  inactive: 'filled',
  suspended: 'filled',
  abandoned: 'slash',
  licensed: 'ring',
};

export const markImageId = (status: St37StatusClass, swatch: SwatchKey | null = null) =>
  swatch === null ? `well-${status}` : `well-${status}-${swatch}`;

/** The distance from a point to the segment a-b. */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** The colour at one point of the mark, in its 18-unit square, or null outside it. */
function at(
  x: number,
  y: number,
  shape: MarkShape,
  colour: Srgb,
  inner: Srgb,
  edge: Srgb,
): Srgb | null {
  const r = Math.hypot(x - 9, y - 9);
  if (r > 6.5) return null;
  let c = r > 5.5 ? edge : inner;
  if (shape === 'ring') {
    if (Math.abs(r - 3.4) <= 0.85) c = colour;
  } else if (r <= 4.25) c = colour;
  if (shape === 'slash' && toSegment(x, y, 6.2, 11.8, 11.8, 6.2) <= 0.8) c = inner;
  return c;
}

export interface MarkImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * One status's mark as RGBA pixels, each pixel the average of 4 × 4 samples (smooth edges): in its
 * status's colour, or in a layer's one colour, its shape kept (F-502-2b).
 */
export function drawMark(
  status: St37StatusClass,
  hex: string = WELL_STATUS_COLOURS[status],
): MarkImage {
  const colour = parseHex(hex);
  const inner = parseHex(WELL_MARK_RINGS.inner);
  const edge = parseHex(WELL_MARK_RINGS.edge);
  const shape = MARK_SHAPES[status];
  const side = MARK_SIZE * MARK_PIXEL_RATIO;
  const data = new Uint8ClampedArray(side * side * 4);
  const n = 4;
  for (let py = 0; py < side; py += 1)
    for (let px = 0; px < side; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < n; sy += 1)
        for (let sx = 0; sx < n; sx += 1) {
          const x = (px + (sx + 0.5) / n) / MARK_PIXEL_RATIO;
          const y = (py + (sy + 0.5) / n) / MARK_PIXEL_RATIO;
          const c = at(x, y, shape, colour, inner, edge);
          if (!c) continue;
          r += c.r;
          g += c.g;
          b += c.b;
          a += 1;
        }
      const i = (py * side + px) * 4;
      if (a > 0) {
        // The covered samples' colour averaged, unpremultiplied; alpha the share covered.
        data[i] = r / a;
        data[i + 1] = g / a;
        data[i + 2] = b / a;
        data[i + 3] = (255 * a) / (n * n);
      }
    }
  return { width: side, height: side, data };
}

/** The seven marks, drawn once. */
export const MARKS: ReadonlyMap<St37StatusClass, MarkImage> = new Map(
  ST37_STATUS_CLASSES.map((s) => [s, drawMark(s)]),
);

/** The id of the square that marks a lit leg's surface hole (F-475-3). */
export const SQUARE_IMAGE_ID = 'well-surface-square';

/** An 11-unit black square with a white edge, as the old map's lit surface hole. */
export function drawSquare(): MarkImage {
  const size = 11 * MARK_PIXEL_RATIO;
  const edge = 1.5 * MARK_PIXEL_RATIO;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const rim = x < edge || y < edge || x >= size - edge || y >= size - edge;
      const v = rim ? 255 : 17;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  return { width: size, height: size, data };
}

export const SQUARE: MarkImage = drawSquare();
