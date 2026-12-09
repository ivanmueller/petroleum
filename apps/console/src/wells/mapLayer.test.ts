import { describe, expect, it } from 'vitest';

import { FakeHost } from '../pipelines/testHost';
import type { WellRow } from './answer';
import {
  HOVER_BOTTOM,
  HOVER_LINE,
  HOVER_PLANNED,
  HOVER_SURFACE,
  LABELS_FROM,
  LEGS_BOTTOM,
  LEGS_BOTTOM_SYMBOL,
  LEGS_LINE,
  LEGS_PLANNED,
  LEGS_LINE_LABELS,
  LEGS_SURFACE,
  LEGS_SURFACE_LABELS,
  LEGS_SURFACE_SYMBOL,
  NONE_LIT,
  PICKED_LINE_LABELS,
  SHADE_LAYER,
  WELLS_HIT_LAYERS,
  WELLS_LABELS,
  WELLS_LABEL_LAYERS,
  WELLS_LAYER,
  WELLS_LEGS_SOURCE,
  WELLS_SOURCE,
  drawWells,
  paintLook,
  setLit,
  type WellsDisplay,
} from './mapLayer';
import { DEFAULT_HOLES_LOOK, DEFAULT_LATERALS_LOOK, type WellLabel } from './look';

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
/** Every layer of the legs, in the order they are made (F-512: each symbol over its circle's). */
const LEG_LAYERS = [
  LEGS_LINE,
  LEGS_PLANNED,
  LEGS_BOTTOM,
  LEGS_BOTTOM_SYMBOL,
  LEGS_SURFACE,
  LEGS_SURFACE_SYMBOL,
];
/** The surface holes by status and the bottom holes on: the circles' way, before F-512's symbols. */
const BY_STATUS: Partial<WellsDisplay> = {
  holesLook: { ...DEFAULT_HOLES_LOOK, colour: 'status' },
  bottoms: true,
};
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
      ...BY_STATUS,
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
      ...BY_STATUS,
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

  it('every layer is made on the first draw, the dots first, the lit leg then the labels last (F-502-2c-D1-02)', () => {
    const h = new FakeHost();
    drawWells(h.gl, []);
    expect(h.order).toEqual([
      SHADE_LAYER,
      WELLS_LAYER,
      ...LEG_LAYERS,
      ...LIT,
      ...WELLS_LABEL_LAYERS,
    ]);
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    expect(h.order).toHaveLength(16);
  });

  it('a change of way draws from the wells given, with no second layer or source', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    drawWells(h.gl, WELLS, null, { holes: true, laterals: false, planned: true, shade: true });
    drawWells(h.gl, WELLS, null, { holes: true, laterals: true, planned: true, shade: true });
    expect(h.order).toHaveLength(16);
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
    expect(h.order).toHaveLength(16);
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

describe('the labels (F-502-2c)', () => {
  const NAMED = [
    row('a', {
      wellName: 'MADE UP 1',
      licensee: 'Example Ltd.',
      path: PATH,
      bottom: [-114.01, 53.01],
    }),
    row('b', { statusClass: 'licensed', plannedBottom: [-114.02, 53.02] }),
  ];
  const LINES = ['any', ['==', ['get', 'role'], 'path'], ['==', ['get', 'role'], 'planned']];
  const lay = (h: FakeHost, id: string) =>
    h.layers.get(id)?.layout as Record<string, unknown> | undefined;
  const display = (
    laterals: boolean,
    holes: WellLabel,
    lat: WellLabel,
    on = true,
  ): WellsDisplay => ({
    holes: on,
    laterals,
    planned: true,
    shade: true,
    holesLook: { ...DEFAULT_HOLES_LOOK, label: holes },
    lateralsLook: { ...DEFAULT_LATERALS_LOOK, label: lat },
  });

  it('draws none by default: the three layers made and hidden', () => {
    const h = new FakeHost();
    drawWells(h.gl, NAMED);
    drawWells(h.gl, NAMED, null, { holes: true, laterals: true, planned: true, shade: true });
    for (const id of WELLS_LABEL_LAYERS) expect(vis(h, id)).toBe('none');
  });

  it('the marks carry their symbol and the label’s fields exactly, a missing one left out; the shading none', () => {
    const h = new FakeHost();
    drawWells(h.gl, NAMED);
    const props = (h.features(WELLS_SOURCE) as { properties: Record<string, unknown> }[]).map(
      (f) => f.properties,
    );
    expect(props[0]).toEqual({
      uwi: 'a',
      status: 'producing',
      // No fluid given: the symbol is Not classified (F-510-3a), never guessed.
      symbol: 'unclassified',
      lic: 'Xa',
      name: 'MADE UP 1',
      op: 'Example Ltd.',
    });
    expect(props[1]).toEqual({ uwi: 'b', status: 'licensed', symbol: 'unclassified', lic: 'Xb' });
    expect(
      (h.features('wells-shade') as { properties: Record<string, unknown> }[])[0]?.properties,
    ).toEqual({ uwi: 'a', status: 'producing' });
  });

  it('shows each label beside what is drawn: the marks, else the circles, and along the legs', () => {
    const h = new FakeHost();
    drawWells(h.gl, NAMED, null, display(false, 'name', 'uwi'));
    expect(vis(h, WELLS_LABELS)).toBe('visible');
    expect(vis(h, LEGS_SURFACE_LABELS)).toBe('none');
    expect(vis(h, LEGS_LINE_LABELS)).toBe('none');
    expect(lay(h, WELLS_LABELS)?.['text-field']).toEqual(['coalesce', ['get', 'name'], '']);
    drawWells(h.gl, NAMED, null, display(true, 'operator', 'licence'));
    expect(vis(h, WELLS_LABELS)).toBe('none');
    expect(vis(h, LEGS_SURFACE_LABELS)).toBe('visible');
    expect(vis(h, LEGS_LINE_LABELS)).toBe('visible');
    expect(lay(h, LEGS_SURFACE_LABELS)?.['text-field']).toEqual(['coalesce', ['get', 'op'], '']);
    expect(lay(h, LEGS_LINE_LABELS)?.['text-field']).toEqual(['coalesce', ['get', 'lic'], '']);
    expect(lay(h, LEGS_LINE_LABELS)?.['symbol-placement']).toBe('line');
    expect(h.layers.get(LEGS_LINE_LABELS)?.filter).toEqual(LINES);
    // The surface holes switched off: their labels go, the laterals' stay.
    drawWells(h.gl, NAMED, null, display(true, 'uwi', 'uwi', false));
    expect(vis(h, LEGS_SURFACE_LABELS)).toBe('none');
    expect(vis(h, WELLS_LABELS)).toBe('none');
    expect(vis(h, LEGS_LINE_LABELS)).toBe('visible');
    // None hides a section's labels; the laterals off hide theirs.
    drawWells(h.gl, NAMED, null, display(true, 'none', 'uwi'));
    expect(vis(h, LEGS_SURFACE_LABELS)).toBe('none');
    drawWells(h.gl, NAMED, null, display(false, 'uwi', 'uwi'));
    expect(vis(h, LEGS_LINE_LABELS)).toBe('none');
    expect(lay(h, WELLS_LABELS)?.['text-field']).toEqual(['coalesce', ['get', 'uwi'], '']);
  });

  it('a label from zoom 7.8 only, never a hit, over every other layer of the wells', () => {
    const h = new FakeHost();
    drawWells(h.gl, NAMED);
    expect(LABELS_FROM).toBe(7.8);
    for (const id of WELLS_LABEL_LAYERS) {
      expect(h.layers.get(id)?.minzoom).toBe(LABELS_FROM);
      expect(WELLS_HIT_LAYERS).not.toContain(id);
    }
    expect(h.order.slice(-4)).toEqual([...WELLS_LABEL_LAYERS]);
  });

  it('a change of label alone sets no data; the picked well’s label is placed first (D1-01)', () => {
    const h = new FakeHost();
    drawWells(h.gl, NAMED, null, display(true, 'none', 'none'));
    const data = h.sources.get(WELLS_LEGS_SOURCE);
    paintLook(h.gl, display(true, 'name', 'uwi'), 'a');
    expect(h.sources.get(WELLS_LEGS_SOURCE)).toBe(data);
    expect(vis(h, LEGS_SURFACE_LABELS)).toBe('visible');
    const key = ['case', ['==', ['get', 'uwi'], 'a'], 0, 1];
    for (const id of WELLS_LABEL_LAYERS) expect(lay(h, id)?.['symbol-sort-key']).toEqual(key);
    paintLook(h.gl, display(true, 'name', 'uwi'), null);
    for (const id of WELLS_LABEL_LAYERS) expect(lay(h, id)?.['symbol-sort-key']).toBe(1);
    // The surface holes' labels are above the other laterals', so placed before them in a
    // collision; the picked well's lateral label, in its own layer, is above them all (R1-01).
    const at = (id: string) => h.order.indexOf(id);
    expect(at(LEGS_SURFACE_LABELS)).toBeGreaterThan(at(LEGS_LINE_LABELS));
    expect(at(WELLS_LABELS)).toBeGreaterThan(at(LEGS_LINE_LABELS));
    expect(at(PICKED_LINE_LABELS)).toBe(h.order.length - 1);
  });

  it('the picked well’s lateral label has a layer of its own, over the surface holes’ (F-502-2c-D1-01, R1-01)', () => {
    const h = new FakeHost();
    drawWells(h.gl, NAMED, null, display(true, 'name', 'uwi'));
    // None picked: the picked layer lets nothing through, the other takes every line.
    expect(h.layers.get(PICKED_LINE_LABELS)?.filter).toEqual(NONE_LIT);
    expect(h.layers.get(LEGS_LINE_LABELS)?.filter).toEqual(LINES);
    drawWells(h.gl, NAMED, 'a', display(true, 'name', 'uwi'));
    expect(h.layers.get(PICKED_LINE_LABELS)?.filter).toEqual([
      'all',
      LINES,
      ['==', ['get', 'uwi'], 'a'],
    ]);
    expect(h.layers.get(LEGS_LINE_LABELS)?.filter).toEqual([
      'all',
      LINES,
      ['!=', ['get', 'uwi'], 'a'],
    ]);
    expect(vis(h, PICKED_LINE_LABELS)).toBe('visible');
    expect(lay(h, PICKED_LINE_LABELS)?.['text-field']).toEqual(['coalesce', ['get', 'uwi'], '']);
    expect(lay(h, PICKED_LINE_LABELS)?.['symbol-placement']).toBe('line');
    // It follows the laterals' switch and their label, as the other layer does.
    drawWells(h.gl, NAMED, 'a', display(false, 'name', 'uwi'));
    expect(vis(h, PICKED_LINE_LABELS)).toBe('none');
    drawWells(h.gl, NAMED, 'a', display(true, 'name', 'none'));
    expect(vis(h, PICKED_LINE_LABELS)).toBe('none');
  });

  it('draws them again after a change of map type', () => {
    const h = new FakeHost();
    drawWells(h.gl, NAMED, null, display(true, 'uwi', 'uwi'));
    h.restyle();
    drawWells(h.gl, NAMED, null, display(true, 'uwi', 'uwi'));
    expect(vis(h, LEGS_LINE_LABELS)).toBe('visible');
  });
});
