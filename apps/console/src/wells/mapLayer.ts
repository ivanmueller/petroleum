// The wells on the map (F11): one GeoJSON source and one symbol layer, each well its status's mark.
// Written only while the map's style is loaded; a change of map type drops the source, the layer
// and the images, and the map's next style load draws the wells kept in memory again, with no new
// request (F-456-5-D1-03).

import { ST37_STATUS_CLASSES } from '@grain/domain';

import type { WellRow } from './answer';
import {
  SHADE_ALPHA,
  WELL_LABEL_COLOURS,
  WELL_LEG_COLOURS,
  WELL_STATUS_COLOURS,
  WELL_SYMBOL_INK,
  shadeRgba,
} from '../styles/tokens';
import { LABEL_PROPERTY, labelFields, labelText, type LabelFields } from './labels';
import { legFeatures } from './legs';
import {
  DEFAULT_HOLES_LOOK,
  DEFAULT_LATERALS_LOOK,
  SYMBOL_SIZES,
  bottomsLookOf,
  oneColour,
  type BottomsLook,
  type Look,
} from './look';
import {
  MARK_PIXEL_RATIO,
  MARKS,
  drawMark,
  SQUARE,
  SQUARE_IMAGE_ID,
  markImageId,
  type MarkImage,
} from './marks';
import { wellSymbol, type WellSymbol } from './symbol';
import {
  HALO_WIDTH,
  SYMBOL_EXTENT,
  SYMBOL_IDS,
  drawSymbol,
  symbolImageId,
  type SymbolBackdrop,
} from './symbolMarks';

/** The part of Mapbox's map the wells use. */
export interface WellsMap {
  getBounds(): {
    getWest(): number;
    getSouth(): number;
    getEast(): number;
    getNorth(): number;
  } | null;
  /** The map's zoom, which chooses the pipelines' level (F-456-10). */
  getZoom(): number;
  /** `zoom`: each step of a zoom, a gesture's included (the legend's key, F-502-2b-R2-01). */
  on(type: 'moveend' | 'zoom', listener: () => void): unknown;
  off(type: 'moveend' | 'zoom', listener: () => void): unknown;
  hasImage(id: string): boolean;
  addImage(id: string, image: MarkImage, options: { pixelRatio: number }): void;
  getSource(id: string): unknown;
  addSource(id: string, source: { type: 'geojson'; data: unknown }): void;
  getLayer(id: string): unknown;
  /** `beforeId`: the layer to draw under (the pipelines under the wells, F-456-10). */
  addLayer(layer: Record<string, unknown>, beforeId?: string): void;
  setLayoutProperty(layer: string, name: string, value: unknown): void;
  /** The lit leg's layers show only the features their filter lets through (F-475-3). */
  setFilter(layer: string, filter: unknown): void;
  /** The picked well's larger marks and lines are set again at every draw (F-475-3). */
  setPaintProperty(layer: string, name: string, value: unknown): void;
}

/** A click or a pointer on the wells' layer, as Mapbox gives it: the features under the pointer. */
export interface LayerEvent {
  features?: { properties?: Record<string, unknown> | null }[];
  /** Where on the map's canvas, in pixels. */
  point?: { x: number; y: number };
  /** The browser's own event: one click names it once, however many layers it reaches. */
  originalEvent?: object;
}

/** The part of Mapbox's map that picking a well uses (F-456-8). */
export interface PickMap {
  on(
    type: 'click' | 'mouseenter' | 'mouseleave' | 'mousemove',
    layer: string,
    listener: (e: LayerEvent) => void,
  ): unknown;
  off(
    type: 'click' | 'mouseenter' | 'mouseleave' | 'mousemove',
    layer: string,
    listener: (e: LayerEvent) => void,
  ): unknown;
  getCanvas(): { style: { cursor: string } };
  /** The features drawn at a point, of these layers only: which thing a click picks first. A layer
   * that is not visible draws nothing and answers nothing. */
  queryRenderedFeatures(
    point: { x: number; y: number },
    options: { layers: string[] },
  ): { properties?: Record<string, unknown> | null }[];
}

/** What the base map hands the layers once it has loaded (map/BaseMap.tsx). */
export interface LayerHost {
  gl: WellsMap;
  /** Picking a well on the map (F-456-8). */
  pick: PickMap;
  /** True while the current style is loaded and the map may be written to. */
  isStyled(): boolean;
  /** Called after each style load (a change of map type); returns the way to stop. */
  onStyled(listener: () => void): () => void;
}

interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { uwi: string; status: string; symbol?: WellSymbol } & LabelFields;
  }[];
}

export const WELLS_SOURCE = 'wells';
export const WELLS_LAYER = 'wells-points';
export const WELLS_LEGS_SOURCE = 'wells-legs';
export const LEGS_LINE = 'wells-legs-line';
export const LEGS_PLANNED = 'wells-legs-planned';
export const LEGS_BOTTOM = 'wells-legs-bottom';
export const LEGS_SURFACE = 'wells-legs-surface';
/** With the laterals on, a surface hole drawn as its symbol, over its line's start (F-512). */
export const LEGS_SURFACE_SYMBOL = 'wells-legs-surface-symbol';
/** A bottom hole drawn as its well's symbol, smaller or in grey (F-512). */
export const LEGS_BOTTOM_SYMBOL = 'wells-legs-bottom-symbol';
export const HOVER_LINE = 'wells-hover-line';
export const HOVER_PLANNED = 'wells-hover-planned';
export const HOVER_BOTTOM = 'wells-hover-bottom';
export const HOVER_SURFACE = 'wells-hover-surface';
/** The zoomed-out shading (F-475-4): the lowest of the wells' layers, drawn under every mark. */
export const SHADE_SOURCE = 'wells-shade';
export const SHADE_LAYER = 'wells-shade';
/** The labels (F-502-2c): beside the marks, beside the circles (laterals on), along the legs. */
export const WELLS_LABELS = 'wells-labels';
export const LEGS_SURFACE_LABELS = 'wells-legs-surface-labels';
export const LEGS_LINE_LABELS = 'wells-legs-line-labels';
/** The picked well's labels along its legs, over every other label (F-502-2c-D1-01). */
export const PICKED_LINE_LABELS = 'wells-legs-picked-line-labels';
/** Bottom first, as they are added. */
export const WELLS_LABEL_LAYERS = [
  LEGS_LINE_LABELS,
  LEGS_SURFACE_LABELS,
  WELLS_LABELS,
  PICKED_LINE_LABELS,
] as const;

/** The layer the layers drawn under the wells go under: the shading, else the dots (F-475-4-D1-02). */
export function wellsAnchor(map: { getLayer(id: string): unknown }): string | undefined {
  if (map.getLayer(SHADE_LAYER)) return SHADE_LAYER;
  if (map.getLayer(WELLS_LAYER)) return WELLS_LAYER;
  return undefined;
}

/** The layers that draw a mark (a point), then those that draw a line: a mark is picked first. */
export const WELLS_MARK_LAYERS = [
  WELLS_LAYER,
  LEGS_SURFACE_SYMBOL,
  LEGS_SURFACE,
  LEGS_BOTTOM_SYMBOL,
  LEGS_BOTTOM,
] as const;
export const WELLS_LINE_LAYERS = [LEGS_LINE, LEGS_PLANNED] as const;
/** Every base layer of the wells that answers a pointer; the lit layers never do. */
export const WELLS_HIT_LAYERS: readonly string[] = [...WELLS_MARK_LAYERS, ...WELLS_LINE_LAYERS];

/** The zoom from which a leg's line is drawn, fading in to DETAIL_FULL (the old map's numbers). */
export const DETAIL_GONE = 7.3;
export const DETAIL_FULL = 7.8;
/** The zoom from which the leg under the pointer is lit (the old map's). */
export const HOVER_FROM = 8;

/** How the wells are drawn: a setting of the layer, kept with the workspace (F-502-2a). */
export interface WellsDisplay {
  /** Surface holes: a mark at each well's surface hole. */
  holes: boolean;
  /** Laterals: each leg's line, from the zoom where it can be seen, with its bottom hole. */
  laterals: boolean;
  /** Planned legs, dashed, with the laterals. */
  planned: boolean;
  /** The shading when zoomed out (F-475-4), whatever else is on. */
  shade: boolean;
  /** The surface holes' colour, size and opacity (F-502-2b); the default's when not given. */
  holesLook?: Look;
  /** The laterals' colour, line width and opacity (F-502-2b); the default's when not given. */
  lateralsLook?: Look;
  /** The symbols switched off (F-510-3b): their wells are not drawn. */
  hiddenSymbols?: readonly WellSymbol[];
  /** Bottom holes, with the laterals (F-512): off unless given. */
  bottoms?: boolean;
  /** How a bottom hole is drawn (F-512): a dot unless given. */
  bottomsLook?: BottomsLook;
}

/**
 * The symbols whose wells are left out, each whole: its surface hole, its line and its bottom hole
 * (F-512). Only while the surface holes are drawn as symbols, the laterals on or off, so a switch
 * never hides a well that the look draws otherwise or that no symbol on the map stands for.
 */
export function hiddenNow(display: WellsDisplay): ReadonlySet<WellSymbol> {
  // Under Symbol, whether or not the surface holes are shown: a well switched off keeps its
  // lateral and bottom hole off too (F-512-R1-01).
  const symbols = (display.holesLook ?? DEFAULT_HOLES_LOOK).colour === 'symbol';
  return new Set(symbols ? (display.hiddenSymbols ?? []) : []);
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((x) => b.has(x));

/**
 * Whether two displays draw the same features: everything but the looks (F-502-2b), and the same
 * symbols switched off where the switches apply (F-510-3b).
 */
export const sameWays = (a: WellsDisplay, b: WellsDisplay): boolean =>
  a.holes === b.holes &&
  a.laterals === b.laterals &&
  a.planned === b.planned &&
  a.shade === b.shade &&
  sameSet(hiddenNow(a), hiddenNow(b));

export const DEFAULT_DISPLAY: WellsDisplay = {
  holes: true,
  laterals: false,
  planned: true,
  shade: true,
};

/** The base map under the wells, which chooses the shading's colour (not a saved setting). */
export type Backdrop = 'light' | 'satellite';

/** What the map shows of the wells now, for picking: set by every draw, read by the hit rule. */
const drawn = new WeakMap<object, { shade: boolean; picked: string | null }>();

/** A status whose mark stays at every zoom under the shading (the board: pending wells). */
const isPending = (status: unknown): boolean => status === 'licensed' || status === 'drilling';

/**
 * Whether a well's mark is visible at this zoom: the one rule of the paint and of the hit
 * (F-475-4-D1-01). With the shading on, a mark is invisible up to the zoom where the legs begin
 * (DETAIL_GONE, itself included), except a pending well's and the picked well's.
 */
export function markShown(
  shade: boolean,
  status: unknown,
  uwi: unknown,
  picked: string | null,
  zoom: number,
): boolean {
  return !shade || zoom > DETAIL_GONE || isPending(status) || (picked !== null && uwi === picked);
}

/** Whether this map's mark (a feature's properties) is visible now, as the last draw left it. */
export function markIsShown(
  map: WellsMap,
  properties: Record<string, unknown> | null | undefined,
): boolean {
  // A bottom hole fades in with the legs, from DETAIL_GONE (F-475-4-D1-01), shading or not.
  if (properties?.role === 'bottom' && map.getZoom() <= DETAIL_GONE) return false;
  const now = drawn.get(map);
  if (!now?.shade) return true;
  return markShown(true, properties?.status, properties?.uwi, now.picked, map.getZoom());
}

/** What the legs drawn came to: the legend's planned-line count and the budget's notice. */
export interface LegsSummary {
  paths: number;
  planned: number;
  omitted: number;
}

const NO_LEGS: LegsSummary = { paths: 0, planned: 0, omitted: 0 };

interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { uwi: string; status: string; symbol?: WellSymbol } & LabelFields;
  }[];
}

/**
 * Each well's surface hole; `named`: with its symbol and the label's fields (the marks, not the
 * shading).
 */
export function toFeatures(wells: readonly WellRow[], named = false): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: wells.flatMap((w) =>
      w.surface
        ? [
            {
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: w.surface },
              properties: {
                uwi: w.uwi,
                status: w.statusClass,
                ...(named ? { symbol: wellSymbol(w), ...labelFields(w) } : {}),
              },
            },
          ]
        : [],
    ),
  };
}

/** The picked well's mark is drawn larger, as the board draws it (F-456-8). */
export const PICKED_SIZE = 1.6;

/** The marks' size: the picked well's larger, every other well's as drawn. */
export function iconSize(picked: string | null): unknown {
  return picked === null ? 1 : ['case', ['==', ['get', 'uwi'], picked], PICKED_SIZE, 1];
}

const isPicked = (picked: string | null): unknown =>
  picked === null ? false : ['==', ['get', 'uwi'], picked];

/** A value for every well, the picked well's apart where one is picked. */
const pickedOr = (picked: string | null, big: unknown, normal: unknown): unknown =>
  picked === null || big === normal ? normal : ['case', isPicked(picked), big, normal];

const statusColour = [
  'match',
  ['get', 'status'],
  ...ST37_STATUS_CLASSES.flatMap((s) => [s, WELL_STATUS_COLOURS[s]]),
  WELL_LEG_COLOURS.unknown,
];

const INK = WELL_LEG_COLOURS.ink;

/** A zoom ramp whose stops may differ for the picked well (`case` inside a zoom interpolation). */
function ramp(picked: string | null, stops: [number, number, number][]): unknown {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    ...stops.flatMap(([z, normal, big]) => [
      z,
      picked === null ? normal : ['case', isPicked(picked), big, normal],
    ]),
  ];
}

/**
 * Fading in from DETAIL_GONE to `top` at DETAIL_FULL; `top` times the look's opacity `k` for every
 * well but the picked one (F-502-2b). The opacity is multiplied into the stops: Mapbox takes the
 * zoom only as the input of a top-level interpolation, never inside a product.
 */
const fade = (top: number, k = 1, picked: string | null = null): unknown => [
  'interpolate',
  ['linear'],
  ['zoom'],
  DETAIL_GONE,
  0,
  DETAIL_FULL,
  k === 1 ? top : pickedOr(picked, top, top * k),
];

const role = (r: string): unknown => ['==', ['get', 'role'], r];
/** A filter that lets nothing through: no leg is lit. */
export const NONE_LIT = ['==', ['get', 'uwi'], ''];
const lit = (r: string, uwi: string): unknown => ['all', role(r), ['==', ['get', 'uwi'], uwi]];

/** Lights the leg of this well, only its own line, bottom hole and surface hole, or none. */
export function setLit(map: WellsMap, uwi: string | null): void {
  if (!map.getLayer(HOVER_LINE)) return;
  map.setFilter(HOVER_LINE, uwi === null ? NONE_LIT : lit('path', uwi));
  map.setFilter(HOVER_PLANNED, uwi === null ? NONE_LIT : lit('planned', uwi));
  map.setFilter(HOVER_BOTTOM, uwi === null ? NONE_LIT : lit('bottom', uwi));
  map.setFilter(HOVER_SURFACE, uwi === null ? NONE_LIT : lit('surface', uwi));
}

/**
 * The opacity of a mark: the look's `k` always, or, under the shading, 0 up to DETAIL_GONE rising
 * to `k` at DETAIL_FULL, but `k` at every zoom for a pending well. The picked well is at 1 at every
 * zoom, whatever the look's opacity (F-502-2b): it is the one whose panel is open.
 */
export function markOpacity(shade: boolean, picked: string | null, k = 1): unknown {
  if (!shade) return pickedOr(picked, 1, k);
  const pending = [
    'any',
    ['==', ['get', 'status'], 'licensed'],
    ['==', ['get', 'status'], 'drilling'],
  ];
  // At full opacity the picked well and a pending well are one case, as before F-502-2b.
  const low =
    picked === null
      ? ['case', pending, k, 0]
      : k === 1
        ? ['case', ['any', ...pending.slice(1), isPicked(picked)], 1, 0]
        : ['case', isPicked(picked), 1, pending, k, 0];
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    DETAIL_GONE,
    low,
    DETAIL_FULL,
    pickedOr(picked, 1, k),
  ];
}

/** The board's five steps of strength, as the heatmap's density meets them. */
const HEAT_STEPS: [number, number][] = [
  [0.05, 0.05],
  [0.14, 0.09],
  [0.28, 0.14],
  [0.46, 0.2],
  [0.68, SHADE_ALPHA.high],
  [1, SHADE_ALPHA.high],
];

function heatColour(backdrop: Backdrop): unknown {
  return [
    'interpolate',
    ['linear'],
    ['heatmap-density'],
    0,
    shadeRgba(backdrop, 0),
    ...HEAT_STEPS.flatMap(([d, a]) => [d, shadeRgba(backdrop, a)]),
  ];
}

const LINE_WIDTH: [number, number, number][] = [
  [DETAIL_GONE, 0.5, 1.2],
  [11, 1, 2],
  [14, 1.8, 3],
];
const PLANNED_WIDTH: [number, number, number][] = [
  [DETAIL_GONE, 1, 1.6],
  [11, 1.4, 2.2],
  [14, 2, 3],
];
const BOTTOM_RADIUS: [number, number, number][] = [
  [DETAIL_FULL, 1.6, 2.6],
  [11, 2.8, 4],
  [14, 5.6, 7],
];
const SURFACE_RADIUS: [number, number, number][] = [
  [5, 3.5, 5],
  [7.8, 3.5, 5],
  [9, 4, 6],
  [11, 5, 7],
  [13, 7, 9],
];

/** A mark's visible width in its 18 px image: its outer disc, the black edge's 6.5 radius. */
export const MARK_DISC = 13;

/** A section's colour: its one colour, or by status. */
const colourOf = (look: Look): unknown => oneColour(look) ?? statusColour;

/**
 * A lateral's line and bottom dot's colour: as colourOf, but Black is white on Satellite, as the
 * symbols' ink (the owner, 2026-12-08, F-512).
 */
export function lineColour(look: Look, backdrop: Backdrop): unknown {
  if (look.colour === 'one' && look.one === 'black' && backdrop === 'satellite')
    return WELL_SYMBOL_INK.satellite.ink;
  return colourOf(look);
}

/** Where the surface holes are drawn as symbols: the marks, or the legs' own symbols. */
const bySymbol = (display: WellsDisplay): boolean =>
  (display.holesLook ?? DEFAULT_HOLES_LOOK).colour === 'symbol';

/** The ink of a bottom hole's symbol, or null where it is a dot (F-512). */
function bottomInk(display: WellsDisplay, backdrop: Backdrop): SymbolBackdrop | null {
  const look = bottomsLookOf(display.bottomsLook);
  if (look === 'dot') return null;
  if (look === 'small') return backdrop;
  return backdrop === 'satellite' ? 'greySatellite' : 'greyLight';
}

/** A small bottom symbol's share of its surface hole's (the board's 11 of 18 px). */
export const BOTTOM_SYMBOL_SCALE = 0.6;

/**
 * Each well's mark: its symbol, inked for the base map (F-510-3b); or its status's mark, in its own
 * colour or its shape in the look's one colour (F-502-2b).
 */
function markImage(look: Look, backdrop: Backdrop): unknown {
  if (look.colour === 'symbol') return symbolImage(backdrop);
  const swatch = look.colour === 'one' ? look.one : null;
  return [
    'match',
    ['get', 'status'],
    ...ST37_STATUS_CLASSES.flatMap((s) => [s, markImageId(s, swatch)]),
    '',
  ];
}

/** The symbols in an ink, added on first use (again after a change of map type). */
function addSymbolImages(map: WellsMap, ink: SymbolBackdrop): void {
  for (const symbol of SYMBOL_IDS) {
    const id = symbolImageId(symbol, ink);
    if (!map.hasImage(id))
      map.addImage(id, drawSymbol(symbol, ink), { pixelRatio: MARK_PIXEL_RATIO });
  }
}

/** The symbols' match on a feature's symbol, in an ink. */
const symbolImage = (ink: SymbolBackdrop): unknown => [
  'match',
  ['get', 'symbol'],
  ...SYMBOL_IDS.flatMap((s) => [s, symbolImageId(s, ink)]),
  '',
];

/** The marks of a one colour or the symbols, added on first use (again after a change of map type). */
function addMarkImages(map: WellsMap, look: Look, backdrop: Backdrop): void {
  if (look.colour === 'symbol') {
    addSymbolImages(map, backdrop);
    return;
  }
  const colour = oneColour(look);
  if (colour === null) return;
  for (const status of ST37_STATUS_CLASSES) {
    const id = markImageId(status, look.one);
    if (!map.hasImage(id))
      map.addImage(id, drawMark(status, colour), { pixelRatio: MARK_PIXEL_RATIO });
  }
}

/**
 * A mark's scale: Auto, as drawn by default; or the look's width over the mark's disc, a symbol's
 * over its widest ink (F-510-3b).
 */
export function markSize(look: Look, picked: string | null): unknown {
  if (look.auto) return iconSize(picked);
  const { min, max } = SYMBOL_SIZES;
  const n =
    look.colour === 'symbol'
      ? Math.min(max, Math.max(min, look.size)) / SYMBOL_EXTENT
      : look.size / MARK_DISC;
  return pickedOr(picked, n * PICKED_SIZE, n);
}

/**
 * A bottom hole's symbol's scale (F-512): its surface hole's symbol's, at Auto or at the surface
 * holes' fixed size where they are drawn as symbols; smaller for Small symbol.
 */
export function bottomSymbolSize(holes: Look, look: BottomsLook, picked: string | null): unknown {
  const { min, max } = SYMBOL_SIZES;
  const base =
    holes.colour === 'symbol' && !holes.auto
      ? Math.min(max, Math.max(min, holes.size)) / SYMBOL_EXTENT
      : 1;
  const n = look === 'small' ? base * BOTTOM_SYMBOL_SCALE : base;
  return pickedOr(picked, n * PICKED_SIZE, n);
}

/** The labels' text size, in pixels: a point label's offset is counted in it. */
const LABEL_TEXT_SIZE = 11;
/** A point label's offset from its mark, in ems, as before the symbols (F-502-2c). */
export const LABEL_OFFSET = 0.9;
/** The space between a symbol's halo and its label, in pixels. */
const LABEL_GAP = 2;

/**
 * A surface hole's label offset under Symbol, in ems (F-510-3b-R2-01): clear of the symbol as drawn,
 * half its widest ink and its halo at its scale, the picked well's larger, and never nearer than
 * before. Another look keeps the old offset.
 */
export function labelOffset(look: Look, picked: string | null): unknown {
  if (look.colour !== 'symbol') return LABEL_OFFSET;
  const { min, max } = SYMBOL_SIZES;
  const scale = look.auto ? 1 : Math.min(max, Math.max(min, look.size)) / SYMBOL_EXTENT;
  const em = (k: number) =>
    Math.max(
      LABEL_OFFSET,
      ((SYMBOL_EXTENT / 2 + HALO_WIDTH) * scale * k + LABEL_GAP) / LABEL_TEXT_SIZE,
    );
  return pickedOr(picked, em(PICKED_SIZE), em(1));
}

/** A surface hole's circle's white edge, drawn outside its radius. */
const SURFACE_EDGE = 1.4;

/**
 * A surface hole's circle (laterals on): Auto, the ramp; or the radius whose outside width, its
 * edge included, is the look's width, as a mark's (F-502-2b-D1-04).
 */
function surfaceRadius(look: Look, picked: string | null): unknown {
  if (look.auto) return ramp(picked, SURFACE_RADIUS);
  const r = (width: number) => width / 2 - surfaceEdge(width);
  return pickedOr(picked, r(look.size * PICKED_SIZE), r(look.size));
}

/**
 * A fixed-size circle's edge: the Auto edge, or less on a small circle, so its colour keeps most of
 * its width (F-502-2b-R1-02): at most a seventh of the width, about the Auto circle's share.
 */
export function surfaceEdge(width: number): number {
  return Math.min(SURFACE_EDGE, width / 7);
}

function surfaceEdgeWidth(look: Look, picked: string | null): unknown {
  if (look.auto) return SURFACE_EDGE;
  return pickedOr(picked, surfaceEdge(look.size * PICKED_SIZE), surfaceEdge(look.size));
}

/** A lateral's line width: Auto, the ramp; or the look's width. */
function lineWidth(look: Look, picked: string | null, stops: [number, number, number][]): unknown {
  return look.auto ? ramp(picked, stops) : pickedOr(picked, look.size * PICKED_SIZE, look.size);
}

/**
 * Which of the wells' layers are on show (F-512-D1-01): set with every paint, so a change of look
 * that draws the same features (Symbol to Status, a bottom hole's look) shows the right layers.
 * With the laterals, the legs' own layers draw the surface holes (as circles, or as symbols over
 * the lines' starts); without them, the marks do (F-502-2a).
 */
function setShown(map: WellsMap, display: WellsDisplay): void {
  const legs = display.laterals;
  const symbols = bySymbol(display);
  const bottoms = legs && display.bottoms === true;
  const dot = bottomsLookOf(display.bottomsLook) === 'dot';
  const show = (id: string, on: boolean) => {
    map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  };
  show(LEGS_LINE, legs);
  show(LEGS_PLANNED, legs);
  show(LEGS_BOTTOM, bottoms && dot);
  show(LEGS_BOTTOM_SYMBOL, bottoms && !dot);
  show(LEGS_SURFACE, legs && display.holes && !symbols);
  show(LEGS_SURFACE_SYMBOL, legs && display.holes && symbols);
  // The lit ends follow their base layers: a lateral under the pointer never brings back a surface
  // hole or a bottom hole a switch hides (F-502-2a-D1-01, F-512-D1-03).
  show(HOVER_SURFACE, display.holes);
  show(HOVER_BOTTOM, bottoms);
  show(WELLS_LAYER, !legs && display.holes);
  show(SHADE_LAYER, display.shade);
}

/**
 * Sets the wells' look (F-502-2b): colours, sizes, line widths and opacities, the marks a one colour
 * or a symbol needs, and which layers show. No data is set: a look's change is drawn without the
 * wells again. Before the first draw, there is nothing to set.
 */
export function paintLook(
  map: WellsMap,
  display: WellsDisplay,
  picked: string | null,
  backdrop: Backdrop = 'light',
): void {
  if (!map.getLayer(WELLS_LAYER) || !map.getLayer(LEGS_SURFACE)) return;
  const holes = display.holesLook ?? DEFAULT_HOLES_LOOK;
  const lat = display.lateralsLook ?? DEFAULT_LATERALS_LOOK;
  setShown(map, display);
  addMarkImages(map, holes, backdrop);
  const image = markImage(holes, backdrop);
  const size = markSize(holes, picked);
  const offset = labelOffset(holes, picked);
  map.setLayoutProperty(WELLS_LAYER, 'icon-image', image);
  map.setLayoutProperty(WELLS_LAYER, 'icon-size', size);
  map.setLayoutProperty(LEGS_SURFACE_SYMBOL, 'icon-image', image);
  map.setLayoutProperty(LEGS_SURFACE_SYMBOL, 'icon-size', size);
  if (map.getLayer(WELLS_LABELS)) {
    map.setLayoutProperty(WELLS_LABELS, 'text-radial-offset', offset);
    map.setLayoutProperty(LEGS_SURFACE_LABELS, 'text-radial-offset', offset);
  }
  const opacity = markOpacity(display.shade, picked, holes.opacity / 100);
  map.setPaintProperty(WELLS_LAYER, 'icon-opacity', opacity);
  map.setPaintProperty(LEGS_SURFACE_SYMBOL, 'icon-opacity', opacity);
  map.setPaintProperty(LEGS_SURFACE, 'circle-opacity', opacity);
  map.setPaintProperty(LEGS_SURFACE, 'circle-stroke-opacity', opacity);
  map.setPaintProperty(LEGS_SURFACE, 'circle-color', colourOf(holes));
  map.setPaintProperty(LEGS_SURFACE, 'circle-radius', surfaceRadius(holes, picked));
  map.setPaintProperty(LEGS_SURFACE, 'circle-stroke-width', surfaceEdgeWidth(holes, picked));
  const k = lat.opacity / 100;
  const line = lineColour(lat, backdrop);
  map.setPaintProperty(LEGS_LINE, 'line-color', line);
  map.setPaintProperty(LEGS_LINE, 'line-width', lineWidth(lat, picked, LINE_WIDTH));
  map.setPaintProperty(LEGS_LINE, 'line-opacity', fade(0.9, k, picked));
  map.setPaintProperty(LEGS_PLANNED, 'line-color', line);
  map.setPaintProperty(LEGS_PLANNED, 'line-width', lineWidth(lat, picked, PLANNED_WIDTH));
  map.setPaintProperty(LEGS_PLANNED, 'line-opacity', fade(1, k, picked));
  map.setPaintProperty(LEGS_BOTTOM, 'circle-color', line);
  map.setPaintProperty(LEGS_BOTTOM, 'circle-radius', ramp(picked, BOTTOM_RADIUS));
  map.setPaintProperty(LEGS_BOTTOM, 'circle-opacity', fade(1, k, picked));
  // A bottom hole's symbol takes its own ink's images, whatever the surface holes' look
  // (F-512-D1-04), and only while it is drawn.
  const ink = display.laterals && display.bottoms === true ? bottomInk(display, backdrop) : null;
  if (ink !== null) {
    addSymbolImages(map, ink);
    map.setLayoutProperty(LEGS_BOTTOM_SYMBOL, 'icon-image', symbolImage(ink));
    map.setLayoutProperty(
      LEGS_BOTTOM_SYMBOL,
      'icon-size',
      bottomSymbolSize(holes, bottomsLookOf(display.bottomsLook), picked),
    );
  }
  map.setPaintProperty(LEGS_BOTTOM_SYMBOL, 'icon-opacity', fade(1, k, picked));
  paintLabels(map, display, picked);
}

/** The zoom from which a label is drawn: every mark and leg at full strength, shading or not. */
export const LABELS_FROM = DETAIL_FULL;

const LABEL_LAYOUT = {
  'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
  'text-size': LABEL_TEXT_SIZE,
  'text-max-width': 12,
  'text-allow-overlap': false,
  visibility: 'none',
};

/** A point's label stands clear of the largest mark, on whichever side has room. */
const POINT_LABEL_LAYOUT = {
  ...LABEL_LAYOUT,
  'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
  'text-radial-offset': LABEL_OFFSET,
  'text-justify': 'auto',
};

const LABEL_PAINT = {
  'text-color': WELL_LABEL_COLOURS.text,
  'text-halo-color': WELL_LABEL_COLOURS.halo,
  'text-halo-width': 1.5,
};

/**
 * The labels' layers, over every other layer of the wells; hidden until a label is chosen. Mapbox
 * places the top layer's labels first: the picked well's lateral label, in a layer of its own, then
 * the surface holes' labels, then the other laterals'; in each, the picked well's comes first
 * (F-502-2c-D1-01).
 */
function addLabelLayers(map: WellsMap): void {
  if (!map.getLayer(LEGS_LINE_LABELS))
    map.addLayer({
      id: LEGS_LINE_LABELS,
      type: 'symbol',
      source: WELLS_LEGS_SOURCE,
      minzoom: LABELS_FROM,
      filter: lineLabels(null, false),
      layout: { ...LABEL_LAYOUT, 'symbol-placement': 'line', 'text-field': '' },
      paint: LABEL_PAINT,
    });
  if (!map.getLayer(LEGS_SURFACE_LABELS))
    map.addLayer({
      id: LEGS_SURFACE_LABELS,
      type: 'symbol',
      source: WELLS_LEGS_SOURCE,
      minzoom: LABELS_FROM,
      filter: role('surface'),
      layout: { ...POINT_LABEL_LAYOUT, 'text-field': '' },
      paint: LABEL_PAINT,
    });
  if (!map.getLayer(WELLS_LABELS))
    map.addLayer({
      id: WELLS_LABELS,
      type: 'symbol',
      source: WELLS_SOURCE,
      minzoom: LABELS_FROM,
      layout: { ...POINT_LABEL_LAYOUT, 'text-field': '' },
      paint: LABEL_PAINT,
    });
  if (!map.getLayer(PICKED_LINE_LABELS))
    map.addLayer({
      id: PICKED_LINE_LABELS,
      type: 'symbol',
      source: WELLS_LEGS_SOURCE,
      minzoom: LABELS_FROM,
      filter: lineLabels(null, true),
      layout: { ...LABEL_LAYOUT, 'symbol-placement': 'line', 'text-field': '' },
      paint: LABEL_PAINT,
    });
}

/** A leg's lines; with a well picked, its own (`mine`) or every other well's. */
function lineLabels(picked: string | null, mine: boolean): unknown {
  const lines = ['any', role('path'), role('planned')];
  if (picked === null) return mine ? NONE_LIT : lines;
  return ['all', lines, [mine ? '==' : '!=', ['get', 'uwi'], picked]];
}

/**
 * The labels (F-502-2c): a layer shows only while its base layer is drawn and its section's label
 * is not None; its text is the chosen field, and the picked well's label is placed first.
 */
function paintLabels(map: WellsMap, display: WellsDisplay, picked: string | null): void {
  if (!map.getLayer(WELLS_LABELS)) return;
  const holes = (display.holesLook ?? DEFAULT_HOLES_LOOK).label;
  const lat = (display.lateralsLook ?? DEFAULT_LATERALS_LOOK).label;
  const shown = (on: boolean, label: typeof holes) =>
    on && LABEL_PROPERTY[label] !== null ? 'visible' : 'none';
  const sortKey = picked === null ? 1 : ['case', isPicked(picked), 0, 1];
  const set = (id: string, on: boolean, label: typeof holes) => {
    map.setLayoutProperty(id, 'text-field', labelText(label));
    map.setLayoutProperty(id, 'symbol-sort-key', sortKey);
    map.setLayoutProperty(id, 'visibility', shown(on, label));
  };
  set(WELLS_LABELS, !display.laterals && display.holes, holes);
  set(LEGS_SURFACE_LABELS, display.laterals && display.holes, holes);
  set(LEGS_LINE_LABELS, display.laterals, lat);
  // The picked well's lateral label stands in its own layer, over the surface holes' labels, so
  // no other well's label takes its place (F-502-2c-D1-01); the others' layer leaves it out.
  set(PICKED_LINE_LABELS, display.laterals, lat);
  map.setFilter(LEGS_LINE_LABELS, lineLabels(picked, false));
  map.setFilter(PICKED_LINE_LABELS, lineLabels(picked, true));
}

function addLegLayers(map: WellsMap, picked: string | null): void {
  const line = (id: string, r: string, dash: boolean) => {
    if (map.getLayer(id)) return;
    map.addLayer({
      id,
      type: 'line',
      source: WELLS_LEGS_SOURCE,
      minzoom: DETAIL_GONE,
      filter: role(r),
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': statusColour,
        'line-width': ramp(picked, dash ? PLANNED_WIDTH : LINE_WIDTH),
        'line-opacity': fade(dash ? 1 : 0.9),
        ...(dash ? { 'line-dasharray': [2, 2] } : {}),
      },
    });
  };
  line(LEGS_LINE, 'path', false);
  line(LEGS_PLANNED, 'planned', true);
  if (!map.getLayer(LEGS_BOTTOM))
    map.addLayer({
      id: LEGS_BOTTOM,
      type: 'circle',
      source: WELLS_LEGS_SOURCE,
      minzoom: DETAIL_GONE,
      filter: role('bottom'),
      layout: { visibility: 'none' },
      paint: {
        'circle-color': statusColour,
        'circle-radius': ramp(picked, BOTTOM_RADIUS),
        'circle-opacity': fade(1),
      },
    });
  // Symbols drawn whatever else is near, never moved or dropped by placement (F-512-D1-05): a
  // symbol a collision dropped could not be clicked either.
  if (!map.getLayer(LEGS_BOTTOM_SYMBOL))
    map.addLayer({
      id: LEGS_BOTTOM_SYMBOL,
      type: 'symbol',
      source: WELLS_LEGS_SOURCE,
      minzoom: DETAIL_GONE,
      filter: role('bottom'),
      layout: {
        visibility: 'none',
        'icon-image': '',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': fade(1) },
    });
  if (!map.getLayer(LEGS_SURFACE))
    map.addLayer({
      id: LEGS_SURFACE,
      type: 'circle',
      source: WELLS_LEGS_SOURCE,
      filter: role('surface'),
      layout: { visibility: 'none' },
      paint: {
        'circle-color': statusColour,
        'circle-radius': ramp(picked, SURFACE_RADIUS),
        'circle-stroke-color': WELL_LEG_COLOURS.edge,
        'circle-stroke-width': SURFACE_EDGE,
      },
    });
  if (!map.getLayer(LEGS_SURFACE_SYMBOL))
    map.addLayer({
      id: LEGS_SURFACE_SYMBOL,
      type: 'symbol',
      source: WELLS_LEGS_SOURCE,
      filter: role('surface'),
      layout: {
        visibility: 'none',
        'icon-image': '',
        'icon-size': iconSize(picked),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  // The lit leg, over everything else of the wells, shown from zoom 8 and never a hit.
  const litLine = (id: string, dash: boolean) => {
    if (map.getLayer(id)) return;
    map.addLayer({
      id,
      type: 'line',
      source: WELLS_LEGS_SOURCE,
      minzoom: HOVER_FROM,
      filter: NONE_LIT,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': INK,
        'line-width': 2.2,
        ...(dash ? { 'line-dasharray': [2, 2] } : {}),
      },
    });
  };
  litLine(HOVER_LINE, false);
  litLine(HOVER_PLANNED, true);
  if (!map.getLayer(HOVER_BOTTOM))
    map.addLayer({
      id: HOVER_BOTTOM,
      type: 'circle',
      source: WELLS_LEGS_SOURCE,
      minzoom: HOVER_FROM,
      filter: NONE_LIT,
      paint: {
        'circle-color': INK,
        'circle-radius': 4,
        'circle-stroke-color': WELL_LEG_COLOURS.edge,
        'circle-stroke-width': 1.5,
      },
    });
  if (!map.getLayer(HOVER_SURFACE))
    map.addLayer({
      id: HOVER_SURFACE,
      type: 'symbol',
      source: WELLS_LEGS_SOURCE,
      minzoom: HOVER_FROM,
      filter: NONE_LIT,
      layout: {
        'icon-image': SQUARE_IMAGE_ID,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
}

/**
 * Draws these wells, replacing what was drawn; an empty list clears the map. `picked` is the UWI
 * of the well whose panel is open, drawn larger. Every layer of both ways to draw is made on the
 * first call, the dots first, so the layers drawn under the wells keep their place; the way not
 * chosen is hidden, and the lit leg is cleared by every redraw (its hit is of the last render).
 */
export function drawWells(
  map: WellsMap,
  wells: readonly WellRow[],
  picked: string | null = null,
  display: WellsDisplay = DEFAULT_DISPLAY,
  backdrop: Backdrop = 'light',
): LegsSummary {
  for (const status of ST37_STATUS_CLASSES) {
    const id = markImageId(status);
    const image = MARKS.get(status);
    if (image && !map.hasImage(id)) map.addImage(id, image, { pixelRatio: MARK_PIXEL_RATIO });
  }
  if (!map.hasImage(SQUARE_IMAGE_ID))
    map.addImage(SQUARE_IMAGE_ID, SQUARE, { pixelRatio: MARK_PIXEL_RATIO });
  // With the laterals, the legs' own layers draw the surface holes too; without them, the marks do
  // (F-502-2a).
  const legs = display.laterals;
  // A symbol switched off leaves its wells out whole, surface hole, line and bottom hole (F-512),
  // the picked well's too: the legend's total and the map agree (F-510-3b-R1-01).
  const hidden = hiddenNow(display);
  const drawnWells = hidden.size === 0 ? wells : wells.filter((w) => !hidden.has(wellSymbol(w)));
  const data = toFeatures(legs || !display.holes ? [] : drawnWells, true);
  const source = map.getSource(WELLS_SOURCE) as { setData(d: FeatureCollection): void } | undefined;
  if (source) source.setData(data);
  else map.addSource(WELLS_SOURCE, { type: 'geojson', data });
  const built = legs ? legFeatures(drawnWells, display.planned) : null;
  const legData = built?.data ?? { type: 'FeatureCollection' as const, features: [] };
  const legSource = map.getSource(WELLS_LEGS_SOURCE) as { setData(d: unknown): void } | undefined;
  if (legSource) legSource.setData(legData);
  else map.addSource(WELLS_LEGS_SOURCE, { type: 'geojson', data: legData });
  // The shading's points: the surface holes of the wells given, nothing when it is off.
  const shadeData = toFeatures(display.shade ? wells : []);
  const shadeSource = map.getSource(SHADE_SOURCE) as
    { setData(d: FeatureCollection): void } | undefined;
  if (shadeSource) shadeSource.setData(shadeData);
  else map.addSource(SHADE_SOURCE, { type: 'geojson', data: shadeData });
  if (!map.getLayer(SHADE_LAYER))
    map.addLayer({
      id: SHADE_LAYER,
      type: 'heatmap',
      source: SHADE_SOURCE,
      maxzoom: DETAIL_FULL,
      layout: { visibility: 'none' },
      paint: {
        'heatmap-weight': 1,
        'heatmap-intensity': 1,
        'heatmap-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          5,
          5.5,
          6,
          10,
          7,
          18,
          DETAIL_FULL,
          30,
        ],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], DETAIL_GONE, 1, DETAIL_FULL, 0],
        'heatmap-color': heatColour(backdrop),
      },
    });
  if (!map.getLayer(WELLS_LAYER))
    map.addLayer({
      id: WELLS_LAYER,
      type: 'symbol',
      source: WELLS_SOURCE,
      layout: {
        'icon-image': [
          'match',
          ['get', 'status'],
          ...ST37_STATUS_CLASSES.flatMap((s) => [s, markImageId(s)]),
          '',
        ],
        'icon-size': iconSize(picked),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  addLegLayers(map, picked);
  addLabelLayers(map);
  map.setPaintProperty(SHADE_LAYER, 'heatmap-color', heatColour(backdrop));
  drawn.set(map, { shade: display.shade, picked });
  paintLook(map, display, picked, backdrop);
  setLit(map, null);
  return built ? { paths: built.paths, planned: built.planned, omitted: built.omitted } : NO_LEGS;
}
