import { describe, expect, it } from 'vitest';

import { clearOfPanels, freePadding } from './padding';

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

describe('the part of the map every open panel leaves free (F-456-13-D1-01)', () => {
  it('no panel: no padding', () => {
    expect(clearOfPanels(rect(0, 0, 844, 600), [])).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
  });

  it('the Layers panel and the layer’s editor at the left pad the left past the editor', () => {
    // A 900 pixel window: the map is 844 wide after the side menu; the editor spans 308 to 596.
    expect(
      clearOfPanels(rect(56, 0, 844, 600), [rect(68, 12, 284, 500), rect(364, 12, 288, 500)]),
    ).toEqual({ top: 0, bottom: 0, left: 596, right: 0 });
  });

  it('the well’s panel at the right too: both sides, however narrow the stretch left (F-456-13-R1-01)', () => {
    expect(
      clearOfPanels(rect(0, 0, 844, 600), [rect(12, 12, 284, 500), rect(512, 12, 320, 500)]),
    ).toEqual({ top: 0, bottom: 0, left: 296, right: 332 });
    expect(
      clearOfPanels(rect(0, 0, 844, 600), [
        rect(12, 12, 288, 500),
        rect(308, 12, 288, 500),
        rect(512, 12, 320, 500),
      ]),
    ).toEqual({ top: 0, bottom: 0, left: 0, right: 832 });
    // A 1001 pixel window: the map is 945 wide; 17 pixels free between the editor and the panel.
    expect(
      clearOfPanels(rect(56, 0, 945, 600), [
        rect(68, 12, 284, 500),
        rect(364, 12, 288, 500),
        rect(669, 12, 320, 500),
      ]),
    ).toEqual({ top: 0, bottom: 0, left: 596, right: 332 });
    // Covered from edge to edge: nothing padded across.
    expect(
      clearOfPanels(rect(0, 0, 600, 600), [rect(0, 12, 300, 500), rect(300, 12, 300, 500)]),
    ).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  });

  it('a panel across the bottom (a phone) pads the bottom; a hidden or outside panel nothing', () => {
    expect(
      clearOfPanels(rect(0, 0, 375, 360), [
        rect(8, 120, 359, 160),
        rect(0, 0, 0, 0),
        rect(400, 0, 100, 100),
      ]),
    ).toEqual({ top: 0, bottom: 240, left: 0, right: 0 });
  });
});
