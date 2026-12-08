import { describe, expect, it } from 'vitest';

import { FakeHost } from '../pipelines/testHost';
import type { WellRow } from './answer';
import {
  HOVER_BOTTOM,
  HOVER_LINE,
  HOVER_PLANNED,
  HOVER_SURFACE,
  LEGS_BOTTOM,
  LEGS_LINE,
  LEGS_PLANNED,
  LEGS_SURFACE,
  NONE_LIT,
  SHADE_LAYER,
  WELLS_LAYER,
  WELLS_LEGS_SOURCE,
  WELLS_SOURCE,
  drawWells,
  setLit,
} from './mapLayer';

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

const PATH: [number, number][] = [
  [-114, 53],
  [-114.01, 53.01],
];
const WELLS = [
  row('a', { path: PATH, bottom: [-114.01, 53.01] }),
  row('b', { statusClass: 'licensed', plannedBottom: [-114.02, 53.02] }),
  row('c'),
];
const BASE = [LEGS_LINE, LEGS_PLANNED, LEGS_BOTTOM, LEGS_SURFACE];
const LIT = [HOVER_LINE, HOVER_PLANNED, HOVER_BOTTOM, HOVER_SURFACE];
const vis = (h: FakeHost, id: string) =>
  (h.layers.get(id)?.layout as Record<string, unknown> | undefined)?.visibility;
const roles = (h: FakeHost) =>
  (h.features(WELLS_LEGS_SOURCE) as { properties: { role: string } }[]).map(
    (f) => f.properties.role,
  );

describe('the wells on the map, as dots or legs (F-475-3)', () => {
  it('draws dots as before: one mark each, the legs layers made but hidden and empty', () => {
    const h = new FakeHost();
    const made = drawWells(h.gl, WELLS);
    expect(h.features(WELLS_SOURCE)).toHaveLength(3);
    expect(h.features(WELLS_LEGS_SOURCE)).toHaveLength(0);
    expect(vis(h, WELLS_LAYER)).toBe('visible');
    for (const id of BASE) expect(vis(h, id)).toBe('none');
    expect(made).toEqual({ paths: 0, planned: 0, omitted: 0 });
  });

  it('draws legs: the dots layer is hidden, the legs layers shown, the planned line with its status', () => {
    const h = new FakeHost();
    const made = drawWells(h.gl, WELLS, null, {
      holes: true,
      laterals: true,
      planned: true,
      shade: true,
    });
    expect(vis(h, WELLS_LAYER)).toBe('none');
    for (const id of BASE) expect(vis(h, id)).toBe('visible');
    expect(h.features(WELLS_SOURCE)).toHaveLength(0);
    expect(roles(h).sort()).toEqual(['bottom', 'path', 'planned', 'surface', 'surface', 'surface']);
    expect(made).toEqual({ paths: 1, planned: 1, omitted: 0 });
  });

  it('with Planned lines off, a planned well keeps its dot', () => {
    const h = new FakeHost();
    const made = drawWells(h.gl, WELLS, null, {
      holes: true,
      laterals: true,
      planned: false,
      shade: true,
    });
    expect(roles(h)).not.toContain('planned');
    expect(roles(h).filter((r) => r === 'surface')).toHaveLength(3);
    expect(made.planned).toBe(0);
  });

  it('Surface holes and Laterals switch their own layers: four ways (F-502-2a)', () => {
    const d = (holes: boolean, laterals: boolean) => ({
      holes,
      laterals,
      planned: true,
      shade: true,
    });
    const h = new FakeHost();
    // Laterals alone: lines and bottom holes, no surface hole drawn in either way.
    drawWells(h.gl, WELLS, null, d(false, true));
    expect(vis(h, WELLS_LAYER)).toBe('none');
    expect(vis(h, LEGS_SURFACE)).toBe('none');
    for (const id of [LEGS_LINE, LEGS_PLANNED, LEGS_BOTTOM]) expect(vis(h, id)).toBe('visible');
    expect(h.features(WELLS_SOURCE)).toHaveLength(0);
    // Neither: nothing of the marks or the legs, the leg data empty.
    drawWells(h.gl, WELLS, null, d(false, false));
    expect(vis(h, WELLS_LAYER)).toBe('none');
    for (const id of BASE) expect(vis(h, id)).toBe('none');
    expect(h.features(WELLS_SOURCE)).toHaveLength(0);
    expect(h.features(WELLS_LEGS_SOURCE)).toHaveLength(0);
    // The shading follows its own setting, whatever else is off.
    expect(vis(h, SHADE_LAYER)).toBe('visible');
    // Surface holes alone: the marks, as before.
    drawWells(h.gl, WELLS, null, d(true, false));
    expect(vis(h, WELLS_LAYER)).toBe('visible');
    expect(h.features(WELLS_SOURCE)).toHaveLength(3);
    // Both: the legs with their surface circles.
    drawWells(h.gl, WELLS, null, d(true, true));
    expect(vis(h, WELLS_LAYER)).toBe('none');
    for (const id of BASE) expect(vis(h, id)).toBe('visible');
  });

  it('a lateral under the pointer never brings back a surface hole switched off (F-502-2a-D1-01)', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { holes: false, laterals: true, planned: true, shade: true });
    setLit(h.gl, 'b');
    expect(h.layers.get(HOVER_LINE)?.filter).not.toEqual(NONE_LIT);
    expect(vis(h, HOVER_LINE)).not.toBe('none');
    expect(vis(h, HOVER_SURFACE)).toBe('none');
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    expect(vis(h, HOVER_SURFACE)).toBe('visible');
  });

  it('every layer is made on the first draw, the dots first, the lit leg last', () => {
    const h = new FakeHost();
    drawWells(h.gl, []);
    expect(h.order).toEqual([SHADE_LAYER, WELLS_LAYER, ...BASE, ...LIT]);
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    expect(h.order).toHaveLength(10);
  });

  it('a change of way draws from the wells given, with no second layer or source', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    drawWells(h.gl, WELLS, null, { holes: true, laterals: false, planned: true, shade: true });
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    expect(h.order).toHaveLength(10);
    expect(h.sources.size).toBe(3);
    expect(vis(h, WELLS_LAYER)).toBe('none');
  });

  it('an empty list clears both ways', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    drawWells(h.gl, [], null, { holes: true, laterals: true, planned: true, shade: true });
    expect(h.features(WELLS_LEGS_SOURCE)).toHaveLength(0);
  });

  it('the lines are drawn from zoom 7.3 and the lit leg from zoom 8, never as a hit', () => {
    const h = new FakeHost();
    drawWells(h.gl, []);
    expect(h.layers.get(LEGS_LINE)?.minzoom).toBe(7.3);
    expect(h.layers.get(LEGS_PLANNED)?.minzoom).toBe(7.3);
    for (const id of [HOVER_LINE, HOVER_PLANNED, HOVER_BOTTOM, HOVER_SURFACE])
      expect(h.layers.get(id)?.minzoom).toBe(8);
    expect(
      (h.layers.get(LEGS_PLANNED)?.paint as Record<string, unknown>)['line-dasharray'],
    ).toEqual([2, 2]);
    expect(
      (h.layers.get(HOVER_PLANNED)?.paint as Record<string, unknown>)['line-dasharray'],
    ).toEqual([2, 2]);
  });

  it('every redraw clears the lit leg: a hit is of the last render only (D1-03)', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    setLit(h.gl, 'a');
    expect(h.layers.get(HOVER_LINE)?.filter).not.toEqual(NONE_LIT);
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: false, shade: true });
    for (const id of LIT) expect(h.layers.get(id)?.filter).toEqual(NONE_LIT);
  });

  it('setLit before anything is drawn does nothing, and lights one well’s roles apart', () => {
    const h = new FakeHost();
    setLit(h.gl, 'a');
    expect(h.layers.size).toBe(0);
    drawWells(h.gl, WELLS);
    setLit(h.gl, 'a');
    expect(h.layers.get(HOVER_BOTTOM)?.filter).toEqual([
      'all',
      ['==', ['get', 'role'], 'bottom'],
      ['==', ['get', 'uwi'], 'a'],
    ]);
    expect(h.layers.get(HOVER_SURFACE)?.filter).toEqual([
      'all',
      ['==', ['get', 'role'], 'surface'],
      ['==', ['get', 'uwi'], 'a'],
    ]);
  });

  it('draws again after a change of map type, in the way chosen, asking for nothing', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    h.restyle();
    expect(h.order).toEqual([]);
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    expect(h.order).toHaveLength(10);
    expect(roles(h)).toContain('path');
  });

  it('the picked well is drawn larger in both ways', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, 'a', { holes: true, laterals: true, planned: true, shade: true });
    const radius = (h.layers.get(LEGS_SURFACE)?.paint as Record<string, unknown>)['circle-radius'];
    expect(JSON.stringify(radius)).toContain('"a"');
    expect(
      JSON.stringify((h.layers.get(LEGS_LINE)?.paint as Record<string, unknown>)['line-width']),
    ).toContain('"a"');
  });
});
