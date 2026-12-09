// The wells' parts on the map (F-512): the surface holes keep their symbols with the laterals on,
// the bottom holes are a switch of their own with three looks, Black laterals are white on
// Satellite, and a symbol switched off hides its whole well. Made-up records only.

import { describe, expect, it } from 'vitest';

import { MAP_LAYERS } from '../layers/stack';
import { FakeHost } from '../pipelines/testHost';
import { LAYER_SWATCHES, WELL_SYMBOL_INK } from '../styles/tokens';
import type { WellRow } from './answer';
import { DEFAULT_HOLES_LOOK, DEFAULT_LATERALS_LOOK, type BottomsLook, type Look } from './look';
import {
  BOTTOM_SYMBOL_SCALE,
  HOVER_BOTTOM,
  HOVER_SURFACE,
  LEGS_BOTTOM,
  LEGS_BOTTOM_SYMBOL,
  LEGS_LINE,
  LEGS_PLANNED,
  LEGS_SURFACE,
  LEGS_SURFACE_SYMBOL,
  SHADE_LAYER,
  WELLS_LAYER,
  WELLS_LEGS_SOURCE,
  WELLS_SOURCE,
  bottomSymbolSize,
  drawWells,
  hiddenNow,
  paintLook,
  sameWays,
  type WellsDisplay,
} from './mapLayer';
import { SYMBOL_EXTENT, SYMBOL_IDS, symbolImageId } from './symbolMarks';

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
/** An oil well with its leg and bottom hole, a gas well with its own, and a well with no fluid. */
const WELLS = [
  row('o', { statusFluid: 'Crude Oil', path: PATH, bottom: [-114.01, 53.01] }),
  row('g', { statusFluid: 'Gas', path: PATH, bottom: [-114.01, 53.01] }),
  row('u', { statusFluid: null }),
];

const STATUS: Look = { ...DEFAULT_HOLES_LOOK, colour: 'status' };
const vis = (h: FakeHost, id: string) =>
  (h.layers.get(id)?.layout as Record<string, unknown> | undefined)?.visibility;
const layout = (h: FakeHost, id: string) =>
  (h.layers.get(id)?.layout ?? {}) as Record<string, unknown>;
const paint = (h: FakeHost, id: string) =>
  (h.layers.get(id)?.paint ?? {}) as Record<string, unknown>;
const legs = (h: FakeHost) =>
  (h.features(WELLS_LEGS_SOURCE) as { properties: { uwi: string; role: string } }[]).map(
    (f) => `${f.properties.uwi}:${f.properties.role}`,
  );
const shownOf = (h: FakeHost) =>
  [
    WELLS_LAYER,
    LEGS_LINE,
    LEGS_PLANNED,
    LEGS_SURFACE,
    LEGS_SURFACE_SYMBOL,
    LEGS_BOTTOM,
    LEGS_BOTTOM_SYMBOL,
    HOVER_SURFACE,
    HOVER_BOTTOM,
    SHADE_LAYER,
  ].filter((id) => vis(h, id) === 'visible');

describe('the wells’ parts on the map (F-512)', () => {
  const base: WellsDisplay = { holes: true, laterals: false, planned: true, shade: false };

  it('each switch and look shows its own layers, and nothing else', () => {
    const cases: [Partial<WellsDisplay>, string[]][] = [
      // Surface holes alone: the marks.
      [{}, [WELLS_LAYER, HOVER_SURFACE]],
      // The laterals add the lines; the surface holes stay symbols (no longer void), bottoms off.
      [{ laterals: true }, [LEGS_LINE, LEGS_PLANNED, LEGS_SURFACE_SYMBOL, HOVER_SURFACE]],
      // By status, the legs' circles.
      [
        { laterals: true, holesLook: STATUS },
        [LEGS_LINE, LEGS_PLANNED, LEGS_SURFACE, HOVER_SURFACE],
      ],
      // The bottom holes on: the dot by default, a symbol for the other two looks.
      [
        { laterals: true, bottoms: true },
        [LEGS_LINE, LEGS_PLANNED, LEGS_SURFACE_SYMBOL, LEGS_BOTTOM, HOVER_SURFACE, HOVER_BOTTOM],
      ],
      ...(['small', 'grey'] as BottomsLook[]).map((look): [Partial<WellsDisplay>, string[]] => [
        { laterals: true, bottoms: true, bottomsLook: look },
        [
          LEGS_LINE,
          LEGS_PLANNED,
          LEGS_SURFACE_SYMBOL,
          LEGS_BOTTOM_SYMBOL,
          HOVER_SURFACE,
          HOVER_BOTTOM,
        ],
      ]),
      // Bottoms on but the laterals off: no bottom hole, lit or not (F-512-D1-03).
      [{ bottoms: true, bottomsLook: 'small' }, [WELLS_LAYER, HOVER_SURFACE]],
      // Surface holes off, laterals and bottoms on.
      [
        { holes: false, laterals: true, bottoms: true },
        [LEGS_LINE, LEGS_PLANNED, LEGS_BOTTOM, HOVER_BOTTOM],
      ],
      [{ shade: true }, [WELLS_LAYER, HOVER_SURFACE, SHADE_LAYER]],
    ];
    for (const [over, shown] of cases) {
      const h = new FakeHost();
      drawWells(h.gl, WELLS, null, { ...base, ...over });
      expect(shownOf(h), JSON.stringify(over)).toEqual(shown);
    }
  });

  it('a change of look or of the bottom holes alone, drawn without the wells again, shows the right layers (F-512-D1-01)', () => {
    const h = new FakeHost();
    const on = { ...base, laterals: true };
    drawWells(h.gl, WELLS, null, { ...on, holesLook: STATUS });
    // Status to Symbol, and the bottoms on, are not new ways: the look's paint alone sets the layers.
    expect(sameWays({ ...on, holesLook: STATUS }, on)).toBe(true);
    expect(sameWays(on, { ...on, bottoms: true })).toBe(true);
    paintLook(h.gl, on, null);
    expect(shownOf(h)).toEqual([LEGS_LINE, LEGS_PLANNED, LEGS_SURFACE_SYMBOL, HOVER_SURFACE]);
    paintLook(h.gl, { ...on, bottoms: true, bottomsLook: 'grey' }, null);
    expect(vis(h, LEGS_BOTTOM_SYMBOL)).toBe('visible');
    expect(vis(h, HOVER_BOTTOM)).toBe('visible');
    paintLook(h.gl, { ...on, bottoms: false, bottomsLook: 'grey' }, null);
    expect(vis(h, LEGS_BOTTOM_SYMBOL)).toBe('none');
    expect(vis(h, HOVER_BOTTOM)).toBe('none');
  });

  it('the new layers are in the column’s list of the wells’ layers, each symbol over its circle (F-512-D1-02)', () => {
    const ids: readonly string[] = MAP_LAYERS.wells;
    expect(ids.indexOf(LEGS_BOTTOM_SYMBOL)).toBe(ids.indexOf(LEGS_BOTTOM) + 1);
    expect(ids.indexOf(LEGS_SURFACE_SYMBOL)).toBe(ids.indexOf(LEGS_SURFACE) + 1);
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { ...base, laterals: true });
    for (const id of h.order.filter((id) => id.startsWith('wells'))) expect(ids).toContain(id);
  });

  it('the bottom holes’ symbols have their own ink’s images, whatever the surface holes’ look, again after a change of map type (F-512-D1-04)', () => {
    const h = new FakeHost();
    const images = new Set<string>();
    h.gl.hasImage = (id) => images.has(id);
    h.gl.addImage = (id) => images.add(id);
    const small = { ...base, laterals: true, holesLook: STATUS, bottoms: true };
    drawWells(h.gl, WELLS, null, { ...small, bottomsLook: 'small' });
    for (const s of SYMBOL_IDS) expect(images.has(symbolImageId(s, 'light'))).toBe(true);
    expect(JSON.stringify(layout(h, LEGS_BOTTOM_SYMBOL)['icon-image'])).toContain(
      '"well-symbol-oil-light"',
    );
    images.clear();
    h.restyle();
    drawWells(h.gl, WELLS, null, { ...small, bottomsLook: 'grey' }, 'satellite');
    for (const s of SYMBOL_IDS) expect(images.has(symbolImageId(s, 'greySatellite'))).toBe(true);
    expect(JSON.stringify(layout(h, LEGS_BOTTOM_SYMBOL)['icon-image'])).toContain(
      '"well-symbol-gas-greySatellite"',
    );
    // As a dot, no symbol's image is added for them.
    images.clear();
    h.restyle();
    drawWells(h.gl, WELLS, null, { ...small, bottomsLook: 'dot' });
    expect([...images].filter((id) => id.startsWith('well-symbol-'))).toEqual([]);
  });

  it('the bottom and surface symbols overlap freely, as the dots did (F-512-D1-05)', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { ...base, laterals: true });
    for (const id of [LEGS_BOTTOM_SYMBOL, LEGS_SURFACE_SYMBOL]) {
      expect(layout(h, id)['icon-allow-overlap']).toBe(true);
      expect(layout(h, id)['icon-ignore-placement']).toBe(true);
    }
  });

  it('a small bottom symbol is 0.6 of its surface hole’s, the grey one the same size', () => {
    const fixed: Look = { ...DEFAULT_HOLES_LOOK, auto: false, size: 20 };
    expect(bottomSymbolSize(fixed, 'small', null)).toBeCloseTo((20 / SYMBOL_EXTENT) * 0.6);
    expect(bottomSymbolSize(fixed, 'grey', null)).toBeCloseTo(20 / SYMBOL_EXTENT);
    expect(BOTTOM_SYMBOL_SCALE).toBe(0.6);
  });

  it('Black laterals are white on Satellite: the lines and the bottom dot, not the symbols', () => {
    const h = new FakeHost();
    const display = { ...base, laterals: true, bottoms: true };
    expect(DEFAULT_LATERALS_LOOK.one).toBe('black');
    drawWells(h.gl, WELLS, null, display);
    for (const id of [LEGS_LINE, LEGS_PLANNED])
      expect(paint(h, id)['line-color']).toBe(LAYER_SWATCHES.black.colour);
    expect(paint(h, LEGS_BOTTOM)['circle-color']).toBe(LAYER_SWATCHES.black.colour);
    drawWells(h.gl, WELLS, null, display, 'satellite');
    for (const id of [LEGS_LINE, LEGS_PLANNED])
      expect(paint(h, id)['line-color']).toBe(WELL_SYMBOL_INK.satellite.ink);
    expect(paint(h, LEGS_BOTTOM)['circle-color']).toBe(WELL_SYMBOL_INK.satellite.ink);
    // Another swatch keeps its colour on Satellite.
    const teal = { ...display, lateralsLook: { ...DEFAULT_LATERALS_LOOK, one: 'teal' as const } };
    drawWells(h.gl, WELLS, null, teal, 'satellite');
    expect(paint(h, LEGS_LINE)['line-color']).toBe(LAYER_SWATCHES.teal.colour);
  });

  it('a symbol switched off hides its whole well: mark, leg and bottom hole, the picked well too', () => {
    const h = new FakeHost();
    const off: WellsDisplay = {
      ...base,
      laterals: true,
      bottoms: true,
      hiddenSymbols: ['oil'],
    };
    drawWells(h.gl, WELLS, 'o', off);
    expect(legs(h).some((l) => l.startsWith('o:'))).toBe(false);
    expect(legs(h)).toContain('g:bottom');
    expect(legs(h)).toContain('u:surface');
    // With the laterals off, the marks leave it out too.
    drawWells(h.gl, WELLS, 'o', { ...off, laterals: false });
    expect(
      (h.features(WELLS_SOURCE) as { properties: { uwi: string } }[]).map((f) => f.properties.uwi),
    ).toEqual(['g', 'u']);
    expect([...hiddenNow(off)]).toEqual(['oil']);
    // With the surface holes off, the well switched off keeps its lateral and bottom off (F-512-R1-01).
    drawWells(h.gl, WELLS, null, { ...off, holes: false });
    expect(legs(h).some((l) => l.startsWith('o:'))).toBe(false);
    expect(legs(h)).toContain('g:bottom');
    // By status, the switches do not apply: every leg is drawn.
    drawWells(h.gl, WELLS, 'o', { ...off, holesLook: STATUS });
    expect(legs(h)).toContain('o:surface');
    expect(legs(h)).toContain('o:bottom');
  });

  it('each leg keeps its well’s symbol, for the surface and the bottom symbols', () => {
    const h = new FakeHost();
    drawWells(h.gl, WELLS, null, { ...base, laterals: true });
    const props = (
      h.features(WELLS_LEGS_SOURCE) as {
        properties: { uwi: string; role: string; symbol?: string };
      }[]
    ).map((f) => f.properties);
    const of = (uwi: string, role: string) =>
      props.find((p) => p.uwi === uwi && p.role === role)?.symbol;
    expect(of('o', 'surface')).toBe('oil');
    expect(of('o', 'bottom')).toBe('oil');
    expect(of('g', 'bottom')).toBe('gas');
    expect(JSON.stringify(layout(h, LEGS_SURFACE_SYMBOL)['icon-image'])).toContain(
      '["get","symbol"]',
    );
  });
});
