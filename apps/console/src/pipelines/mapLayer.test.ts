import { describe, expect, it } from 'vitest';

import { PIPELINE_COLOUR, PIPELINE_KIND_COLOURS } from '../styles/tokens';
import { drawWells, SHADE_LAYER, WELLS_LAYER } from '../wells/mapLayer';
import type { PipelineLine } from './lines';
import {
  drawPipelines,
  HIT_WIDTH,
  NO_PIPELINES_DISPLAY,
  OPACITY,
  PIPELINES_HIT,
  PIPELINES_LAYER,
  PIPELINES_LAYERS,
  PIPELINES_PERMITTED,
  PIPELINES_PICKED,
  PIPELINES_PICKED_PERMITTED,
  PIPELINES_PICKED_UNKNOWN,
  PIPELINES_SOURCE,
  PIPELINES_UNKNOWN,
  toLineFeatures,
  widthBy,
} from './mapLayer';
import { FakeHost } from './testHost';

const PARTS: [number, number][][] = [
  [
    [-114, 53],
    [-113.9, 53.1],
  ],
  [
    [-113.5, 53.2],
    [-113.4, 53.3],
  ],
];

const line = (over: Partial<PipelineLine> = {}): PipelineLine => ({
  id: 7,
  line: 'X70003-1',
  parts: PARTS,
  status: 'Operating',
  substance: 'Natural Gas',
  licensee: { code: 'X0A1', name: 'Example Pipelines Ltd.' },
  diameterMm: 323.9,
  ...over,
});

const props = (l: PipelineLine) => toLineFeatures([l]).features[0]?.properties;

describe('the pipelines on the map (F-456-10; the old map’s look, F-515)', () => {
  it('each segment one feature of its parts apart, coloured by what it carries', () => {
    const host = new FakeHost();
    drawPipelines(host.gl, [line()]);
    expect(host.features(PIPELINES_SOURCE)).toEqual([
      {
        type: 'Feature',
        geometry: { type: 'MultiLineString', coordinates: PARTS },
        properties: {
          id: 7,
          line: 'X70003-1',
          kind: 'gas',
          colour: PIPELINE_KIND_COLOURS.gas,
          strength: 1,
          size: 1,
          dash: 'solid',
        },
      },
    ]);
    const paint = host.layers.get(PIPELINES_LAYER)?.paint as Record<string, unknown>;
    expect(paint['line-color']).toEqual(['get', 'colour']);
    expect(paint['line-width']).toEqual(widthBy());
    expect(paint['line-opacity']).toEqual(OPACITY);
  });

  it('a missing substance is Not stated, in its own grey; an unknown word is Other (rule 6)', () => {
    expect(props(line({ substance: null }))?.kind).toBe('none');
    expect(props(line({ substance: '   ' }))?.colour).toBe(PIPELINE_KIND_COLOURS.none);
    expect(props(line({ substance: 'Nitrogen' }))?.kind).toBe('other');
    expect(PIPELINE_KIND_COLOURS.none).not.toBe(PIPELINE_KIND_COLOURS.other);
  });

  it('each status at its strength: permitted dashed, a status not given dotted, never hidden', () => {
    expect(props(line({ status: 'Discontinued' }))).toMatchObject({ strength: 0.5, dash: 'solid' });
    expect(props(line({ status: 'Abandoned' }))).toMatchObject({ strength: 0.25, dash: 'solid' });
    expect(props(line({ status: 'Removed' }))).toMatchObject({ strength: 0.25, dash: 'solid' });
    expect(props(line({ status: 'Permitted' }))).toMatchObject({ strength: 1, dash: 'dashed' });
    expect(props(line({ status: null }))).toMatchObject({ strength: 0.5, dash: 'dotted' });
    // A word as another case writes it is not one of the five: not given, not abandoned.
    expect(props(line({ status: 'operating' }))).toMatchObject({ strength: 0.5, dash: 'dotted' });
    const host = new FakeHost();
    drawPipelines(host.gl, [line({ status: null })]);
    expect(host.layers.get(PIPELINES_UNKNOWN)?.filter).toEqual([
      'all',
      ['==', ['get', 'dash'], 'dotted'],
      ['!=', ['get', 'id'], -1],
    ]);
    expect(host.layers.get(PIPELINES_PERMITTED)?.filter).toEqual([
      'all',
      ['==', ['get', 'dash'], 'dashed'],
      ['!=', ['get', 'id'], -1],
    ]);
    expect(host.layers.get(PIPELINES_LAYER)?.filter).toEqual([
      'all',
      ['==', ['get', 'dash'], 'solid'],
      ['!=', ['get', 'id'], -1],
    ]);
  });

  it('wider for a larger pipe, a size not given the thinnest, as the old map’s table', () => {
    expect(props(line({ diameterMm: 610 }))?.size).toBe(0);
    expect(props(line({ diameterMm: 219.1 }))?.size).toBe(1);
    expect(props(line({ diameterMm: 114.3 }))?.size).toBe(2);
    expect(props(line({ diameterMm: 60.3 }))?.size).toBe(3);
    expect(props(line({ diameterMm: null }))?.size).toBe(3);
    const w = widthBy() as unknown[];
    expect(w.slice(0, 3)).toEqual(['interpolate', ['exponential', 1.3], ['zoom']]);
    expect(w[3]).toBe(4);
    expect(w[4]).toEqual(['match', ['get', 'size'], 0, 1, 1, 0.7, 2, 0.5, 0.4]);
    expect(w[w.length - 1]).toEqual(['match', ['get', 'size'], 0, 10, 1, 7, 2, 5, 3.5]);
  });

  it('a line the filters leave out is neither drawn nor found; one colour for all (F-515-2)', () => {
    const host = new FakeHost();
    drawPipelines(
      host.gl,
      [
        line(),
        line({ id: 8, status: 'Permitted' }),
        line({ id: 9, diameterMm: null }),
        line({ id: 10, licensee: null }),
      ],
      {
        ...NO_PIPELINES_DISPLAY,
        filters: { statuses: ['Operating'], minSize: 114.3, licensee: 'example' },
        colourBy: 'one',
      },
    );
    const drawn = host.features(PIPELINES_SOURCE) as {
      properties: { id: number; colour: string };
    }[];
    expect(drawn.map((f) => f.properties.id)).toEqual([7]);
    expect(drawn[0]?.properties.colour).toBe(PIPELINE_COLOUR);
  });

  it('a kind switched off is neither drawn nor found: it is left out of the source', () => {
    const host = new FakeHost();
    drawPipelines(host.gl, [line(), line({ id: 8, substance: 'Crude Oil' })], {
      ...NO_PIPELINES_DISPLAY,
      hiddenKinds: ['gas'],
      picked: null,
    });
    const drawn = host.features(PIPELINES_SOURCE) as { properties: { id: number } }[];
    expect(drawn.map((f) => f.properties.id)).toEqual([8]);
  });

  it('the picked segment bolder, in its own pattern and strength (F-516); nothing picked, nothing bolder', () => {
    const host = new FakeHost();
    drawPipelines(host.gl, [line({ status: 'Abandoned' })], {
      ...NO_PIPELINES_DISPLAY,
      hiddenKinds: [],
      picked: 7,
    });
    const looks = [
      [PIPELINES_PICKED, PIPELINES_LAYER, 'solid'],
      [PIPELINES_PICKED_PERMITTED, PIPELINES_PERMITTED, 'dashed'],
      [PIPELINES_PICKED_UNKNOWN, PIPELINES_UNKNOWN, 'dotted'],
    ] as const;
    for (const [id, lines, dash] of looks) {
      const picked = host.layers.get(id);
      expect(picked?.filter).toEqual([
        'all',
        ['==', ['get', 'dash'], dash],
        ['==', ['get', 'id'], 7],
      ]);
      const paint = picked?.paint as Record<string, unknown>;
      const linesPaint = host.layers.get(lines)?.paint as Record<string, unknown>;
      expect(paint['line-width']).toEqual(widthBy(2.5));
      // Its faintness is kept: an abandoned line picked is not drawn as an operating one.
      expect(paint['line-opacity']).toEqual(OPACITY);
      // Its pattern and its ends are its status's: dashes and dots are kept while it is picked.
      expect(paint['line-dasharray']).toEqual(linesPaint['line-dasharray']);
      expect(host.layers.get(id)?.layout).toEqual(host.layers.get(lines)?.layout);
    }
    const dashes = (id: string) =>
      (host.layers.get(id)?.paint as Record<string, unknown>)['line-dasharray'];
    expect(dashes(PIPELINES_PICKED_PERMITTED)).toEqual([2, 1.5]);
    expect(dashes(PIPELINES_PICKED_UNKNOWN)).toEqual([0.1, 2]);
    // Every picked line over every unpicked one, and under the unseen line.
    const at = (id: string) => host.order.indexOf(id);
    for (const [id] of looks) {
      for (const [, lines] of looks) expect(at(id)).toBeGreaterThan(at(lines));
      expect(at(id)).toBeLessThan(at(PIPELINES_HIT));
    }
  });

  it('a segment is drawn by exactly one visible layer, picked or not (F-516-D1-01)', () => {
    const host = new FakeHost();
    const lines = [
      line({ id: 7, status: 'Operating' }),
      line({ id: 8, status: 'Permitted' }),
      line({ id: 9, status: null }),
    ];
    const visible = [
      PIPELINES_LAYER,
      PIPELINES_PERMITTED,
      PIPELINES_UNKNOWN,
      PIPELINES_PICKED,
      PIPELINES_PICKED_PERMITTED,
      PIPELINES_PICKED_UNKNOWN,
    ];
    // The filters are 'all' of '==' and '!=' on a property: enough to evaluate here.
    const holds = (f: unknown, p: Record<string, unknown>): boolean => {
      const [op, ...args] = f as [string, ...unknown[]];
      if (op === 'all') return args.every((a) => holds(a, p));
      const [[, key], value] = args as [[string, string], unknown];
      return op === '==' ? p[key] === value : p[key] !== value;
    };
    const drawnBy = (seg: number) => {
      const f = (host.features(PIPELINES_SOURCE) as { properties: Record<string, unknown> }[]).find(
        (x) => x.properties.id === seg,
      );
      return visible.filter((l) => holds(host.layers.get(l)?.filter, f?.properties ?? {}));
    };
    for (const picked of [null, 7, 8, 9]) {
      drawPipelines(host.gl, lines, { ...NO_PIPELINES_DISPLAY, hiddenKinds: [], picked });
      expect(drawnBy(7)).toEqual([picked === 7 ? PIPELINES_PICKED : PIPELINES_LAYER]);
      expect(drawnBy(8)).toEqual([picked === 8 ? PIPELINES_PICKED_PERMITTED : PIPELINES_PERMITTED]);
      expect(drawnBy(9)).toEqual([picked === 9 ? PIPELINES_PICKED_UNKNOWN : PIPELINES_UNKNOWN]);
    }
  });

  it('an unseen, wider line over them all for the click and the pointer', () => {
    const host = new FakeHost();
    drawPipelines(host.gl, [line()]);
    const paint = host.layers.get(PIPELINES_HIT)?.paint as Record<string, unknown>;
    expect(paint['line-opacity']).toBe(0);
    // At least 9 px, and as wide as the picked, bolder line at every zoom (F-515-1-R1-02).
    const hit = paint['line-width'] as unknown[];
    expect(hit[4]).toEqual([
      'match',
      ['get', 'size'],
      0,
      HIT_WIDTH,
      1,
      HIT_WIDTH,
      2,
      HIT_WIDTH,
      HIT_WIDTH,
    ]);
    expect(hit[hit.length - 1]).toEqual([
      'match',
      ['get', 'size'],
      0,
      12.5,
      1,
      9.5,
      2,
      HIT_WIDTH,
      HIT_WIDTH,
    ]);
    expect(host.order).toEqual([...PIPELINES_LAYERS]);
  });

  it('is drawn under the wells whichever is added first', () => {
    const first = new FakeHost();
    drawWells(first.gl, []);
    drawPipelines(first.gl, [line()]);
    const n = PIPELINES_LAYERS.length;
    expect(first.order.slice(0, n + 2)).toEqual([...PIPELINES_LAYERS, SHADE_LAYER, WELLS_LAYER]);
    const second = new FakeHost();
    drawPipelines(second.gl, [line()]);
    drawWells(second.gl, []);
    expect(second.order.slice(0, n + 2)).toEqual([...PIPELINES_LAYERS, SHADE_LAYER, WELLS_LAYER]);
  });

  it('an empty list clears the lines and adds no second layer', () => {
    const host = new FakeHost();
    drawPipelines(host.gl, [line()]);
    drawPipelines(host.gl, []);
    expect(host.features(PIPELINES_SOURCE)).toEqual([]);
    expect(host.order).toEqual([...PIPELINES_LAYERS]);
  });
});
