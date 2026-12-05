import { describe, expect, it } from 'vitest';

import { gridLevelAt, gridViewSquares, MAX_GRID_SQUARES } from './squares';

// A small made-up view in the middle of Alberta.
const NEAR = { west: -114.2, south: 53.4, east: -113.8, north: 53.6 };

describe('the grid’s level and squares by zoom (F-456-12)', () => {
  it('draws nothing farther out than zoom 7, as the route answers nothing there', () => {
    expect(gridLevelAt(4.6)).toBeNull();
    expect(gridLevelAt(6.99)).toBeNull();
    expect(gridViewSquares(NEAR, 4.6)).toEqual({ kind: 'zoom-in' });
  });

  it('takes the finest level the zoom has reached, at the Worker’s square zooms', () => {
    expect(gridLevelAt(7)).toEqual({ level: 'township', z: 7 });
    expect(gridLevelAt(8.9)).toEqual({ level: 'township', z: 7 });
    expect(gridLevelAt(9)).toEqual({ level: 'township', z: 9 });
    expect(gridLevelAt(10.99)).toEqual({ level: 'township', z: 9 });
    expect(gridLevelAt(11)).toEqual({ level: 'section', z: 11 });
    expect(gridLevelAt(13)).toEqual({ level: 'quarter', z: 12 });
    expect(gridLevelAt(14)).toEqual({ level: 'lsd', z: 13 });
    expect(gridLevelAt(18)).toEqual({ level: 'lsd', z: 13 });
    expect(gridLevelAt(Number.NaN)).toBeNull();
  });

  it('asks for each square of the view once, at the level’s own zoom', () => {
    const v = gridViewSquares(NEAR, 11);
    if (v.kind !== 'squares') throw new Error(v.kind);
    expect(v.level).toBe('section');
    expect(v.tiles.every((t) => t.z === 11)).toBe(true);
    const keys = v.tiles.map((t) => `${String(t.x)}/${String(t.y)}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('asks for nothing outside Alberta', () => {
    expect(gridViewSquares({ west: -80, south: 40, east: -79, north: 41 }, 9)).toEqual({
      kind: 'none',
    });
  });

  it('a view needing more squares than the bound asks for none', () => {
    const wide = { west: -120, south: 49, east: -110, north: 60 };
    expect(gridViewSquares(wide, 14)).toEqual({ kind: 'too-many' });
    expect(MAX_GRID_SQUARES).toBe(64);
  });

  it('a view across 180° is split, and one with no area asks for nothing', () => {
    expect(gridViewSquares({ west: 179, south: 50, east: 181, north: 51 }, 9).kind).toBe('none');
    expect(gridViewSquares({ west: -114, south: 53, east: -114, north: 54 }, 9)).toEqual({
      kind: 'none',
    });
  });
});
