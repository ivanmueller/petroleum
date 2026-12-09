import { ST37_STATUS_CLASSES } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import { FakeHost } from '../pipelines/testHost';
import { LAYER_SWATCHES, WELL_STATUS_COLOURS } from '../styles/tokens';
import type { WellRow } from './answer';
import {
  DEFAULT_HOLES_LOOK,
  DEFAULT_LATERALS_LOOK,
  HOLE_COLOURS,
  HOLE_SIZES,
  LABELS,
  LATERAL_COLOURS,
  LINE_WIDTHS,
  SYMBOL_SIZES,
  clampLook,
  sizeRange,
  sameLook,
  type Look,
} from './look';
import {
  LEGS_BOTTOM,
  LEGS_LINE,
  LEGS_PLANNED,
  LEGS_SURFACE,
  MARK_DISC,
  PICKED_SIZE,
  WELLS_LAYER,
  WELLS_LEGS_SOURCE,
  WELLS_SOURCE,
  LABEL_OFFSET,
  WELLS_LABELS,
  drawWells,
  hiddenNow,
  labelOffset,
  paintLook,
  sameWays,
  type WellsDisplay,
} from './mapLayer';
import { HALO_WIDTH, SYMBOL_EXTENT, SYMBOL_IDS, symbolImageId } from './symbolMarks';
import { MARK_PIXEL_RATIO, MARK_SIZE, drawMark, markImageId } from './marks';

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
const WELLS = [
  row('a', {
    path: [
      [-114, 53],
      [-114.01, 53.01],
    ],
    bottom: [-114.01, 53.01],
  }),
  row('b', { statusClass: 'licensed', plannedBottom: [-114.02, 53.02] }),
];

const paint = (h: FakeHost, id: string) => h.layers.get(id)?.paint as Record<string, unknown>;
const layout = (h: FakeHost, id: string) => h.layers.get(id)?.layout as Record<string, unknown>;
const ONE: Look = {
  colour: 'one',
  one: 'orange',
  size: 6,
  auto: true,
  opacity: 100,
  label: 'none',
};
const STATUS: Look = { ...ONE, colour: 'status', one: 'blue' };
const BASE: WellsDisplay = { holes: true, laterals: false, planned: true, shade: false };

/** Every ['zoom'] in an expression, with whether it is the input of a top-level interpolation. */
function zooms(v: unknown, top = true): boolean[] {
  if (!Array.isArray(v)) return [];
  if (v.length === 1 && v[0] === 'zoom') return [top];
  const own = v[0] === 'interpolate' || v[0] === 'step';
  return v.flatMap((x, i) => zooms(x, top && own && i === 2));
}

describe('a look (F-502-2b)', () => {
  it('clampLook keeps the size whole and in its range, the opacity on its steps, the swatch one of seven', () => {
    expect(
      clampLook({ ...DEFAULT_HOLES_LOOK, size: 40 }, HOLE_SIZES, DEFAULT_HOLES_LOOK).size,
    ).toBe(14);
    expect(clampLook({ ...DEFAULT_HOLES_LOOK, size: 0 }, HOLE_SIZES, DEFAULT_HOLES_LOOK).size).toBe(
      3,
    );
    expect(
      clampLook({ ...DEFAULT_LATERALS_LOOK, size: 2.6 }, LINE_WIDTHS, DEFAULT_LATERALS_LOOK).size,
    ).toBe(3);
    expect(
      clampLook({ ...DEFAULT_HOLES_LOOK, size: Number.NaN }, HOLE_SIZES, DEFAULT_HOLES_LOOK).size,
    ).toBe(DEFAULT_HOLES_LOOK.size);
    const op = (n: number) =>
      clampLook({ ...DEFAULT_HOLES_LOOK, opacity: n }, HOLE_SIZES, DEFAULT_HOLES_LOOK).opacity;
    expect([op(0), op(43), op(101), op(Number.POSITIVE_INFINITY)]).toEqual([10, 45, 100, 100]);
    const bad = { ...DEFAULT_HOLES_LOOK, one: 'green' } as unknown as Look;
    expect(clampLook(bad, HOLE_SIZES, DEFAULT_HOLES_LOOK).one).toBe('blue');
  });

  it('no swatch is a status colour (F-502-2b-D1-02: Magenta in Green’s place)', () => {
    const status = new Set(Object.values(WELL_STATUS_COLOURS).map((c) => c.toLowerCase()));
    for (const s of Object.values(LAYER_SWATCHES))
      expect(status.has(s.colour.toLowerCase())).toBe(false);
    // Black, the laterals' default, is no status colour either (F-512).
    expect(Object.values(LAYER_SWATCHES).map((s) => s.name)).toEqual([
      'Black',
      'Blue',
      'Orange',
      'Magenta',
      'Purple',
      'Ochre',
      'Teal',
      'Graphite',
    ]);
  });

  it('a mark in one colour keeps its status’s shape, coloured; by default it is its status’s', () => {
    const at = (img: { data: Uint8ClampedArray }, x: number, y: number) => {
      const i = (y * MARK_SIZE * MARK_PIXEL_RATIO + x) * 4;
      return Array.from(img.data.slice(i, i + 4));
    };
    const centre = MARK_SIZE; // the middle pixel at twice the size
    expect(drawMark('producing').data).toEqual(
      drawMark('producing', WELL_STATUS_COLOURS.producing).data,
    );
    expect(at(drawMark('producing', '#C2378A'), centre, centre)).toEqual([194, 55, 138, 255]);
    // A licensed well's ring is open: its middle stays white in any colour.
    expect(at(drawMark('licensed', '#C2378A'), centre, centre)).toEqual([255, 255, 255, 255]);
    expect(markImageId('licensed', 'teal')).toBe('well-licensed-teal');
    expect(markImageId('licensed')).toBe('well-licensed');
  });
});

describe('the wells drawn with a look (F-502-2b)', () => {
  it('by default the symbols at their size, fully opaque; by Status the status marks (F-510-3b)', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, BASE);
    expect(layout(h, WELLS_LAYER)['icon-size']).toBe(1);
    expect(JSON.stringify(layout(h, WELLS_LAYER)['icon-image'])).toContain(
      '"well-symbol-oil-light"',
    );
    expect(paint(h, WELLS_LAYER)['icon-opacity']).toBe(1);
    drawWells(h.gl, WELLS, null, { ...BASE, holesLook: STATUS });
    expect(JSON.stringify(layout(h, WELLS_LAYER)['icon-image'])).toContain('"well-producing"');
  });

  it('One colour sets the swatch on every layer of its section, and its marks are added once, again after a change of map type', () => {
    const h = new FakeHost();
    const images = new Set<string>();
    h.gl.hasImage = (id) => images.has(id);
    h.gl.addImage = (id) => images.add(id);
    const display = {
      ...BASE,
      laterals: true,
      holesLook: ONE,
      lateralsLook: { ...ONE, one: 'teal' as const },
    };
    drawWells(h.gl, WELLS, null, display);
    for (const s of ST37_STATUS_CLASSES) expect(images.has(markImageId(s, 'orange'))).toBe(true);
    expect(JSON.stringify(layout(h, WELLS_LAYER)['icon-image'])).toContain(
      '"well-producing-orange"',
    );
    expect(paint(h, LEGS_SURFACE)['circle-color']).toBe(LAYER_SWATCHES.orange.colour);
    for (const id of [LEGS_LINE, LEGS_PLANNED])
      expect(paint(h, id)['line-color']).toBe(LAYER_SWATCHES.teal.colour);
    expect(paint(h, LEGS_BOTTOM)['circle-color']).toBe(LAYER_SWATCHES.teal.colour);
    images.clear();
    h.restyle();
    drawWells(h.gl, WELLS, null, display);
    expect(images.has(markImageId('abandoned', 'orange'))).toBe(true);
    // Back to Status: the status match on every layer again.
    drawWells(h.gl, WELLS, null, {
      ...display,
      holesLook: STATUS,
      lateralsLook: { ...DEFAULT_LATERALS_LOOK, colour: 'status' },
    });
    expect(Array.isArray(paint(h, LEGS_SURFACE)['circle-color'])).toBe(true);
    expect(Array.isArray(paint(h, LEGS_LINE)['line-color'])).toBe(true);
  });

  it('a fixed size is the mark’s outside width either way, the picked well 1.6 times (F-502-2b-D1-04)', () => {
    const h = new FakeHost();
    const look: Look = { ...STATUS, auto: false, size: 3 };
    drawWells(h.gl, WELLS, 'a', { ...BASE, holesLook: look });
    expect(layout(h, WELLS_LAYER)['icon-size']).toEqual([
      'case',
      ['==', ['get', 'uwi'], 'a'],
      (3 / MARK_DISC) * PICKED_SIZE,
      3 / MARK_DISC,
    ]);
    drawWells(h.gl, WELLS, null, { ...BASE, laterals: true, holesLook: look });
    const r = paint(h, LEGS_SURFACE)['circle-radius'] as number;
    const edge = paint(h, LEGS_SURFACE)['circle-stroke-width'] as number;
    // The circle's edge is drawn outside its radius: the outside width is the size.
    expect(2 * (r + edge)).toBeCloseTo(3);
    // The colour keeps most of the width at the smallest size (F-502-2b-R1-02).
    expect(2 * r).toBeGreaterThanOrEqual(2);
  });

  it('a fixed line width is the lines’ width, Auto the ramp', () => {
    const h = new FakeHost();
    const lat: Look = { ...DEFAULT_LATERALS_LOOK, auto: false, size: 4 };
    drawWells(h.gl, WELLS, null, { ...BASE, laterals: true, lateralsLook: lat });
    expect(paint(h, LEGS_LINE)['line-width']).toBe(4);
    expect(paint(h, LEGS_PLANNED)['line-width']).toBe(4);
    drawWells(h.gl, WELLS, null, { ...BASE, laterals: true });
    expect((paint(h, LEGS_LINE)['line-width'] as unknown[])[0]).toBe('interpolate');
  });

  it('the opacity multiplies every stop, never wraps the zoom; the picked well stays opaque', () => {
    const h = new FakeHost();
    const half = (l: Look): Look => ({ ...l, opacity: 50 });
    for (const shade of [false, true]) {
      drawWells(h.gl, WELLS, 'a', {
        ...BASE,
        shade,
        laterals: true,
        holesLook: half(DEFAULT_HOLES_LOOK),
        lateralsLook: half(DEFAULT_LATERALS_LOOK),
      });
      for (const [id, name] of [
        [WELLS_LAYER, 'icon-opacity'],
        [LEGS_SURFACE, 'circle-opacity'],
        [LEGS_LINE, 'line-opacity'],
        [LEGS_PLANNED, 'line-opacity'],
        [LEGS_BOTTOM, 'circle-opacity'],
      ] as const) {
        const v = paint(h, id)[name];
        expect(zooms(v).every(Boolean)).toBe(true);
        const text = JSON.stringify(v);
        // Halved: the lines' 0.9 to 0.45, every other stop's 1 to 0.5.
        expect(text).toContain(id === LEGS_LINE ? '0.45' : '0.5');
        // The picked well at its full opacity.
        expect(text).toContain('["==",["get","uwi"],"a"]');
      }
    }
    // Every paint and layout value set on the wells' layers takes the zoom only at the top.
    for (const l of h.layers.values())
      for (const part of [l.paint, l.layout] as (Record<string, unknown> | undefined)[])
        for (const v of Object.values(part ?? {})) expect(zooms(v).every(Boolean)).toBe(true);
  });

  it('paintLook sets the look and no data, and before a first draw does nothing', () => {
    const h = new FakeHost();
    paintLook(h.gl, { ...BASE, holesLook: ONE }, null);
    expect(h.layers.size).toBe(0);
    drawWells(h.gl, WELLS, null, BASE);
    const before = [h.sources.get(WELLS_SOURCE), h.sources.get(WELLS_LEGS_SOURCE)];
    paintLook(h.gl, { ...BASE, holesLook: ONE }, null);
    expect([h.sources.get(WELLS_SOURCE), h.sources.get(WELLS_LEGS_SOURCE)]).toEqual(before);
    expect(paint(h, LEGS_SURFACE)['circle-color']).toBe(LAYER_SWATCHES.orange.colour);
  });
});

describe('the label (F-502-2c)', () => {
  it('starts at None in both sections and keeps each of the five', () => {
    expect(DEFAULT_HOLES_LOOK.label).toBe('none');
    expect(DEFAULT_LATERALS_LOOK.label).toBe('none');
    expect(LABELS.map((l) => l.name)).toEqual(['None', 'UWI', 'Licence', 'Well name', 'Operator']);
    for (const { key } of LABELS)
      expect(clampLook({ ...ONE, label: key }, HOLE_SIZES, DEFAULT_HOLES_LOOK).label).toBe(key);
  });

  it('a label not among them takes the default’s; a changed label is another look', () => {
    const odd = { ...ONE, label: 'spud' } as unknown as Look;
    expect(clampLook(odd, HOLE_SIZES, DEFAULT_HOLES_LOOK).label).toBe('none');
    expect(sameLook(ONE, { ...ONE, label: 'uwi' })).toBe(false);
    expect(sameLook(ONE, { ...ONE })).toBe(true);
  });
});

describe('the Symbol look (F-510-3b)', () => {
  const FLUID = [
    row('o', { statusFluid: 'Crude Oil' }),
    row('g', { statusFluid: 'Gas', statusClass: 'suspended' }),
    row('u', { statusFluid: null }),
  ];
  const props = (h: FakeHost) =>
    (h.features(WELLS_SOURCE) as { properties: Record<string, unknown> }[]).map(
      (f) => f.properties,
    );

  it('is the surface holes’ default; a lateral cannot take it', () => {
    expect(DEFAULT_HOLES_LOOK.colour).toBe('symbol');
    // The laterals are one colour, Black, by default (F-512).
    expect(DEFAULT_LATERALS_LOOK.colour).toBe('one');
    expect(DEFAULT_LATERALS_LOOK.one).toBe('black');
    expect(HOLE_COLOURS).toContain('symbol');
    expect(LATERAL_COLOURS).not.toContain('symbol');
    const asked: Look = { ...DEFAULT_LATERALS_LOOK, colour: 'symbol' };
    expect(clampLook(asked, LINE_WIDTHS, DEFAULT_LATERALS_LOOK).colour).toBe('one');
    expect(clampLook(asked, HOLE_SIZES, DEFAULT_HOLES_LOOK, HOLE_COLOURS).colour).toBe('symbol');
    // A symbol has its own size range; Status and One colour keep the section's (F-510-3b-D1-02).
    expect(sizeRange(DEFAULT_HOLES_LOOK, HOLE_SIZES)).toBe(SYMBOL_SIZES);
    expect(sizeRange(STATUS, HOLE_SIZES)).toBe(HOLE_SIZES);
    const small = { ...DEFAULT_HOLES_LOOK, auto: false, size: 3 };
    expect(
      clampLook(small, sizeRange(small, HOLE_SIZES), DEFAULT_HOLES_LOOK, HOLE_COLOURS).size,
    ).toBe(SYMBOL_SIZES.min);
    const odd = { ...DEFAULT_HOLES_LOOK, colour: 'odd' } as unknown as Look;
    expect(clampLook(odd, HOLE_SIZES, DEFAULT_HOLES_LOOK, HOLE_COLOURS).colour).toBe('symbol');
  });

  it('each mark is its well’s symbol, inked for the base map; the images added once a map type', () => {
    const h = new FakeHost();
    const images = new Set<string>();
    h.gl.hasImage = (id) => images.has(id);
    h.gl.addImage = (id) => images.add(id);
    drawWells(h.gl, FLUID, null, BASE);
    expect(props(h).map((p) => p.symbol)).toEqual(['oil', 'gas-suspended', 'unclassified']);
    for (const id of SYMBOL_IDS) expect(images.has(symbolImageId(id, 'light'))).toBe(true);
    expect(images.has(symbolImageId('oil', 'satellite'))).toBe(false);
    const image = JSON.stringify(layout(h, WELLS_LAYER)['icon-image']);
    expect(image).toContain('["get","symbol"]');
    expect(image).toContain('"well-symbol-gas-suspended-light"');
    // On Satellite, the white ink.
    images.clear();
    h.restyle();
    drawWells(h.gl, FLUID, null, BASE, 'satellite');
    for (const id of SYMBOL_IDS) expect(images.has(symbolImageId(id, 'satellite'))).toBe(true);
    expect(JSON.stringify(layout(h, WELLS_LAYER)['icon-image'])).toContain(
      '"well-symbol-oil-satellite"',
    );
    // A paint of the look alone keeps the base map's ink.
    paintLook(h.gl, BASE, null, 'satellite');
    expect(JSON.stringify(layout(h, WELLS_LAYER)['icon-image'])).toContain(
      '"well-symbol-oil-satellite"',
    );
  });

  it('a fixed size is the symbol’s widest ink; with the laterals on, the surface hole’s dot is by status', () => {
    const h = new FakeHost();
    const look: Look = { ...DEFAULT_HOLES_LOOK, auto: false, size: 16 };
    drawWells(h.gl, FLUID, null, { ...BASE, holesLook: look });
    expect(layout(h, WELLS_LAYER)['icon-size']).toBe(16 / SYMBOL_EXTENT);
    // Never below the symbols' own least size, whatever the look holds (F-510-3b-D1-02).
    drawWells(h.gl, FLUID, null, { ...BASE, holesLook: { ...look, size: 3 } });
    expect(layout(h, WELLS_LAYER)['icon-size']).toBe(SYMBOL_SIZES.min / SYMBOL_EXTENT);
    drawWells(h.gl, FLUID, null, { ...BASE, laterals: true });
    const colour = paint(h, LEGS_SURFACE)['circle-color'];
    expect(Array.isArray(colour) && colour[0] === 'match').toBe(true);
    expect(JSON.stringify(colour)).toContain(WELL_STATUS_COLOURS.producing);
  });

  it('a symbol switched off leaves its wells out of the marks; only while the symbols are drawn', () => {
    const h = new FakeHost();
    const off: WellsDisplay = { ...BASE, hiddenSymbols: ['oil', 'unclassified'] };
    drawWells(h.gl, FLUID, null, off);
    expect(props(h).map((p) => p.uwi)).toEqual(['g']);
    expect([...hiddenNow(off)]).toEqual(['oil', 'unclassified']);
    // The picked well too: the map shows what the legend counts (F-510-3b-R1-01).
    drawWells(h.gl, FLUID, 'o', off);
    expect(props(h).map((p) => p.uwi)).toEqual(['g']);
    // By Status the switches do not apply; with the laterals on they still do (F-512).
    const byStatus = { ...off, holesLook: STATUS };
    drawWells(h.gl, FLUID, null, byStatus);
    expect(props(h).map((p) => p.uwi)).toEqual(['o', 'g', 'u']);
    expect(hiddenNow(byStatus).size).toBe(0);
    expect([...hiddenNow({ ...off, laterals: true })]).toEqual(['oil', 'unclassified']);
    // With the surface holes off too: their laterals stay off (F-512-R1-01).
    expect([...hiddenNow({ ...off, holes: false })]).toEqual(['oil', 'unclassified']);
    // A switch redraws the wells; under Status it changes nothing drawn.
    expect(sameWays(BASE, off)).toBe(false);
    expect(sameWays({ ...BASE, holesLook: STATUS }, byStatus)).toBe(true);
    expect(sameWays(off, { ...off, hiddenSymbols: ['unclassified', 'oil'] })).toBe(true);
    // Symbol to Status and back with Oil off, the map not moved (F-510-3b-D1-01): each is a redraw,
    // and the marks follow.
    expect(sameWays(off, byStatus)).toBe(false);
    expect(sameWays(byStatus, off)).toBe(false);
    drawWells(h.gl, FLUID, null, off);
    expect(props(h).map((p) => p.uwi)).toEqual(['g']);
  });

  it('a surface hole’s label stands clear of its symbol, the picked one’s at the largest size too (F-510-3b-R2-01)', () => {
    const h = new FakeHost();
    const big: Look = { ...DEFAULT_HOLES_LOOK, auto: false, size: SYMBOL_SIZES.max, label: 'uwi' };
    drawWells(h.gl, FLUID, 'g', { ...BASE, holesLook: big });
    const offset = layout(h, WELLS_LABELS)['text-radial-offset'];
    expect(offset).toEqual(labelOffset(big, 'g'));
    const [, , picked, normal] = offset as [string, unknown, number, number];
    // The label's near edge (in 11 px ems) lies beyond the symbol's half width and halo.
    const half = (k: number) =>
      (SYMBOL_EXTENT / 2 + HALO_WIDTH) * (SYMBOL_SIZES.max / SYMBOL_EXTENT) * k;
    expect(picked * 11).toBeGreaterThan(half(PICKED_SIZE));
    expect(normal * 11).toBeGreaterThan(half(1));
    // Auto, nothing picked: clear of the 18 px symbol, never nearer than before.
    expect((labelOffset(DEFAULT_HOLES_LOOK, null) as number) * 11).toBeGreaterThan(
      half(1) * (SYMBOL_EXTENT / SYMBOL_SIZES.max),
    );
    expect(labelOffset(STATUS, 'g')).toBe(LABEL_OFFSET);
  });
});
