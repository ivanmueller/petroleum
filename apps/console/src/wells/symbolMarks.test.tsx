import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { parseHex } from '../styles/colour';
import { WELL_SYMBOL_INK } from '../styles/tokens';
import { SymbolMark } from './legendParts';
import { MARK_PIXEL_RATIO, MARK_SIZE } from './marks';
import { WELL_SYMBOLS, type WellSymbol } from './symbol';
import {
  HALO_ALPHA,
  SYMBOL_BOX,
  SYMBOL_IDS,
  SYMBOL_PARTS,
  drawSymbol,
  outside,
  symbolImageId,
  type SymbolBackdrop,
} from './symbolMarks';

const side = SYMBOL_BOX * MARK_PIXEL_RATIO;
const margin = (SYMBOL_BOX - MARK_SIZE) / 2;

/** The pixel at a point of the 18-unit square. */
function pixel(symbol: WellSymbol, backdrop: SymbolBackdrop, x: number, y: number) {
  const image = drawSymbol(symbol, backdrop);
  const at = (v: number) => Math.floor((v + margin) * MARK_PIXEL_RATIO);
  const i = (at(y) * side + at(x)) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
}

const opaque = (hex: string) => {
  const c = parseHex(hex);
  return [c.r, c.g, c.b, 255];
};

describe('the fifteen symbols (F-510-3b; the approved board)', () => {
  it('one definition per symbol, in the legend’s order; each drawn 18 px with a unit of margin, at twice the size', () => {
    expect(SYMBOL_IDS).toEqual(WELL_SYMBOLS.map((s) => s.id));
    for (const id of SYMBOL_IDS) {
      expect(SYMBOL_PARTS[id].length).toBeGreaterThan(0);
      const image = drawSymbol(id, 'light');
      expect(image.width).toBe(side);
      expect(image.data).toHaveLength(side * side * 4);
    }
    expect(symbolImageId('gas-suspended', 'satellite')).toBe('well-symbol-gas-suspended-satellite');
  });

  it('no two symbols share a shape', () => {
    const seen = new Set(SYMBOL_IDS.map((id) => JSON.stringify(SYMBOL_PARTS[id])));
    expect(seen.size).toBe(SYMBOL_IDS.length);
    const pixels = new Set(SYMBOL_IDS.map((id) => drawSymbol(id, 'light').data.join(',')));
    expect(pixels.size).toBe(SYMBOL_IDS.length);
  });

  it('one ink: black on Light, white on Satellite, each with a halo of the other tone', () => {
    // Oil: a filled dot at the centre.
    expect(pixel('oil', 'light', 9, 9)).toEqual(opaque(WELL_SYMBOL_INK.light.ink));
    expect(pixel('oil', 'satellite', 9, 9)).toEqual(opaque(WELL_SYMBOL_INK.satellite.ink));
    // Just outside the dot (radius 3), the halo at its strength.
    const halo = pixel('oil', 'light', 9 + 3.5, 9);
    expect(halo.slice(0, 3)).toEqual(opaque(WELL_SYMBOL_INK.light.halo).slice(0, 3));
    expect(halo[3]).toBe(Math.round(255 * HALO_ALPHA));
    expect(pixel('oil', 'satellite', 9 + 3.5, 9).slice(0, 3)).toEqual(
      opaque(WELL_SYMBOL_INK.satellite.halo).slice(0, 3),
    );
    // Well outside, nothing.
    expect(pixel('oil', 'light', 1, 1)[3]).toBe(0);
  });

  it('the grey inks of a bottom hole’s symbol: grey on each base map, told apart from the black and white (F-512)', () => {
    expect(pixel('oil', 'greyLight', 9, 9)).toEqual(opaque(WELL_SYMBOL_INK.greyLight.ink));
    expect(pixel('oil', 'greySatellite', 9, 9)).toEqual(opaque(WELL_SYMBOL_INK.greySatellite.ink));
    expect(WELL_SYMBOL_INK.greyLight.ink).not.toBe(WELL_SYMBOL_INK.light.ink);
    expect(WELL_SYMBOL_INK.greySatellite.ink).not.toBe(WELL_SYMBOL_INK.satellite.ink);
    expect(symbolImageId('oil', 'greyLight')).toBe('well-symbol-oil-greyLight');
  });

  it('a Location is an open ring: its centre is empty; a source’s ring has a centre', () => {
    expect(pixel('location', 'light', 9, 9)[3]).toBe(0);
    expect(pixel('location', 'light', 9 + 3.2, 9)).toEqual(opaque(WELL_SYMBOL_INK.light.ink));
    expect(pixel('source', 'light', 9, 9)).toEqual(opaque(WELL_SYMBOL_INK.light.ink));
  });

  it('suspended adds one stroke, abandoned a cross, Not classified a short dash', () => {
    // The stroke of Suspended Oil runs from the top left to the bottom right.
    expect(pixel('oil-suspended', 'light', 4, 4)).toEqual(opaque(WELL_SYMBOL_INK.light.ink));
    expect(pixel('oil', 'light', 4, 4)[3]).toBe(0);
    // The cross of Abandoned Oil stands upright.
    expect(pixel('oil-abandoned', 'light', 9, 3)).toEqual(opaque(WELL_SYMBOL_INK.light.ink));
    // Not classified: the dash across the ring’s middle.
    expect(pixel('unclassified', 'light', 9, 9)).toEqual(opaque(WELL_SYMBOL_INK.light.ink));
    expect(pixel('location', 'light', 9, 9)[3]).toBe(0);
  });

  it('nothing of a symbol, halo included, reaches the image’s edge (none is cut off)', () => {
    for (const id of SYMBOL_IDS) {
      const { data } = drawSymbol(id, 'light');
      for (let k = 0; k < side; k += 1)
        for (const [x, y] of [
          [k, 0],
          [k, side - 1],
          [0, k],
          [side - 1, k],
        ] as const)
          expect(data[(y * side + x) * 4 + 3]).toBe(0);
    }
  });

  it('the legend draws the same parts as the map, in the Light ink', () => {
    for (const id of SYMBOL_IDS) {
      const { container, unmount } = render(<SymbolMark symbol={id} />);
      const drawn = container.querySelectorAll('circle, path');
      expect(drawn).toHaveLength(SYMBOL_PARTS[id].length);
      for (const el of drawn) {
        const ink =
          el.getAttribute('fill') === 'none' ? 'stroke' : el.tagName === 'path' ? 'stroke' : 'fill';
        expect(el.getAttribute(ink)).toBe(WELL_SYMBOL_INK.light.ink);
      }
      unmount();
    }
  });

  it('a part’s ink: a disc inside its radius, a ring within its width, a stroke round-ended', () => {
    expect(outside({ kind: 'disc', r: 3 }, 9, 9)).toBeLessThan(0);
    expect(outside({ kind: 'ring', r: 3.2, width: 1.4 }, 9, 9)).toBeGreaterThan(0);
    expect(outside({ kind: 'ring', r: 3.2, width: 1.4 }, 12.2, 9)).toBeLessThan(0);
    const s = { kind: 'stroke', from: [2, 9], to: [16, 9], width: 1.4 } as const;
    expect(outside(s, 1.5, 9)).toBeLessThan(0);
    expect(outside(s, 1, 9)).toBeGreaterThan(0);
  });
});
