// The formations on the map (F-475-5a): where they lie among the other layers, whatever order the
// layers arrive in, with and without the wells, and again after a style load. Made-up only.

import { describe, expect, it } from 'vitest';

import { drawGrid, GRID_LAYER } from '../grid/mapLayer';
import {
  drawLandSales,
  LAND_SALES_DOTS,
  LAND_SALES_EDGE,
  LAND_SALES_FILL,
} from '../landSales/mapLayer';
import { drawPipelines, PIPELINES_LAYER } from '../pipelines/mapLayer';
import { FakeHost } from '../pipelines/testHost';
import { FORMATION_COLOURS, FORMATION_ZONE_INK } from '../styles/tokens';
import { drawWells, WELLS_LAYER } from '../wells/mapLayer';
import {
  drawFormations,
  FORMATION_ZONES_SOURCE,
  FORMATIONS_FILL,
  FORMATIONS_LAYERS,
  FORMATIONS_LINE,
  FORMATIONS_SOURCE,
  type FormationsView,
} from './mapLayer';

const EMPTY: FormationsView = {
  outlines: { type: 'FeatureCollection', features: [] },
  zones: { type: 'FeatureCollection', features: [] },
};

type Maker = (h: FakeHost) => void;
const MAKERS: Record<string, Maker> = {
  grid: (h) => {
    drawGrid(h.gl, [], 'light');
  },
  parcels: (h) => {
    drawLandSales(h.gl, 'outlines', []);
  },
  formations: (h) => {
    drawFormations(h.gl, EMPTY, 'light');
  },
  pipelines: (h) => {
    drawPipelines(h.gl, []);
  },
  wells: (h) => drawWells(h.gl, []),
};
const WANT = [
  GRID_LAYER,
  LAND_SALES_FILL,
  LAND_SALES_EDGE,
  LAND_SALES_DOTS,
  ...FORMATIONS_LAYERS,
  PIPELINES_LAYER,
  WELLS_LAYER,
];

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) =>
    permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]),
  );
}

describe('where the formations lie (F-475-5a-D1-01)', () => {
  it('is the same order whatever order the five layers arrive in', () => {
    for (const order of permutations(Object.keys(MAKERS))) {
      const h = new FakeHost();
      for (const k of order) MAKERS[k]?.(h);
      const seen = WANT.filter((id) => h.order.includes(id));
      expect(
        h.order.filter((id) => WANT.includes(id)),
        order.join(' > '),
      ).toEqual(seen);
    }
  });

  it('is the same with the wells off, and with any one layer missing', () => {
    for (const skip of Object.keys(MAKERS)) {
      for (const order of permutations(Object.keys(MAKERS).filter((k) => k !== skip))) {
        const h = new FakeHost();
        for (const k of order) MAKERS[k]?.(h);
        expect(
          h.order.filter((id) => WANT.includes(id)),
          `${skip}: ${order.join(' > ')}`,
        ).toEqual(WANT.filter((id) => h.order.includes(id)));
      }
    }
  });

  it('keeps the five layers of the formations in one block', () => {
    const h = new FakeHost();
    for (const k of ['wells', 'pipelines', 'parcels', 'grid', 'formations']) MAKERS[k]?.(h);
    const at = h.order.indexOf(FORMATIONS_FILL);
    expect(h.order.slice(at, at + 5)).toEqual([...FORMATIONS_LAYERS]);
  });
});

describe('what is drawn (F-475-5a)', () => {
  it('draws the outlines and zones, in the map type’s colours, and none is picked', () => {
    for (const tone of ['light', 'satellite'] as const) {
      const h = new FakeHost();
      drawFormations(h.gl, EMPTY, tone);
      expect(h.sources.has(FORMATIONS_SOURCE)).toBe(true);
      expect(h.sources.has(FORMATION_ZONES_SOURCE)).toBe(true);
      const paint = h.layers.get(FORMATIONS_LINE)?.paint as Record<string, unknown>;
      expect(JSON.stringify(paint['line-color'])).toContain(FORMATION_COLOURS[tone].montney);
      const zone = h.layers.get('formations-zones-fill')?.paint as Record<string, unknown>;
      expect(zone['fill-color']).toBe(FORMATION_ZONE_INK[tone]);
    }
    expect(WANT.filter((id) => FORMATIONS_LAYERS.includes(id as never)).length).toBe(5);
  });

  it('replaces the data and clears it on null, keeping the layers', () => {
    const h = new FakeHost();
    const view: FormationsView = {
      ...EMPTY,
      outlines: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'MultiPolygon', coordinates: [] },
            properties: { key: 'duvernay' },
          },
        ],
      },
    };
    drawFormations(h.gl, view, 'light');
    expect(h.features(FORMATIONS_SOURCE)).toHaveLength(1);
    drawFormations(h.gl, null, 'light');
    expect(h.features(FORMATIONS_SOURCE)).toHaveLength(0);
    expect(h.layers.has(FORMATIONS_FILL)).toBe(true);
  });
});
