import { PIPELINE_LEVELS, squareInAlberta } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import { MAX_SQUARES, viewSquares } from './squares';

const ALBERTA_VIEW = { west: -120, south: 49, east: -110, north: 60 };

describe('the squares a view asks the pipelines for (F-456-10)', () => {
  it('asks at the level the zoom has reached, at that level’s own zoom', () => {
    for (const [zoom, level] of [
      [5, 'far'],
      [8, 'mid'],
      [10, 'near'],
      [12, 'all'],
    ] as const) {
      const at = viewSquares({ west: -114.2, south: 53.4, east: -114, north: 53.6 }, zoom);
      expect(at.kind).toBe('squares');
      if (at.kind !== 'squares') continue;
      expect(at.level).toBe(level);
      for (const t of at.tiles) expect(t.z).toBe(PIPELINE_LEVELS[level].squareZoom);
    }
  });

  it('asks only for squares in Alberta, each once', () => {
    const at = viewSquares({ west: -130, south: 40, east: -100, north: 65 }, 4);
    expect(at.kind).toBe('squares');
    if (at.kind !== 'squares') return;
    const keys = at.tiles.map((t) => `${String(t.x)}/${String(t.y)}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of at.tiles) expect(squareInAlberta(t)).toBe(true);
  });

  it('a view of all of Alberta far out is a few squares', () => {
    const at = viewSquares(ALBERTA_VIEW, 5);
    expect(at.kind).toBe('squares');
    if (at.kind === 'squares') expect(at.tiles.length).toBeLessThanOrEqual(MAX_SQUARES);
  });

  it('a view across 180° or as wide as the world still finds Alberta', () => {
    expect(viewSquares({ west: 170, south: 40, east: 260, north: 65 }, 3).kind).toBe('squares');
    expect(viewSquares({ west: -400, south: -80, east: 400, north: 80 }, 1).kind).toBe('squares');
  });

  it('asks for nothing outside Alberta, or for a view with no area or zoom', () => {
    expect(viewSquares({ west: 10, south: 40, east: 12, north: 42 }, 9)).toEqual({ kind: 'none' });
    expect(viewSquares({ west: -114, south: 53, east: -114, north: 54 }, 9)).toEqual({
      kind: 'none',
    });
    expect(viewSquares(ALBERTA_VIEW, Number.NaN)).toEqual({ kind: 'none' });
  });

  it('asks for none when a view needs more squares than the bound', () => {
    // Close in (squares of zoom 10) over all of Alberta: far past the bound.
    expect(viewSquares(ALBERTA_VIEW, 12)).toEqual({ kind: 'too-many' });
  });
});
