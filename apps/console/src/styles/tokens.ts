// The console's design tokens (F-456-4), in the three layers of "The palette"
// (docs/DESIGN_REFERENCES.md; the frozen boards docs/design/console/): raw values, roles built from
// them, and pieces built from roles. Screens use roles and pieces only, through the CSS custom
// properties `applyTokens` sets; no other file of src/ holds a colour (tokens.test.ts).

import type { St37StatusClass } from '@grain/domain';

import type { BaseMapKind } from '../map/baseMap';

/**
 * Layer 1: raw values. One grey scale, the data colours, and two pale blues for the selection only
 * (F-502-1; the owner, 2026-12-08: "a nice blue colour like figma"): never a status or data colour.
 */
export const RAW = {
  grey0: '#FFFFFF',
  /** Under the pointer on the home page (F-541), where blue text keeps AA. */
  grey25: '#FAFAFA',
  grey50: '#F7F7F7',
  grey100: '#F4F4F4',
  grey200: '#E5E5E5',
  grey300: '#D2D2D2',
  grey400: '#A6A6A6',
  /** The line at the month read on a chart (F-558-9; its board). */
  grey450: '#8A8A8A',
  grey500: '#7A7A7A',
  grey600: '#5E5E5E',
  grey800: '#2A2A2A',
  grey950: '#111111',
  /** The main button under the pointer (F-551). */
  blue700: '#2A64C8',
  blue100: '#DCE9FC',
  blue50: '#EEF4FD',
  /** The home page's blue on its black menu, where data 2 falls short of AA (F-541). */
  blue300: '#8DB4F5',
  shadeInkLight: '#0D0600',
  shadeInkSatellite: '#E6E4E2',
  data1: '#E4572E',
  data2: '#2F6FDE',
  data3: '#1F9D6B',
  data4: '#8B5CF6',
  data5: '#E0A100',
  dataOther: '#7A828E',
  green: '#1F7A4D',
  // The seven well statuses (the owner, 2026-12-05, "Build it from version 1796435451-7dc5";
  // docs/design/console/well-statuses-1796435451-7dc5.dc.html).
  wellProducing: '#1F9D6B',
  wellAwaiting: '#1F4FB8',
  wellDrilling: '#5ED1F0',
  wellInactive: '#F2C200',
  wellSuspended: '#B42318',
  wellAbandoned: '#4A4F57',
  wellLicensed: '#9AA1AB',
  // Each status's tag in a panel or table: its ground and its text (the same board).
  tagProducingGround: '#E3F1E8',
  tagProducingText: '#176B45',
  tagAwaitingGround: '#E6EEFB',
  tagAwaitingText: '#1F4FB8',
  tagDrillingGround: '#DFF5FC',
  tagDrillingText: '#0B6A85',
  tagInactiveGround: '#FBF1D9',
  tagInactiveText: '#6B4B00',
  tagSuspendedGround: '#FBE4E2',
  tagSuspendedText: '#9A1D14',
  goodTint: '#CBF4C9',
  goodText: '#0E6245',
  tagAbandonedGround: '#EEEFF1',
  tagAbandonedText: '#3A3F47',
  tagLicensedGround: '#F4F4F4',
  tagLicensedText: '#5E5E5E',
  // The "Preliminary" tag (the map workspace's board).
  // The words a source is read for, marked on its page (F-552; the board).
  marker: '#FFE27A',
  amberTint: '#FBF1D9',
  amberText: '#6B4B00',
  // The kinds of change on the home page (F-541-2; the canvas's board "7.", Home23).
  blueText: '#1C4F94',
  violetTint: '#EDE7FD',
  violetText: '#5B34C4',
  goldTint: '#FCEBC5',
  goldText: '#7A4B00',
  // A well's product as a tag, on a tint of its colour on the map (F-556).
  oilTint: '#F1EAE6',
  oilText: '#5C3D2E',
  gasTint: '#FDEBDD',
  gasText: '#9A3B06',
  // The Light base map as the map workspace's board draws it.
  mapLand: '#EEF0EA',
  mapGreen: '#DFE8D6',
  mapWater: '#BFD6E5',
  mapRoad: '#FFFFFF',
  // A page's map with hills (F-562; the board "Hills, and the i", strength A).
  terrainWood: '#C6E4C2',
  terrainGrass: '#D5EACE',
  terrainOpen: '#E4EED6',
  terrainBare: '#F1EFED',
  terrainSnow: '#E8F0F4',
  terrainWater: '#A2D2F0',
  terrainWaterEdge: '#9FC4DE',
  terrainRoad: '#B4B5CC',
  // The township grid's line on the Light map (the board).
  mapGrid: '#BDC2B6',
  // The Satellite choice's small picture in the map type menu (the board).
  thumbSatelliteLand: '#56634B',
  thumbSatelliteWater: '#2D4757',
  // The seven swatches of a layer's "One colour" (F-502-2b; the layer editor's board).
  swatchBlue: '#2F6FDE',
  swatchOrange: '#E4572E',
  // Magenta in Green's place, which was the producing status's own colour (the owner, 2026-12-08).
  swatchMagenta: '#C2378A',
  swatchPurple: '#8B5CF6',
  swatchOchre: '#C98A00',
  swatchTeal: '#0F8B8D',
  swatchGraphite: '#2A2A2A',
  // What a pipeline carries (F-515; the old map's seven colours, the owner's answer 4, and "Not
  // stated" from the approved board, docs/design/console/map-pipelines-1796778545-7ba1.dc.html).
  pipeGas: '#E8590C',
  pipeSourGas: '#C2255C',
  pipeEffluent: '#2B8A3E',
  pipeCrude: '#5C3D2E',
  pipeProducts: '#7048E8',
  pipeWater: '#1C7ED6',
  pipeOther: '#868E96',
  pipeNotStated: '#C4C9CF',
  // A well left out of the comparison, on a parcel's map and in its key (F-558-9; its board).
  wellLeft: '#C4C7C0',
  // The ring of a well that mixes zones (F-569-5c; docs/design/console/parcel-frame-wells-near-zones-1798866164-9a23.dc.html).
  wellMixed: '#8A8D86',
  wellMixedLine: '#A3A69F',
  // The rock's depth or thickness, light to dark (F-558-7; the board
  // docs/design/console/parcel-frame-rights-1798699731-b763.dc.html).
  rock1: '#F4EEE4',
  rock2: '#E6D9C3',
  rock3: '#D4BF9D',
  rock4: '#BC9F75',
  rock5: '#9C7B52',
  rock6: '#775A39',
  // Pipelines over the Satellite picture, lighter than on the Light map (the same board).
  satelliteGas: '#FF8A3D',
  satelliteOil: '#B98A6B',
  satelliteWater: '#58B7FF',
  // What only the picture shows, a reserve's edge, and the picture behind a mark in the key and the
  // tables (F-557-6; the board docs/design/console/parcel-access-1798678164-b6e7.dc.html).
  satelliteSeen: '#FF6FAE',
  satelliteReserve: '#FFD84D',
  satelliteGround: '#3F5138',
} as const;

/**
 * The darkest part of the Satellite picture that the glass is checked over: black, as the imagery
 * has no floor (a dark forest, a lake at night; F-469-D1-01). Not a colour of the interface.
 */
export const SATELLITE_DARKEST = '#000000';

/** Layer 2: roles. */
export const ROLES = {
  ground: RAW.grey50,
  panel: RAW.grey0,
  tint: RAW.grey100,
  line: RAW.grey200,
  lineStrong: RAW.grey300,
  text: RAW.grey800,
  /** What leads on a parcel's page (F-557): its name, a part's name, an answer. */
  textStrong: RAW.grey950,
  textQuiet: RAW.grey600,
  /** The main button, and what is ticked or switched on (F-551): the blue of all that is clickable. */
  action: RAW.data2,
  actionHover: RAW.blue700,
  actionText: RAW.grey0,
  selected: RAW.data2,
  /** A row picked in the layers column (F-502-1), and the rows under it, a paler blue. */
  selectedRow: RAW.blue100,
  selectedRowInner: RAW.blue50,
  /** What can be clicked and what is chosen, on every page (F-541; the map too since F-551). */
  link: RAW.data2,
  /** What the pointer is on (F-541). */
  hover: RAW.grey25,
  /** What removes something, in a menu (F-551). */
  danger: RAW.wellSuspended,
  /** What shadows, pressed rows and dividers are made of. */
  shade: RAW.grey950,
  focus: RAW.data2,
  positive: RAW.green,
  avatar: RAW.grey800,
  glass: RAW.grey0,
  /** Behind the words marked in a source (F-552). */
  marked: RAW.marker,
  preliminaryTint: RAW.amberTint,
  preliminaryText: RAW.amberText,
  // The well's oil chart (F-456-8; the board): a month's bar, and a preliminary month's hatching.
  chartBar: RAW.grey800,
  chartPreliminary: RAW.grey400,
  chartPreliminaryAlt: RAW.grey300,
  /** The preliminary bar's edge, so its shape stands at 3:1 on the glass. */
  chartPreliminaryEdge: RAW.grey500,
} as const;

/**
 * The liquid glass (F-469; the owner, 2026-12-05): its white over each base map, 70 % on Light (the
 * owner, 2026-12-07, F-493: "Make the glass effect 70% white across all components"; 30 % before,
 * F-474) and 86 % over the darker Satellite picture, so quiet text and the preliminary bar's edge
 * keep their contrast over a black picture with no blur at all (F-469-D1-01).
 */
export const GLASS_ALPHA = { light: 0.7, satellite: 0.86 } as const;
/**
 * The Light glass's white where the browser applies no backdrop filter (F-473): with no blur the
 * grid's stroke stays sharp under the text, so the fill is more opaque than the Light glass (50 %
 * while that was 30 %; 80 % since F-493 made it 70 %).
 */
export const GLASS_ALPHA_NO_FILTER = 0.8;
/**
 * The layers column's glass (F-491): a plain glass, the map blurred behind it, 50 % white at first
 * and, with every glass, 70 % since F-493 (the owner, 2026-12-07); on Satellite, the floating
 * panels' own white.
 */
export const GLASS_COLUMN_ALPHA = GLASS_ALPHA.light;
export const GLASS_BLUR_PX = 16;
/** What the glass does to the map behind it: blurred, more colour, brighter (the board). */
export const GLASS_FILTER = `blur(${String(GLASS_BLUR_PX)}px) saturate(2.2) brightness(1.1) contrast(1.05)`;
/**
 * A row pressed or chosen on glass (a search result picked with the arrows, a layer menu item) is
 * lit, white over the glass, not darkened, so its quiet text keeps 4.5:1 (F-469-D1-02).
 */
export const GLASS_PRESSED_ALPHA = 0.5;

/** The data colours, in their order of use; "other" is for everything past the fifth. */
export const DATA_COLOURS = [RAW.data1, RAW.data2, RAW.data3, RAW.data4, RAW.data5] as const;
export const DATA_OTHER = RAW.dataOther;

/**
 * Each well status's colour, by the Worker's class (F-456-5-D1-06: named one by one, so a colour
 * cannot slide onto another status). Every mark sits in a white ring inside a thin black edge.
 */
export const WELL_STATUS_COLOURS: Record<St37StatusClass, string> = {
  producing: RAW.wellProducing,
  awaiting: RAW.wellAwaiting,
  drilling: RAW.wellDrilling,
  inactive: RAW.wellInactive,
  suspended: RAW.wellSuspended,
  abandoned: RAW.wellAbandoned,
  licensed: RAW.wellLicensed,
};

/** How a parcel stands, and what could stop a bid for it (F-556; F-558, its approved board). */
export const STANDING_TAGS = {
  good: { ground: RAW.goodTint, text: RAW.goodText },
  stop: { ground: RAW.tagSuspendedGround, text: RAW.tagSuspendedText },
} as const;

/** The kinds of change on the home page: each its own icon on its tint, never the colour alone (F-541-2, F-545). */
export const CHANGE_TAGS = {
  licence: { ground: RAW.violetTint, text: RAW.violetText },
  rig: { ground: RAW.goldTint, text: RAW.goldText },
  result: { ground: RAW.tagProducingGround, text: RAW.tagProducingText },
} as const;

/** Each status's tag in a panel or table (the board of the seven statuses): its word on a tint. */
export const WELL_STATUS_TAGS: Record<St37StatusClass, { ground: string; text: string }> = {
  producing: { ground: RAW.tagProducingGround, text: RAW.tagProducingText },
  awaiting: { ground: RAW.tagAwaitingGround, text: RAW.tagAwaitingText },
  drilling: { ground: RAW.tagDrillingGround, text: RAW.tagDrillingText },
  inactive: { ground: RAW.tagInactiveGround, text: RAW.tagInactiveText },
  suspended: { ground: RAW.tagSuspendedGround, text: RAW.tagSuspendedText },
  abandoned: { ground: RAW.tagAbandonedGround, text: RAW.tagAbandonedText },
  licensed: { ground: RAW.tagLicensedGround, text: RAW.tagLicensedText },
};

/**
 * The wells' zoomed-out shading (F-475-4): its ink on each base map, and its weakest and strongest
 * strength (the board's), as the map's heatmap and the legend's swatch read them.
 */
export const SHADE_INK = { light: RAW.shadeInkLight, satellite: RAW.shadeInkSatellite } as const;
export const SHADE_ALPHA = { low: 0.04, high: 0.27 } as const;

/** The shading's ink at a strength, as the `rgba(…)` Mapbox reads. */
export function shadeRgba(backdrop: 'light' | 'satellite', alpha: number): string {
  return rgbaOf(SHADE_INK[backdrop], alpha);
}

/**
 * The Pipelines layer's one colour (F-456-10): grey since F-551, as on the parcel page, so that a
 * colour on a line always says what it carries. The map's line, the row's swatch and the legend's
 * swatch read this one value.
 */
export const PIPELINE_COLOUR = RAW.grey500;

/**
 * Each kind of pipeline by what it carries (F-515): the map's line, the column's and the legend's
 * swatches read these values. "Not stated" is a line whose file gives no substance (rule 6).
 */
export const PIPELINE_KIND_COLOURS = {
  gas: RAW.pipeGas,
  sour_gas: RAW.pipeSourGas,
  effluent: RAW.pipeEffluent,
  crude: RAW.pipeCrude,
  products: RAW.pipeProducts,
  water: RAW.pipeWater,
  other: RAW.pipeOther,
  none: RAW.pipeNotStated,
} as const;

/**
 * The Land sales layer (F-456-11), as the board draws it: a parcel's edge in dark grey and its
 * fill the same at 8% (the owner, 2026-12-05: off at start, dark grey); far out, a dot in the same
 * grey with a white edge, so it shows on the Satellite map. The map, the row's swatch and the
 * legend's swatch read these values.
 */
export const LAND_SALE_COLOUR = RAW.grey800;
export const LAND_SALE_FILL_OPACITY = 0.08;
export const LAND_SALE_DOT_EDGE = RAW.grey0;

/**
 * The township grid (F-456-12), as the board draws it: a thin dashed line, light grey on the Light
 * map and faint white on the Satellite map, so it stays under every layer's own marks. The map's
 * line reads these values; the row's and the legend's square read the dashed edge (`--grid-edge`).
 */
export const GRID_COLOUR = {
  light: RAW.mapGrid,
  satellite: 'rgba(255, 255, 255, 0.35)',
} as const;
export const GRID_WIDTH = 1;
export const GRID_DASH = [3, 4] as const;
export const GRID_SWATCH_EDGE = RAW.grey500;

/**
 * The formations' outlines (F-475-5a), each in its own colour, one set for the Light map and one
 * for the Satellite map: the old map's (`FORMATION_COLOURS`), so the outlines read as before. The
 * zones' soft shading is one ink on each map.
 */
export const FORMATION_COLOURS: Record<BaseMapKind, Record<string, string>> = {
  light: {
    wilrich: '#0f766e',
    'north-nordegg': '#6d28d9',
    montney: '#c2410c',
    'basal-banff-exshaw': '#a16207',
    muskwa: '#be185d',
    duvernay: '#44403c',
    'horseshoe-canyon': '#4d7c0f',
    cardium: '#0369a1',
    'second-white-specks': '#475569',
    dunvegan: '#047857',
    viking: '#4338ca',
    'spirit-river': '#a21caf',
    mannville: '#854d0e',
    clearwater: '#0e7490',
    bluesky: '#1d4ed8',
    'rock-creek': '#be123c',
    halfway: '#991b1b',
    doig: '#7e22ce',
    wabamun: '#15803d',
    nisku: '#9a3412',
    leduc: '#8b5cf6',
    'beaverhill-lake': '#0c4a6e',
  },
  satellite: {
    wilrich: '#5eead4',
    'north-nordegg': '#c4b5fd',
    montney: '#fdba74',
    'basal-banff-exshaw': '#fde047',
    muskwa: '#f9a8d4',
    duvernay: '#e7e5e4',
    'horseshoe-canyon': '#bef264',
    cardium: '#7dd3fc',
    'second-white-specks': '#cbd5e1',
    dunvegan: '#6ee7b7',
    viking: '#a5b4fc',
    'spirit-river': '#f0abfc',
    mannville: '#fef08a',
    clearwater: '#67e8f9',
    bluesky: '#93c5fd',
    'rock-creek': '#fda4af',
    halfway: '#fca5a5',
    doig: '#d8b4fe',
    wabamun: '#86efac',
    nisku: '#fed7aa',
    leduc: '#ddd6fe',
    'beaverhill-lake': '#bae6fd',
  },
};
export const FORMATION_ZONE_INK: Record<BaseMapKind, string> = {
  light: '#44403c',
  satellite: '#e7e5e4',
};

/** The parcels on the home page's map (F-541): those in view, and the sale's others. */
export const PARCEL_COLOURS = {
  shown: ROLES.link,
  other: RAW.grey500,
  /** The one a parcel's page is about, on that page's own map (F-556). */
  own: RAW.grey950,
} as const;

/**
 * What lies around a parcel, on its own page's map (F-550): the producing wells by what they produce,
 * the new licences' rings and the pipelines. The map and its key read these values. Oil and gas have
 * their pipelines' own colours, so green says "producing" only (F-551).
 */
export const AROUND_COLOURS = {
  oil: RAW.pipeCrude,
  gas: RAW.pipeGas,
  other: RAW.grey500,
  licence: RAW.grey600,
  pipeline: RAW.grey500,
} as const;

/** A well of a zone not compared, on the map of Wells and in its key (F-558-9). */
export const WELL_LEFT = RAW.wellLeft;
/** The ring of a well that mixes zones, hollow on the map and in its key (F-569-5c). */
export const WELL_MIXED = RAW.wellMixed;
/** The line it was drilled, under its ring. */
export const WELL_MIXED_LINE = RAW.wellMixedLine;

/**
 * The map of each part of a parcel's page (F-554). The holders of land, the four with most of it near
 * the parcel in this order and grey for the others: the data colours but the second, which is the
 * parcel's own blue. The map and its key read these values.
 */
export const HOLDER_COLOURS = [RAW.data5, RAW.data1, RAW.data3, RAW.data4] as const;
export const HOLDER_OTHER = RAW.dataOther;
/** What is held on the parcel itself, on the map of one zone (F-558-7). */
export const HOLDER_OWN = RAW.grey300;
/** Sand to brown, the darker the deeper or the thicker. */
export const ROCK_BANDS = [
  RAW.rock1,
  RAW.rock2,
  RAW.rock3,
  RAW.rock4,
  RAW.rock5,
  RAW.rock6,
] as const;
/** What a pipeline carries, over the Satellite picture. */
export const SATELLITE_PIPES = {
  gas: RAW.satelliteGas,
  oil: RAW.satelliteOil,
  water: RAW.satelliteWater,
  other: RAW.grey300,
} as const;
export const VIEW_COLOURS = {
  parcel: PARCEL_COLOURS.own,
  /** Under a line or a name, so that it reads over anything. */
  casing: RAW.grey0,
  casingSatellite: RAW.grey950,
  /** The names on the land, and the parcel's own. */
  name: ROLES.text,
  parcelName: RAW.grey950,
  /** What is picked. */
  picked: { light: RAW.grey950, satellite: RAW.grey0 },
  private: RAW.grey400,
  /** Land with no surface access (F-555), over the Satellite picture. */
  closed: ROLES.danger,
  /** On Alberta's map, or with a well listed; and what only the picture shows (F-557-6). */
  road: RAW.grey0,
  seen: RAW.satelliteSeen,
  /** A First Nations reserve. */
  reserve: RAW.satelliteReserve,
} as const;
/** The Satellite picture is dimmed this much, so that what is drawn over it reads. */
export const SATELLITE_DIM = 0.18;

/** The home page's side menu (F-539): white, or black when the person chooses it. */
export const MENU_THEMES = {
  white: {
    ground: RAW.grey0,
    text: RAW.grey800,
    active: RAW.grey800,
    quiet: RAW.grey600,
    tint: RAW.grey100,
    edge: RAW.grey200,
  },
  black: {
    ground: RAW.grey950,
    text: RAW.grey0,
    active: RAW.blue300,
    quiet: RAW.grey400,
    tint: RAW.grey800,
    edge: RAW.grey800,
  },
} as const;

export type MenuTheme = keyof typeof MENU_THEMES;

/** A menu theme as the custom properties the home page's menu reads. */
export function menuProperties(theme: MenuTheme): Record<string, string> {
  return Object.fromEntries(
    Object.entries(MENU_THEMES[theme]).map(([name, value]) => [
      `--menu-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
      value,
    ]),
  );
}

/** The swatches of a layer's "One colour" (F-502-2b), in the board's order, named one by one. */
export const LAYER_SWATCHES = {
  // Black, the laterals' default (F-512): a line or bottom-hole dot in it is drawn white on
  // Satellite, as the symbols' ink is (wells/mapLayer.ts, lineColour).
  black: { name: 'Black', colour: RAW.grey950 },
  blue: { name: 'Blue', colour: RAW.swatchBlue },
  orange: { name: 'Orange', colour: RAW.swatchOrange },
  magenta: { name: 'Magenta', colour: RAW.swatchMagenta },
  purple: { name: 'Purple', colour: RAW.swatchPurple },
  ochre: { name: 'Ochre', colour: RAW.swatchOchre },
  teal: { name: 'Teal', colour: RAW.swatchTeal },
  graphite: { name: 'Graphite', colour: RAW.swatchGraphite },
} as const;

export type SwatchKey = keyof typeof LAYER_SWATCHES;

/** A well mark's two rings: the white ring and the thin black edge outside it. */
export const WELL_MARK_RINGS = { inner: RAW.grey0, edge: RAW.grey950 } as const;

/**
 * A well's symbol in the Symbol look (F-510-3b; the board "Wells drawn as symbols"): one ink, black
 * on the Light map and white on Satellite, with a thin halo of the other tone so a symbol reads over
 * roads and water. The legend, on its white glass, draws the Light ink without the halo.
 */
export const WELL_SYMBOL_INK = {
  light: { ink: RAW.grey950, halo: RAW.grey0 },
  satellite: { ink: RAW.grey0, halo: RAW.grey950 },
  // A bottom hole drawn as its well's symbol in grey (F-512), told apart from the surface hole.
  greyLight: { ink: RAW.grey500, halo: RAW.grey0 },
  greySatellite: { ink: RAW.grey300, halo: RAW.grey950 },
} as const;

/** A lit leg's ink, a surface dot's white edge, and the colour of a status not known (F-475-3). */
export const WELL_LEG_COLOURS = {
  ink: RAW.grey950,
  edge: RAW.grey0,
  unknown: RAW.grey500,
} as const;

/** A well's label on the map (F-502-2c; the board's): dark text in a white halo, on either map. */
export const WELL_LABEL_COLOURS = {
  text: RAW.grey800,
  halo: RAW.grey0,
} as const;

/** The Light base map's own colours, set on Mapbox's Light style (map/baseMap.ts). */
export const BASE_MAP_LIGHT = {
  land: RAW.mapLand,
  green: RAW.mapGreen,
  water: RAW.mapWater,
  road: RAW.mapRoad,
} as const;

/** A page's own map, set on Mapbox's Streets style (F-562, map/baseMap.ts): wells and parcels stand in their white edge on it. */
export const BASE_MAP_TERRAIN = {
  wood: RAW.terrainWood,
  grass: RAW.terrainGrass,
  open: RAW.terrainOpen,
  bare: RAW.terrainBare,
  snow: RAW.terrainSnow,
  water: RAW.terrainWater,
  waterEdge: RAW.terrainWaterEdge,
  road: RAW.terrainRoad,
} as const;

function rgbaOf(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${String((n >> 16) & 255)}, ${String((n >> 8) & 255)}, ${String(n & 255)}, ${String(alpha)})`;
}
const rgba = rgbaOf;

/**
 * Layer 3: pieces, and the roles as CSS custom properties. The only place a colour value becomes
 * CSS; the style sheets read these names.
 */
export function cssProperties(): Record<string, string> {
  return {
    '--ground': ROLES.ground,
    '--panel': ROLES.panel,
    '--tint': ROLES.tint,
    '--line': ROLES.line,
    '--line-strong': ROLES.lineStrong,
    '--text': ROLES.text,
    '--text-strong': ROLES.textStrong,
    '--text-quiet': ROLES.textQuiet,
    '--action': ROLES.action,
    '--action-text': ROLES.actionText,
    '--selected': ROLES.selected,
    '--selected-row': ROLES.selectedRow,
    '--selected-row-inner': ROLES.selectedRowInner,
    '--link': ROLES.link,
    '--hover': ROLES.hover,
    '--danger': ROLES.danger,
    '--action-hover': ROLES.actionHover,
    '--field-on-glass': rgba(ROLES.glass, 0.75),
    '--focus': ROLES.focus,
    '--positive': ROLES.positive,
    '--avatar': ROLES.avatar,
    '--change-licence-tint': CHANGE_TAGS.licence.ground,
    '--change-licence-text': CHANGE_TAGS.licence.text,
    '--change-rig-tint': CHANGE_TAGS.rig.ground,
    '--change-rig-text': CHANGE_TAGS.rig.text,
    '--change-result-tint': CHANGE_TAGS.result.ground,
    '--change-result-text': CHANGE_TAGS.result.text,
    // A parcel's page (F-556): what stops a bid, a well's product, a well drilled and waiting, what is good.
    '--stop-tint': STANDING_TAGS.stop.ground,
    '--stop-text': STANDING_TAGS.stop.text,
    '--good-tint': STANDING_TAGS.good.ground,
    '--good-text': STANDING_TAGS.good.text,
    '--oil-tint': RAW.oilTint,
    '--oil-text': RAW.oilText,
    '--gas-tint': RAW.gasTint,
    '--gas-text': RAW.gasText,
    '--waiting-tint': RAW.tagAbandonedGround,
    '--waiting-text': RAW.tagAbandonedText,
    '--good': RAW.data3,
    '--marked': ROLES.marked,
    '--preliminary-tint': ROLES.preliminaryTint,
    '--preliminary-text': ROLES.preliminaryText,
    '--chart-preliminary': `repeating-linear-gradient(135deg, ${ROLES.chartPreliminary} 0 3px, ${ROLES.chartPreliminaryAlt} 3px 6px)`,
    '--chart-bar': ROLES.chartBar,
    '--chart-preliminary-edge': ROLES.chartPreliminaryEdge,
    '--pressed': rgba(ROLES.shade, 0.08),
    '--divider-on-glass': rgba(ROLES.shade, 0.12),
    '--pressed-on-glass': rgba(ROLES.glass, GLASS_PRESSED_ALPHA),
    // The glass: a shine from the top left (and a fainter one at the bottom right) over its white.
    '--glass': `radial-gradient(120% 80% at 18% -10%, ${rgba(ROLES.glass, 0.55)}, ${rgba(ROLES.glass, 0)} 55%), radial-gradient(90% 60% at 100% 110%, ${rgba(ROLES.glass, 0.28)}, ${rgba(ROLES.glass, 0)} 60%), ${rgba(ROLES.glass, GLASS_ALPHA.light)}`,
    '--glass-satellite': `radial-gradient(120% 80% at 18% -10%, ${rgba(ROLES.glass, 0.5)}, ${rgba(ROLES.glass, 0)} 55%), ${rgba(ROLES.glass, GLASS_ALPHA.satellite)}`,
    '--glass-no-filter': rgba(ROLES.glass, GLASS_ALPHA_NO_FILTER),
    '--glass-column': rgba(ROLES.glass, GLASS_COLUMN_ALPHA),
    '--glass-column-satellite': rgba(ROLES.glass, GLASS_ALPHA.satellite),
    '--glass-filter': GLASS_FILTER,
    // Its rim (brightest at the top left and the bottom right), inner glow, hairline and lift.
    '--glass-edge': [
      `inset 1.5px 1.5px 0 ${rgba(ROLES.glass, 0.95)}`,
      `inset -1px -1px 0 ${rgba(ROLES.glass, 0.45)}`,
      `inset 0 0 22px ${rgba(ROLES.glass, 0.45)}`,
      `inset 0 -10px 18px -12px ${rgba(ROLES.shade, 0.1)}`,
      `0 0 0 0.5px ${rgba(ROLES.shade, 0.1)}`,
      `0 4px 10px -4px ${rgba(ROLES.shade, 0.14)}`,
      `0 24px 48px -20px ${rgba(ROLES.shade, 0.3)}`,
    ].join(', '),
    // A mask that keeps everything: only its alpha counts (the rim keeps its 1 px ring with it).
    '--mask-fill': `linear-gradient(${ROLES.text} 0 0)`,
    '--glass-rim': `linear-gradient(135deg, ${rgba(ROLES.glass, 1)} 0%, ${rgba(ROLES.glass, 0.15)} 35%, ${rgba(ROLES.glass, 0)} 55%, ${rgba(ROLES.glass, 0.2)} 75%, ${rgba(ROLES.glass, 0.85)} 100%)`,
    '--menu-shadow': `16px 0 32px -16px ${rgba(ROLES.shade, 0.22)}`,
    '--scrim': rgba(ROLES.shade, 0.24),
    // Behind a box over the page (F-558, the approved board).
    '--veil': rgba(ROLES.shade, 0.44),
    '--drawer-shadow': `0 16px 48px ${rgba(ROLES.shade, 0.22)}, 0 0 0 1px ${rgba(ROLES.shade, 0.06)}`,
    '--shade-low': shadeRgba('light', SHADE_ALPHA.low),
    '--shade-high': shadeRgba('light', SHADE_ALPHA.high),
    '--shade-sat-low': shadeRgba('satellite', SHADE_ALPHA.low),
    '--shade-sat-high': shadeRgba('satellite', SHADE_ALPHA.high),
    '--pipeline-line': PIPELINE_COLOUR,
    '--pipeline-kinds': `linear-gradient(90deg, ${PIPELINE_KIND_COLOURS.gas} 0 33%, ${PIPELINE_KIND_COLOURS.effluent} 33% 67%, ${PIPELINE_KIND_COLOURS.water} 67%)`,
    '--land-sale-edge': LAND_SALE_COLOUR,
    '--around-oil': AROUND_COLOURS.oil,
    '--around-gas': AROUND_COLOURS.gas,
    '--around-other': AROUND_COLOURS.other,
    '--well-mixed': WELL_MIXED,
    '--around-licence': AROUND_COLOURS.licence,
    '--around-pipeline': AROUND_COLOURS.pipeline,
    '--holder-hatch': `repeating-linear-gradient(135deg, ${VIEW_COLOURS.private} 0 1px, ${ROLES.panel} 1px 4px)`,
    '--closed-stripes': `repeating-linear-gradient(135deg, ${VIEW_COLOURS.closed} 0 2px, ${ROLES.panel} 2px 4px)`,
    '--road-mark': VIEW_COLOURS.road,
    '--seen-mark': VIEW_COLOURS.seen,
    '--reserve-mark': VIEW_COLOURS.reserve,
    '--picture-ground': RAW.satelliteGround,
    '--holder-stripes': `repeating-linear-gradient(135deg, ${HOLDER_COLOURS[2]} 0 3px, ${HOLDER_COLOURS[1]} 3px 6px)`,
    '--mark-quiet': RAW.grey400,
    '--bar': RAW.grey500,
    '--now-line': RAW.grey450,
    '--control-shadow': `0 0 0 1px ${ROLES.line}, 0 1px 1.5px ${rgba(ROLES.shade, 0.16)}`,
    '--list-shadow': `0 0 0 1px ${ROLES.line}, 0 8px 24px ${rgba(ROLES.shade, 0.14)}`,
    '--box-shadow': `0 8px 24px ${rgba(ROLES.shade, 0.12)}`,
    '--grid-edge': GRID_SWATCH_EDGE,
    '--land-sale-fill': rgba(LAND_SALE_COLOUR, LAND_SALE_FILL_OPACITY),
    '--map-land': BASE_MAP_LIGHT.land,
    '--map-thumb-light': `linear-gradient(135deg, ${RAW.mapLand} 50%, ${RAW.mapWater} 50%)`,
    '--map-thumb-satellite': `linear-gradient(135deg, ${RAW.thumbSatelliteLand} 50%, ${RAW.thumbSatelliteWater} 50%)`,
  };
}

/** Sets the tokens on the page's root element, before the first render. */
export function applyTokens(root: HTMLElement): void {
  for (const [name, value] of Object.entries(cssProperties())) root.style.setProperty(name, value);
}
