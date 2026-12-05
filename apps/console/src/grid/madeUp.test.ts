import { describe, expect, it } from 'vitest';

import { ALBERTA_BOX, GRID_LEVELS, gridSquareZooms, tileBounds } from '@grain/domain';

import { gridLines } from './lines';
import { inAlbertaRoughly, madeUpFields, madeUpGridShapes, madeUpGridSource } from './madeUp';

const props = (f: { properties: Record<string, unknown> }) => f.properties;

describe('the made-up township grid (F-456-12)', () => {
  it('names every shape with meridian 0, which no real one is (F-451’s rule)', () => {
    const shapes = madeUpGridShapes('section', {
      west: -114.2,
      south: 53.4,
      east: -114,
      north: 53.5,
    });
    expect(shapes.length).toBeGreaterThan(0);
    expect(shapes.every((s) => props(s).M === 0)).toBe(true);
    expect(madeUpFields('township', 7, 3)).toEqual({ M: 0, RGE: 8, TWP: 4 });
    expect(madeUpFields('section', 0, 0)).toEqual({ M: 0, RGE: 1, TWP: 1, SEC: 1 });
    expect(madeUpFields('section', 5, 5).SEC).toBe(36);
    expect(madeUpFields('quarter', 1, 1).QS).toBe('NE');
    expect(madeUpFields('lsd', 3, 3).LS).toBe(16);
  });

  it('stays inside Alberta', () => {
    const shapes = madeUpGridShapes('township', { west: -125, south: 45, east: -105, north: 65 });
    for (const s of shapes)
      for (const [lon, lat] of s.geometry.coordinates[0] ?? []) {
        expect(lon).toBeGreaterThanOrEqual(ALBERTA_BOX.west);
        expect(lon).toBeLessThanOrEqual(ALBERTA_BOX.east);
        expect(lat).toBeGreaterThanOrEqual(ALBERTA_BOX.south);
        expect(lat).toBeLessThanOrEqual(ALBERTA_BOX.north);
      }
    expect(madeUpGridShapes('township', { west: -80, south: 40, east: -79, north: 41 })).toEqual(
      [],
    );
  });

  it('draws no line in British Columbia, Saskatchewan or Montana (F-456-12-R1-02)', () => {
    // At 118° W, 51° N, in British Columbia: nothing.
    expect(
      madeUpGridShapes('section', { west: -118.1, south: 50.95, east: -117.9, north: 51.05 }),
    ).toEqual([]);
    expect(inAlbertaRoughly(-118, 51)).toBe(false);
    expect(inAlbertaRoughly(-114, 51)).toBe(true);
    expect(inAlbertaRoughly(-119.5, 56)).toBe(true);
    expect(inAlbertaRoughly(-109.5, 52)).toBe(false);
    expect(inAlbertaRoughly(-112, 48.9)).toBe(false);
    // Every corner of every cell, so no edge crosses the border, near 49° N too: the townships of
    // the whole province, and the sections of a band along its southern and western edges. One
    // assertion over the corners found outside, so the test stays quick.
    const outside = (level: 'township' | 'section', box: Parameters<typeof madeUpGridShapes>[1]) =>
      madeUpGridShapes(level, box).flatMap((s) =>
        (s.geometry.coordinates[0] ?? []).filter(([lon, lat]) => !inAlbertaRoughly(lon, lat)),
      );
    expect(outside('township', { west: -121, south: 48, east: -109, north: 61 })).toEqual([]);
    expect(outside('section', { west: -121, south: 48, east: -109, north: 49.6 })).toEqual([]);
    expect(outside('section', { west: -121, south: 49, east: -113.5, north: 54.2 })).toEqual([]);
    // Near 112° W the township across 49° N is not drawn.
    expect(
      madeUpGridShapes('township', { west: -112.1, south: 48.95, east: -111.9, north: 49.05 }),
    ).toEqual([]);
  });

  it('answers no square of any level with more than the province’s 1,000 shapes', () => {
    for (const level of GRID_LEVELS)
      for (const z of gridSquareZooms(level)) {
        // The square at the southern edge of Alberta, where a square is tallest in degrees.
        const n = 2 ** z;
        const r = (49.2 * Math.PI) / 180;
        const tile = {
          z,
          x: Math.floor(((-115 + 180) / 360) * n),
          y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n),
        };
        expect(madeUpGridShapes(level, tileBounds(tile)).length).toBeLessThanOrEqual(1000);
      }
  });

  it('neighbouring squares join: their shared line is drawn once', () => {
    const a = madeUpGridShapes('section', tileBounds({ z: 11, x: 375, y: 660 }));
    const b = madeUpGridShapes('section', tileBounds({ z: 11, x: 376, y: 660 }));
    const both = gridLines([{ features: a }, { features: b }]).edges.length;
    const each =
      gridLines([{ features: a }]).edges.length + gridLines([{ features: b }]).edges.length;
    expect(both).toBeLessThan(each);
  });

  it('is the same on every load', () => {
    const box = { west: -113.6, south: 52.1, east: -113.5, north: 52.2 };
    expect(madeUpGridShapes('lsd', box)).toEqual(madeUpGridShapes('lsd', box));
  });

  it('answers a moment later, and a stopped request is refused', async () => {
    const source = madeUpGridSource();
    expect(source.madeUp).toBe(true);
    const answer = await source.square(
      { z: 9, x: 93, y: 167 },
      'township',
      new AbortController().signal,
    );
    expect(answer.type).toBe('FeatureCollection');
    expect(Array.isArray(answer.features)).toBe(true);
    const c = new AbortController();
    const pending = source.square({ z: 9, x: 93, y: 167 }, 'township', c.signal);
    c.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      source.square({ z: 9, x: 93, y: 167 }, 'township', AbortSignal.abort()),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
