import { ST37_STATUS_CLASSES, type St37StatusClass } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import { parseHex } from '../styles/colour';
import { WELL_MARK_RINGS, WELL_STATUS_COLOURS } from '../styles/tokens';
import { MARK_PIXEL_RATIO, MARK_SIZE, MARKS } from './marks';

const side = MARK_SIZE * MARK_PIXEL_RATIO;

/** The pixel at a point of the 18-unit mark. */
function pixel(status: St37StatusClass, x: number, y: number) {
  const image = MARKS.get(status);
  if (!image) throw new Error(status);
  const i = (Math.floor(y * MARK_PIXEL_RATIO) * side + Math.floor(x * MARK_PIXEL_RATIO)) * 4;
  return {
    r: image.data[i],
    g: image.data[i + 1],
    b: image.data[i + 2],
    a: image.data[i + 3],
  };
}

const opaque = (hex: string) => ({ ...parseHex(hex), a: 255 });

describe('the well marks (the approved board of the seven statuses)', () => {
  it('one mark per status, 18 px drawn at twice the size', () => {
    expect([...MARKS.keys()]).toEqual([...ST37_STATUS_CLASSES]);
    for (const image of MARKS.values()) {
      expect(image.width).toBe(side);
      expect(image.data).toHaveLength(side * side * 4);
    }
  });

  it('every mark has the thin black edge, the white ring, and nothing outside', () => {
    for (const s of ST37_STATUS_CLASSES) {
      expect(pixel(s, 9, 2.75)).toEqual(opaque(WELL_MARK_RINGS.edge));
      expect(pixel(s, 9, 3.75)).toEqual(opaque(WELL_MARK_RINGS.inner));
      expect(pixel(s, 0.5, 0.5).a).toBe(0);
    }
  });

  it('five are a filled dot of their colour', () => {
    for (const s of ['producing', 'awaiting', 'drilling', 'inactive', 'suspended'] as const)
      expect(pixel(s, 9, 9)).toEqual(opaque(WELL_STATUS_COLOURS[s]));
  });

  it('licensed, not drilled, is an open ring: white in the middle, its colour on the ring', () => {
    expect(pixel('licensed', 9, 9)).toEqual(opaque(WELL_MARK_RINGS.inner));
    expect(pixel('licensed', 9, 5.75)).toEqual(opaque(WELL_STATUS_COLOURS.licensed));
  });

  it('abandoned is struck through in white, its colour beside the stroke', () => {
    expect(pixel('abandoned', 9, 9)).toEqual(opaque(WELL_MARK_RINGS.inner));
    expect(pixel('abandoned', 7.25, 7.25)).toEqual(opaque(WELL_STATUS_COLOURS.abandoned));
  });
});
