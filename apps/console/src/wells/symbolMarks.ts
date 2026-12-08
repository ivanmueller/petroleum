// The fifteen well symbols of the Symbol look (F-510-3b; approved board
// docs/design/console/map-well-symbols-1796764443-c902.dc.html), from one definition: each symbol a
// list of parts in an 18-unit square, drawn as pixels for the map and as SVG for the legend, so the
// legend can never disagree with the map. The shape carries the meaning; the ink is one colour.

import { parseHex, type Srgb } from '../styles/colour';
import { WELL_SYMBOL_INK } from '../styles/tokens';
import { MARK_PIXEL_RATIO, MARK_SIZE, type MarkImage } from './marks';
import { WELL_SYMBOLS, type WellSymbol } from './symbol';

/** A part of a symbol: a filled disc, a ring, or a stroke with round ends. */
export type SymbolPart =
  | { kind: 'disc'; r: number }
  | { kind: 'ring'; r: number; width: number }
  | {
      kind: 'stroke';
      from: readonly [number, number];
      to: readonly [number, number];
      width: number;
    };

const stroke = (from: [number, number], to: [number, number], width: number): SymbolPart => ({
  kind: 'stroke',
  from,
  to,
  width,
});

// The board's pieces, at its coordinates and widths.
const DOT: SymbolPart[] = [{ kind: 'disc', r: 3 }];
const RING: SymbolPart[] = [{ kind: 'ring', r: 3.2, width: 1.4 }];
const CORE: SymbolPart[] = [{ kind: 'disc', r: 1.5 }];
const RAYS: SymbolPart[] = [
  stroke([9, 1.8], [9, 4.6], 1.3),
  stroke([9, 13.4], [9, 16.2], 1.3),
  stroke([1.8, 9], [4.6, 9], 1.3),
  stroke([13.4, 9], [16.2, 9], 1.3),
  stroke([3.9, 3.9], [5.9, 5.9], 1.3),
  stroke([12.1, 12.1], [14.1, 14.1], 1.3),
  stroke([14.1, 3.9], [12.1, 5.9], 1.3),
  stroke([5.9, 12.1], [3.9, 14.1], 1.3),
];
const SLASH: SymbolPart[] = [stroke([3, 3], [15, 15], 1.4)];
const BACKSLASH: SymbolPart[] = [stroke([15, 3], [3, 15], 1.4)];
const CROSS: SymbolPart[] = [stroke([9, 2], [9, 16], 1.4), stroke([2, 9], [16, 9], 1.4)];
const X_CROSS: SymbolPart[] = [stroke([4, 4], [14, 14], 1.3), stroke([14, 4], [4, 14], 1.3)];
const TICKS: SymbolPart[] = [
  stroke([9, 1.8], [9, 5.8], 1.4),
  stroke([9, 12.2], [9, 16.2], 1.4),
  stroke([1.8, 9], [5.8, 9], 1.4),
  stroke([12.2, 9], [16.2, 9], 1.4),
];
const ARROW: SymbolPart[] = [
  stroke([3, 3], [15.2, 15.2], 1.4),
  stroke([11.2, 15.4], [15.4, 15.4], 1.4),
  stroke([15.4, 15.4], [15.4, 11.2], 1.4),
];
const DASH: SymbolPart[] = [stroke([7.2, 9], [10.8, 9], 1.4)];

const SUN = [...RING, ...RAYS];
const DOWN = [...RING, ...ARROW];
const SOURCE = [...RING, ...CORE];

/** Each symbol's parts, as the board draws it. */
export const SYMBOL_PARTS: Record<WellSymbol, readonly SymbolPart[]> = {
  oil: DOT,
  'oil-suspended': [...DOT, ...SLASH],
  'oil-abandoned': [...DOT, ...CROSS],
  gas: SUN,
  'gas-suspended': [...SUN, ...SLASH],
  'gas-abandoned': [...SUN, ...X_CROSS],
  injection: DOWN,
  'injection-suspended': [...DOWN, ...BACKSLASH],
  'injection-abandoned': [...DOWN, ...CROSS],
  source: SOURCE,
  'source-suspended': [...SOURCE, ...SLASH],
  'source-abandoned': [...SOURCE, ...X_CROSS],
  dry: [...RING, ...TICKS],
  location: RING,
  unclassified: [...RING, ...DASH],
};

/** The ink a symbol is drawn in: for a base map, or grey for a bottom hole on one (F-512). */
export type SymbolBackdrop = keyof typeof WELL_SYMBOL_INK;

/** The image id of a symbol in an ink. */
export const symbolImageId = (symbol: WellSymbol, backdrop: SymbolBackdrop): string =>
  `well-symbol-${symbol}-${backdrop}`;

/**
 * The image's square: the symbol's 18 units and a unit of margin round it, so the halo of the rays'
 * and ticks' ends is not cut off (the board's SVG lets it overflow). One unit is one pixel at Auto.
 */
export const SYMBOL_BOX = MARK_SIZE + 2;

/** How far the halo reaches outside the ink, in the square's units (the board's 1 px shadow). */
export const HALO_WIDTH = 1;
/** The halo's strength (the board's drop shadow at .9). */
export const HALO_ALPHA = 0.9;

/**
 * The widest a symbol's ink reaches, in the square's units: the rays' and ticks' ends (1.8 to 16.2,
 * with their round caps). A size in pixels scales the symbol so this width is that size.
 */
export const SYMBOL_EXTENT = 16.2 - 1.8 + 1.4;

function toSegment(
  px: number,
  py: number,
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

/** How far a point is outside a part's ink (zero or less: on the ink). */
export function outside(part: SymbolPart, x: number, y: number): number {
  switch (part.kind) {
    case 'disc':
      return Math.hypot(x - 9, y - 9) - part.r;
    case 'ring':
      return Math.abs(Math.hypot(x - 9, y - 9) - part.r) - part.width / 2;
    case 'stroke':
      return toSegment(x, y, part.from, part.to) - part.width / 2;
  }
}

/**
 * One symbol as RGBA pixels at twice its size, in its square with the margin: each pixel the average of 4 × 4 samples, the ink
 * where a part covers the sample, the halo up to HALO_WIDTH outside it. Drawn without a canvas, so
 * the tests see the same pixels the map does.
 */
export function drawSymbol(symbol: WellSymbol, backdrop: SymbolBackdrop): MarkImage {
  const parts = SYMBOL_PARTS[symbol];
  const ink: Srgb = parseHex(WELL_SYMBOL_INK[backdrop].ink);
  const halo: Srgb = parseHex(WELL_SYMBOL_INK[backdrop].halo);
  const side = SYMBOL_BOX * MARK_PIXEL_RATIO;
  const margin = (SYMBOL_BOX - MARK_SIZE) / 2;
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
          const x = (px + (sx + 0.5) / n) / MARK_PIXEL_RATIO - margin;
          const y = (py + (sy + 0.5) / n) / MARK_PIXEL_RATIO - margin;
          let d = Infinity;
          for (const p of parts) d = Math.min(d, outside(p, x, y));
          const [c, k] = d <= 0 ? [ink, 1] : d <= HALO_WIDTH ? [halo, HALO_ALPHA] : [null, 0];
          if (!c) continue;
          r += c.r * k;
          g += c.g * k;
          b += c.b * k;
          a += k;
        }
      const i = (py * side + px) * 4;
      if (a > 0) {
        // The covered samples' colour, weighted by their strength; alpha the share covered.
        data[i] = r / a;
        data[i + 1] = g / a;
        data[i + 2] = b / a;
        data[i + 3] = (255 * a) / (n * n);
      }
    }
  return { width: side, height: side, data };
}

/** The symbols' ids in the legend's order, for the map's match and the legend's rows. */
export const SYMBOL_IDS: readonly WellSymbol[] = WELL_SYMBOLS.map((s) => s.id);
