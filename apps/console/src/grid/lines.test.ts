import { describe, expect, it } from 'vitest';

import type { GridSquareAnswer } from './answer';
import { gridLines, MAX_GRID_EDGES } from './lines';

const square = (w: number, s: number, e: number, n: number) => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s],
];
const polygon = (rings: unknown[][]) => ({
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: rings },
  properties: { M: 0 },
});
const answer = (...features: unknown[]): GridSquareAnswer => ({
  type: 'FeatureCollection',
  features,
});

describe('a view’s grid answers made into edges (F-456-12)', () => {
  it('two cells side by side draw their shared edge once (F-456-12-D1-01)', () => {
    const { edges } = gridLines([
      answer(polygon([square(0, 0, 1, 1)]), polygon([square(1, 0, 2, 1)])),
    ]);
    // Two squares have 8 edges; the shared one is kept once.
    expect(edges).toHaveLength(7);
    const shared = edges.filter(
      ([a, b]) =>
        a[0] === 1 && b[0] === 1 && Math.min(a[1], b[1]) === 0 && Math.max(a[1], b[1]) === 1,
    );
    expect(shared).toHaveLength(1);
  });

  it('the same cell answered in two squares, and a shared edge across squares, are drawn once', () => {
    const { edges } = gridLines([
      answer(polygon([square(0, 0, 1, 1)])),
      answer(polygon([square(0, 0, 1, 1)]), polygon([square(0, 1, 1, 2)])),
    ]);
    expect(edges).toHaveLength(7);
  });

  it('keeps a hole’s edges and the outer ring’s, and reads a MultiPolygon', () => {
    const { edges } = gridLines([
      answer({
        type: 'Feature',
        geometry: {
          type: 'MultiPolygon',
          coordinates: [[square(0, 0, 4, 4), square(1, 1, 2, 2)], [square(10, 10, 11, 11)]],
        },
        properties: null,
      }),
    ]);
    expect(edges).toHaveLength(12);
  });

  it('closes a ring its publisher left open', () => {
    const { edges } = gridLines([
      answer(
        polygon([
          [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
        ]),
      ),
    ]);
    expect(edges).toHaveLength(3);
  });

  it('passes over what does not hold: other geometry, bad points, rings of fewer than three corners', () => {
    const { edges } = gridLines([
      answer(
        { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] } },
        { type: 'Feature', geometry: null },
        null,
        'text',
        polygon([
          [
            [0, 0],
            [1, 0],
            [0, 0],
          ],
        ]),
        polygon([
          [
            [0, 0],
            ['1', 0],
            [Number.NaN, 1],
            [1, 1],
            [0, 1],
            [0, 0],
          ],
        ]),
      ),
      { features: 'not a list' },
      {},
    ]);
    // Only the last polygon holds, its bad points dropped: three corners, three edges.
    expect(edges).toHaveLength(3);
  });

  it('is bounded, and says so', () => {
    expect(MAX_GRID_EDGES).toBeGreaterThan(10_000);
    const many = Array.from({ length: 2 }, (_, i) => polygon([square(i * 2, 0, i * 2 + 1, 1)]));
    expect(gridLines([answer(...many)]).truncated).toBe(false);
  });
});
