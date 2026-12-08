// A drawn section's look (F-502-2b; the layer editor's board): what it is coloured by, its size or
// line width, and its opacity. A setting of the layer, kept with the workspace in this page's memory.

import { LAYER_SWATCHES, WELL_SYMBOL_INK, type SwatchKey } from '../styles/tokens';

/**
 * Symbol: each surface hole the industry's symbol for its fluid and state (F-510-3b), the surface
 * holes' default; Status: each well its status's colour; One colour: every well the swatch's.
 */
export type ColourBy = 'symbol' | 'status' | 'one';

/** What each section may be drawn by: a lateral is a line, and has no symbol. */
export const HOLE_COLOURS: readonly ColourBy[] = ['symbol', 'status', 'one'];
export const LATERAL_COLOURS: readonly ColourBy[] = ['status', 'one'];

/** What a section's wells are labelled with (F-502-2c): nothing, or one field of the well. */
export type WellLabel = 'none' | 'uwi' | 'licence' | 'name' | 'operator';

/** The labels, in the board's order, with its names; Operator is the well's licensee. */
export const LABELS: readonly { key: WellLabel; name: string }[] = [
  { key: 'none', name: 'None' },
  { key: 'uwi', name: 'UWI' },
  { key: 'licence', name: 'Licence' },
  { key: 'name', name: 'Well name' },
  { key: 'operator', name: 'Operator' },
];

const isLabel = (v: unknown): v is WellLabel => LABELS.some((l) => l.key === v);

export interface Look {
  /** Symbol, Status or One colour (ColourBy); Symbol for the surface holes only. */
  colour: ColourBy;
  /** The swatch of One colour, kept while Status is chosen. */
  one: SwatchKey;
  /** The size (a mark's width) or the line width, in pixels, used once Auto is unticked. */
  size: number;
  /** Auto: drawn as by default. */
  auto: boolean;
  /** In per cent, 10 to 100 on steps of 5. */
  opacity: number;
  /** The label beside each surface hole or along each lateral; None draws none. */
  label: WellLabel;
}

/** The range of a size: a surface hole's width, or a lateral's line width. */
export interface SizeRange {
  min: number;
  max: number;
}

export const HOLE_SIZES: SizeRange = { min: 3, max: 14 };
export const LINE_WIDTHS: SizeRange = { min: 1, max: 6 };
/**
 * A symbol's fixed size, its widest ink (F-510-3b-D1-02): below 12 px the ring's stroke, a source's
 * centre and the gap between them fall under a pixel, and the shapes that tell the symbols apart are
 * lost; Auto draws about 16 px.
 */
export const SYMBOL_SIZES: SizeRange = { min: 12, max: 24 };

/** The size range a look takes: a symbol's own, else its section's. */
export const sizeRange = (look: Pick<Look, 'colour'>, section: SizeRange): SizeRange =>
  look.colour === 'symbol' ? SYMBOL_SIZES : section;

export const OPACITY_MIN = 10;
export const OPACITY_STEP = 5;

/**
 * The defaults: the surface holes as symbols (the owner, 2026-12-08, F-510-3), the laterals in one
 * colour, Black (the owner, 2026-12-08, F-512); Auto; fully opaque.
 */
export const DEFAULT_HOLES_LOOK: Look = {
  colour: 'symbol',
  one: 'blue',
  size: 6,
  auto: true,
  opacity: 100,
  label: 'none',
};
export const DEFAULT_LATERALS_LOOK: Look = {
  colour: 'one',
  one: 'black',
  size: 2,
  auto: true,
  opacity: 100,
  label: 'none',
};

export const SWATCH_KEYS = Object.keys(LAYER_SWATCHES) as SwatchKey[];

const isSwatch = (v: unknown): v is SwatchKey =>
  typeof v === 'string' && (SWATCH_KEYS as string[]).includes(v);

const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);

/**
 * The one way a look is made from the controls: the size a whole number within its range, the
 * opacity within 10 to 100 on steps of 5, the swatch one of the eight, the colour one the section
 * may take (`colours`). A number that is not one, or a swatch, a label or a colour not among them,
 * takes the default's value, so no value outside can reach the map.
 */
export function clampLook(
  look: Look,
  range: SizeRange,
  fallback: Look,
  colours: readonly ColourBy[] = LATERAL_COLOURS,
): Look {
  const size = Math.round(finite(look.size, fallback.size));
  const opacity = Math.round(finite(look.opacity, fallback.opacity) / OPACITY_STEP) * OPACITY_STEP;
  return {
    colour: colours.includes(look.colour) ? look.colour : fallback.colour,
    one: isSwatch(look.one) ? look.one : fallback.one,
    size: Math.min(range.max, Math.max(range.min, size)),
    auto: look.auto,
    opacity: Math.min(100, Math.max(OPACITY_MIN, opacity)),
    label: isLabel(look.label) ? look.label : fallback.label,
  };
}

export const sameLook = (a: Look, b: Look): boolean =>
  a.colour === b.colour &&
  a.one === b.one &&
  a.size === b.size &&
  a.auto === b.auto &&
  a.opacity === b.opacity &&
  a.label === b.label;

/** The swatch's colour when the look is One colour, else null (by status). */
export const oneColour = (look: Look): string | null =>
  look.colour === 'one' ? LAYER_SWATCHES[look.one].colour : null;

/**
 * The laterals' one colour as drawn on a base map, or null (by status): Black is white on Satellite,
 * as the symbols' ink (the owner, 2026-12-08, F-512). The map and the legend both take it from here,
 * so the key never differs from the lines (F-512-BOT-01).
 */
export const lineOneColour = (look: Look, backdrop: 'light' | 'satellite'): string | null =>
  look.colour === 'one' && look.one === 'black' && backdrop === 'satellite'
    ? WELL_SYMBOL_INK.satellite.ink
    : oneColour(look);

/**
 * How a bottom hole is drawn (F-512; the board "Wells: surface holes, laterals and bottom holes"):
 * a dot in the laterals' colour, the default; its well's symbol smaller; or its well's symbol in grey.
 */
export type BottomsLook = 'dot' | 'small' | 'grey';

export const BOTTOMS_LOOKS: readonly { key: BottomsLook; name: string }[] = [
  { key: 'dot', name: 'Dot' },
  { key: 'small', name: 'Small symbol' },
  { key: 'grey', name: 'Grey symbol' },
];

export const DEFAULT_BOTTOMS_LOOK: BottomsLook = 'dot';

/** A bottom hole's look, a value that is not one taking the default's. */
export const bottomsLookOf = (v: unknown): BottomsLook =>
  BOTTOMS_LOOKS.some((b) => b.key === v) ? (v as BottomsLook) : DEFAULT_BOTTOMS_LOOK;
