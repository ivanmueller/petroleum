import { describe, expect, it } from 'vitest';

import { freePadding } from './padding';

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

describe('the part of the map the well’s panel leaves free (F-456-8-R1-01)', () => {
  it('a panel at the right: the well goes to the middle of what is left of it', () => {
    expect(freePadding(rect(0, 0, 1000, 600), rect(668, 12, 320, 400))).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 332,
    });
  });

  it('a panel across the bottom (a phone): the well goes above it', () => {
    expect(freePadding(rect(0, 0, 375, 360), rect(8, 120, 359, 160))).toEqual({
      top: 0,
      bottom: 240,
      left: 0,
      right: 0,
    });
  });

  it('never covers the whole map; no panel, no padding', () => {
    expect(freePadding(rect(0, 0, 375, 200), rect(8, 0, 359, 200)).bottom).toBe(160);
    expect(freePadding(rect(0, 0, 375, 200), null)).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
  });
});
