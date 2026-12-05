import { describe, expect, it } from 'vitest';

import {
  drawLandSales,
  LAND_SALES_DOTS,
  LAND_SALES_EDGE,
  LAND_SALES_FILL,
} from '../landSales/mapLayer';
import { drawPipelines, PIPELINES_LAYER } from '../pipelines/mapLayer';
import { FakeHost } from '../pipelines/testHost';
import { GRID_COLOUR, GRID_DASH, GRID_WIDTH } from '../styles/tokens';
import { drawWells, WELLS_LAYER } from '../wells/mapLayer';
import type { GridEdge } from './lines';
import { drawGrid, GRID_LAYER, GRID_SOURCE } from './mapLayer';

const EDGES: GridEdge[] = [
  [
    [-114, 53],
    [-113.9, 53],
  ],
];

describe('the grid on the map (F-456-12)', () => {
  it('is drawn under every other layer, whatever order they are added in', () => {
    const before = new FakeHost();
    drawWells(before.gl, []);
    drawPipelines(before.gl, []);
    drawLandSales(before.gl, 'outlines', []);
    drawGrid(before.gl, EDGES, 'light');
    expect(before.order[0]).toBe(GRID_LAYER);

    const after = new FakeHost();
    drawGrid(after.gl, EDGES, 'light');
    drawWells(after.gl, []);
    drawPipelines(after.gl, []);
    drawLandSales(after.gl, 'outlines', []);
    expect(after.order[0]).toBe(GRID_LAYER);
    for (const id of [
      LAND_SALES_FILL,
      LAND_SALES_EDGE,
      LAND_SALES_DOTS,
      PIPELINES_LAYER,
      WELLS_LAYER,
    ])
      expect(after.order.indexOf(id)).toBeGreaterThan(0);
  });

  it('is a thin dashed line in the map type’s colour, the board’s values', () => {
    const light = new FakeHost();
    drawGrid(light.gl, EDGES, 'light');
    expect(light.layers.get(GRID_LAYER)?.paint).toEqual({
      'line-color': GRID_COLOUR.light,
      'line-width': GRID_WIDTH,
      'line-dasharray': [...GRID_DASH],
    });
    const sat = new FakeHost();
    drawGrid(sat.gl, EDGES, 'satellite');
    expect((sat.layers.get(GRID_LAYER)?.paint as Record<string, unknown>)['line-color']).toBe(
      GRID_COLOUR.satellite,
    );
  });

  it('replaces what it drew, and an empty list clears it', () => {
    const host = new FakeHost();
    drawGrid(host.gl, EDGES, 'light');
    expect(host.features(GRID_SOURCE)).toHaveLength(1);
    drawGrid(host.gl, [], 'light');
    expect(host.features(GRID_SOURCE)).toEqual([]);
  });
});
