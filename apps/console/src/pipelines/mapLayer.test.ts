import { describe, expect, it } from 'vitest';

import { PIPELINE_COLOUR } from '../styles/tokens';
import { drawWells, SHADE_LAYER, WELLS_LAYER } from '../wells/mapLayer';
import { drawPipelines, PIPELINE_WIDTH, PIPELINES_LAYER, PIPELINES_SOURCE } from './mapLayer';
import { FakeHost } from './testHost';

const LINE = {
  id: 7,
  line: 'X70003-1',
  parts: [
    [
      [-114, 53],
      [-113.9, 53.1],
    ],
    [
      [-113.5, 53.2],
      [-113.4, 53.3],
    ],
  ] as [number, number][][],
};

describe('the pipelines on the map (F-456-10)', () => {
  it('each segment one feature of its parts apart, in the layer’s colour and the board’s width', () => {
    const host = new FakeHost();
    drawPipelines(host.gl, [LINE]);
    expect(host.features(PIPELINES_SOURCE)).toEqual([
      {
        type: 'Feature',
        geometry: { type: 'MultiLineString', coordinates: LINE.parts },
        properties: { id: 7, line: 'X70003-1' },
      },
    ]);
    const paint = host.layers.get(PIPELINES_LAYER)?.paint as Record<string, unknown>;
    expect(paint['line-color']).toBe(PIPELINE_COLOUR);
    expect(paint['line-width']).toBe(PIPELINE_WIDTH);
  });

  it('is drawn under the wells whichever is added first', () => {
    const first = new FakeHost();
    drawWells(first.gl, []);
    drawPipelines(first.gl, [LINE]);
    expect(first.order.slice(0, 3)).toEqual([PIPELINES_LAYER, SHADE_LAYER, WELLS_LAYER]);
    // Every layer of the wells, the legs' and the lit leg's too, is above the pipelines.
    expect(first.order.every((id) => id === PIPELINES_LAYER || id.startsWith('wells-'))).toBe(true);
    expect(first.order.filter((id) => id !== PIPELINES_LAYER)).toHaveLength(first.order.length - 1);
    const second = new FakeHost();
    drawPipelines(second.gl, [LINE]);
    drawWells(second.gl, []);
    expect(second.order.slice(0, 3)).toEqual([PIPELINES_LAYER, SHADE_LAYER, WELLS_LAYER]);
    expect(second.order.indexOf(PIPELINES_LAYER)).toBe(0);
  });

  it('an empty list clears the lines and adds no second layer', () => {
    const host = new FakeHost();
    drawPipelines(host.gl, [LINE]);
    drawPipelines(host.gl, []);
    expect(host.features(PIPELINES_SOURCE)).toEqual([]);
    expect(host.order).toEqual([PIPELINES_LAYER]);
  });
});
