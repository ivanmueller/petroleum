import { describe, expect, it } from 'vitest';

import { LAND_SALES_FILL } from '../landSales/mapLayer';
import { FakeHost } from '../pipelines/testHost';
import { drawPipelines, PIPELINES_LAYER } from '../pipelines/mapLayer';
import { shadeRgba } from '../styles/tokens';
import type { WellRow } from './answer';
import {
  DETAIL_FULL,
  DETAIL_GONE,
  LEGS_SURFACE,
  LEGS_SURFACE_SYMBOL,
  SHADE_LAYER,
  SHADE_SOURCE,
  WELLS_HIT_LAYERS,
  WELLS_LAYER,
  drawWells,
  markShown,
  wellsAnchor,
  type WellsDisplay,
} from './mapLayer';
import { DEFAULT_HOLES_LOOK } from './look';
import { wellAt, wellUnder } from './pick';

// The zoomed-out shading (F-475-4). Made-up records only.
const row = (uwi: string, over: Partial<WellRow> = {}): WellRow => ({
  uwi,
  licenceNumber: `X${uwi}`,
  wellName: null,
  licensee: null,
  statusClass: 'producing',
  spudDate: null,
  totalDepthM: null,
  surface: [-114, 53],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});
const WELLS = [row('a'), row('b', { statusClass: 'licensed' }), row('c', { surface: null })];
const ON: WellsDisplay = { holes: true, laterals: false, planned: true, shade: true };
const OFF: WellsDisplay = { ...ON, shade: false };
const paint = (h: FakeHost, id: string) => h.layers.get(id)?.paint as Record<string, unknown>;
const vis = (h: FakeHost, id: string) =>
  (h.layers.get(id)?.layout as Record<string, unknown>).visibility;

describe('the shading layer (F-475-4)', () => {
  it('is one heatmap of the surface holes, made once under the dots, gone from zoom 7.8', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, ON);
    drawWells(h.gl, WELLS, null, ON);
    expect(h.order.filter((id) => id === SHADE_LAYER)).toHaveLength(1);
    expect(h.order.indexOf(SHADE_LAYER)).toBeLessThan(h.order.indexOf(WELLS_LAYER));
    const layer = h.layers.get(SHADE_LAYER) ?? {};
    expect(layer.type).toBe('heatmap');
    expect(layer.maxzoom).toBe(DETAIL_FULL);
    expect(paint(h, SHADE_LAYER)['heatmap-opacity']).toEqual([
      'interpolate',
      ['linear'],
      ['zoom'],
      DETAIL_GONE,
      1,
      DETAIL_FULL,
      0,
    ]);
    expect(vis(h, SHADE_LAYER)).toBe('visible');
    // One point for each well with a surface hole, coordinates only.
    expect(h.features(SHADE_SOURCE)).toHaveLength(2);
    expect(h.features(SHADE_SOURCE)[0]).toMatchObject({ geometry: { coordinates: [-114, 53] } });
  });

  it('is drawn from the wells whose symbols are on, as the marks; by status from every well (F-514)', () => {
    const h = new FakeHost();
    const fluids = [
      row('o', { statusFluid: 'Crude Oil' }),
      row('g', { statusFluid: 'Gas' }),
      row('u', { statusFluid: null }),
    ];
    const coords = () =>
      (h.features(SHADE_SOURCE) as { geometry: { coordinates: number[] } }[]).length;
    drawWells(h.gl, fluids, null, { ...ON, hiddenSymbols: ['gas', 'unclassified'] });
    expect(coords()).toBe(1);
    drawWells(h.gl, fluids, null, { ...ON, hiddenSymbols: [] });
    expect(coords()).toBe(3);
    drawWells(h.gl, fluids, null, {
      ...ON,
      hiddenSymbols: ['gas', 'unclassified', 'oil'],
    });
    expect(coords()).toBe(0);
    // By status no switch applies: every well.
    drawWells(h.gl, fluids, null, {
      ...ON,
      hiddenSymbols: ['gas'],
      holesLook: { ...DEFAULT_HOLES_LOOK, colour: 'status' },
    });
    expect(coords()).toBe(3);
  });

  it('is hidden and empty with the setting off or no wells, and comes back from memory', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, OFF);
    expect(vis(h, SHADE_LAYER)).toBe('none');
    expect(h.features(SHADE_SOURCE)).toHaveLength(0);
    drawWells(h.gl, WELLS, null, ON);
    expect(vis(h, SHADE_LAYER)).toBe('visible');
    drawWells(h.gl, [], null, ON);
    expect(h.features(SHADE_SOURCE)).toHaveLength(0);
  });

  it('is drawn in the base map’s own ink and never a hit', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, ON, 'light');
    const light = JSON.stringify(paint(h, SHADE_LAYER)['heatmap-color']);
    expect(light).toContain(shadeRgba('light', 0.27));
    drawWells(h.gl, WELLS, null, ON, 'satellite');
    const sat = JSON.stringify(paint(h, SHADE_LAYER)['heatmap-color']);
    expect(sat).toContain(shadeRgba('satellite', 0.27));
    expect(sat).not.toEqual(light);
    expect(WELLS_HIT_LAYERS).not.toContain(SHADE_LAYER);
  });

  it('the marks give way to it, a pending well’s too (F-514); the picked well keeps its own', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, ON);
    expect(paint(h, WELLS_LAYER)['icon-opacity']).toEqual([
      'interpolate',
      ['linear'],
      ['zoom'],
      DETAIL_GONE,
      0,
      DETAIL_FULL,
      1,
    ]);
    drawWells(h.gl, WELLS, 'a', ON);
    const op = JSON.stringify(paint(h, WELLS_LAYER)['icon-opacity']);
    expect(op).not.toContain('licensed');
    expect(op).not.toContain('drilling');
    expect(op).toContain('"a"');
    expect(paint(h, LEGS_SURFACE_SYMBOL)['icon-opacity']).toEqual(
      paint(h, WELLS_LAYER)['icon-opacity'],
    );
    expect(paint(h, LEGS_SURFACE)['circle-opacity']).toEqual(paint(h, WELLS_LAYER)['icon-opacity']);
    drawWells(h.gl, WELLS, 'a', OFF);
    expect(paint(h, WELLS_LAYER)['icon-opacity']).toBe(1);
    expect(paint(h, LEGS_SURFACE)['circle-opacity']).toBe(1);
  });
});

describe('the layers under the wells go under the shading (F-475-4-D1-02)', () => {
  it('whichever comes first, also after a style reload with the wells alone drawn', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, ON);
    expect(wellsAnchor(h.gl)).toBe(SHADE_LAYER);
    drawPipelines(h.gl, []);
    expect(h.order.indexOf(PIPELINES_LAYER)).toBeLessThan(h.order.indexOf(SHADE_LAYER));
    expect(h.order.indexOf(SHADE_LAYER)).toBeLessThan(h.order.indexOf(WELLS_LAYER));
    expect(h.order).not.toContain(LAND_SALES_FILL);
  });
});

describe('one rule for a mark’s paint and its hit (F-475-4-D1-01)', () => {
  it('a mark is hidden up to DETAIL_GONE, itself included, unless picked: a pending well too (F-514)', () => {
    expect(markShown(true, 'a', null, DETAIL_GONE)).toBe(false);
    expect(markShown(true, 'a', null, DETAIL_GONE + 0.01)).toBe(true);
    expect(markShown(true, 'a', 'a', 5)).toBe(true);
    expect(markShown(true, 'a', 'b', 5)).toBe(false);
    expect(markShown(true, undefined, null, 5)).toBe(false);
    expect(markShown(false, 'a', null, 5)).toBe(true);
  });

  const hit = (h: FakeHost, props: Record<string, unknown>) => {
    h.pick.queryRenderedFeatures = (_p, { layers }) =>
      layers.includes(WELLS_LAYER) ? [{ properties: props }] : [];
  };
  const point = { point: { x: 1, y: 1 } };

  it('a faded mark is no hit for a click or the lower layers’ guard, a visible one is', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, ON);
    h.zoom = DETAIL_GONE;
    hit(h, { uwi: 'a', status: 'producing' });
    expect(wellAt(h, point)).toBeNull();
    expect(wellUnder(h, point)).toBe(false);
    h.zoom = DETAIL_GONE + 0.1;
    expect(wellAt(h, point)).toBe('a');
    expect(wellUnder(h, point)).toBe(true);
    // A well not yet drilled is no hit far out either: only the shading shows (F-514).
    h.zoom = 5;
    hit(h, { uwi: 'b', status: 'licensed' });
    expect(wellAt(h, point)).toBeNull();
    expect(wellUnder(h, point)).toBe(false);
    h.zoom = DETAIL_GONE + 0.1;
    expect(wellAt(h, point)).toBe('b');
  });

  it('a bottom hole is no hit at DETAIL_GONE itself, picked or not, with the setting on or off', () => {
    const h = new FakeHost();
    h.pick.queryRenderedFeatures = (_p, { layers }) =>
      layers.includes(WELLS_LAYER)
        ? [{ properties: { uwi: 'a', status: 'producing', role: 'bottom' } }]
        : [];
    for (const display of [ON, OFF]) {
      drawWells(h.gl, WELLS, 'a', display);
      h.zoom = DETAIL_GONE;
      expect(wellAt(h, point)).toBeNull();
      h.zoom = DETAIL_GONE + 0.1;
      expect(wellAt(h, point)).toBe('a');
    }
  });

  it('the picked well’s mark below the zoom is a hit; with the setting off every mark is', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, 'a', ON);
    h.zoom = 5;
    hit(h, { uwi: 'a', status: 'producing' });
    expect(wellAt(h, point)).toBe('a');
    expect(wellUnder(h, point)).toBe(true);
    hit(h, { uwi: 'z', status: 'producing' });
    expect(wellAt(h, point)).toBeNull();
    drawWells(h.gl, WELLS, null, OFF);
    expect(wellAt(h, point)).toBe('z');
  });
});
