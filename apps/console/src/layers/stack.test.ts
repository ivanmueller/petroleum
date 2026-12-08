import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FakeHost } from '../pipelines/testHost';
import type { LayerKey } from './column';
import { keepOrder, restack, useLayerOrder, wanted, type StackMap } from './stack';

/** A stand-in for the map's style: its layers' ids, bottom first. */
class FakeStack implements StackMap {
  moves = 0;
  constructor(public ids: string[]) {}
  getStyle() {
    return { layers: this.ids.map((id) => ({ id })) };
  }
  moveLayer(id: string) {
    this.moves++;
    this.ids = [...this.ids.filter((x) => x !== id), id];
  }
  on() {
    return undefined;
  }
  off() {
    return undefined;
  }
}

// The map as the layers' own modules stack them: the base map, the grid, the land sales, the
// formations, the pipelines, the wells.
const BASE = ['land', 'water', 'township-grid-lines'];
const AS_ADDED = [
  ...BASE,
  'land-sales-fill',
  'land-sales-edge',
  'land-sales-dots',
  'formations-fill',
  'formations-line',
  'pipelines-lines',
  'wells-shade',
  'wells-points',
];

describe('the map draws the layers in the column’s order (F-491-2)', () => {
  it('leaves the map alone in the new column’s order, the order it was drawn in', () => {
    const map = new FakeStack([...AS_ADDED]);
    restack(map, ['wells', 'pipes', 'forms', 'sales']);
    expect(map.moves).toBe(0);
    expect(map.ids).toEqual(AS_ADDED);
  });

  it('puts the top of the column on top, each layer’s own in their order, the grid under all', () => {
    const map = new FakeStack([...AS_ADDED]);
    restack(map, ['sales', 'wells', 'forms', 'pipes']);
    expect(map.ids).toEqual([
      ...BASE,
      'pipelines-lines',
      'formations-fill',
      'formations-line',
      'wells-shade',
      'wells-points',
      'land-sales-fill',
      'land-sales-edge',
      'land-sales-dots',
    ]);
    // Asked again, as after the map tells of its own moves: nothing more moves.
    const moves = map.moves;
    restack(map, ['sales', 'wells', 'forms', 'pipes']);
    expect(map.moves).toBe(moves);
  });

  it('places a layer drawn later in its turn', () => {
    const map = new FakeStack([...BASE, 'wells-points']);
    restack(map, ['pipes', 'wells', 'forms', 'sales']);
    // The pipelines' module adds its line under the wells.
    map.ids = [...BASE, 'pipelines-lines', 'wells-points'];
    restack(map, ['pipes', 'wells', 'forms', 'sales']);
    expect(map.ids).toEqual([...BASE, 'wells-points', 'pipelines-lines']);
  });

  it('counts only the map’s layers that are there', () => {
    expect(
      wanted(['land', 'wells-points', 'pipelines-lines'], ['wells', 'pipes', 'forms', 'sales']),
    ).toEqual(['pipelines-lines', 'wells-points']);
  });

  it('puts the order right once, when the map tells of each move inside the move (F-495-R1-01)', () => {
    // As the stand-in for the workspace does: each move tells of a change to the style at once.
    const map = new FakeStack([...BASE, 'land-sales-fill', 'pipelines-lines']);
    const order = ['sales', 'pipes', 'wells', 'forms'] as const;
    const apply = keepOrder(map, order, () => true);
    const move = map.moveLayer.bind(map);
    map.moveLayer = (id: string) => {
      move(id);
      apply();
    };
    apply();
    expect(map.ids).toEqual([...BASE, 'pipelines-lines', 'land-sales-fill']);
    expect(map.moves).toBe(2);
  });
});

describe('an empty column orders nothing (F-481-1-D1-01)', () => {
  it('loads a styled map with no layers in the column, then stacks the first layer added', () => {
    const host = new FakeHost();
    host.gl.addLayer({ id: 'land' });
    const { rerender } = renderHook(
      ({ order }) => {
        useLayerOrder(host, order);
      },
      { initialProps: { order: [] as LayerKey[] } },
    );
    expect(host.order).toEqual(['land']);
    host.gl.addLayer({ id: 'pipelines-lines' });
    host.gl.addLayer({ id: 'wells-points' }, 'pipelines-lines');
    rerender({ order: ['pipes', 'wells'] });
    expect(host.order).toEqual(['land', 'wells-points', 'pipelines-lines']);
  });
});
