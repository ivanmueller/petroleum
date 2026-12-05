import { describe, expect, it } from 'vitest';

import { viewBoxes } from './box';

describe('the boxes asked for a view (F-456-5-D1-02)', () => {
  it('a view inside the range is one box', () => {
    expect(viewBoxes({ west: -120, south: 49, east: -110, north: 60 })).toEqual([
      { west: -120, south: 49, east: -110, north: 60 },
    ]);
  });

  it('a view past 180° is split, and its wrapped part holds Alberta', () => {
    // 170° to 265°: 265° is the same meridian as 95°W.
    expect(viewBoxes({ west: 170, south: 40, east: 265, north: 65 })).toEqual([
      { west: 170, south: 40, east: 180, north: 65 },
      { west: -180, south: 40, east: -95, north: 65 },
    ]);
  });

  it('a world copy to the west is brought into range', () => {
    expect(viewBoxes({ west: -480, south: 49, east: -470, north: 60 })).toEqual([
      { west: -120, south: 49, east: -110, north: 60 },
    ]);
  });

  it('a view as wide as the world is one box of the whole range', () => {
    expect(viewBoxes({ west: -300, south: -85, east: 300, north: 85 })).toEqual([
      { west: -180, south: -85, east: 180, north: 85 },
    ]);
  });

  it('latitudes beyond the poles are held at ±90', () => {
    expect(viewBoxes({ west: -10, south: -100, east: 10, north: 100 })).toEqual([
      { west: -10, south: -90, east: 10, north: 90 },
    ]);
  });

  it('a view with no area, or not numbers, asks for nothing', () => {
    expect(viewBoxes({ west: 10, south: 0, east: 10, north: 5 })).toEqual([]);
    expect(viewBoxes({ west: 0, south: 5, east: 10, north: 5 })).toEqual([]);
    expect(viewBoxes({ west: Number.NaN, south: 0, east: 10, north: 5 })).toEqual([]);
  });
});
