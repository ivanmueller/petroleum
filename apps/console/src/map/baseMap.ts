// The base map (F5): Mapbox's Light and Satellite maps, from the browser with the app's own public
// token (the contract, section 3). The Light map takes the board's land and water colours; its
// roads, borders and labels stay Mapbox's own. A map in a page (the home page's, a parcel's) draws
// Mapbox's Streets map in its place, which carries the hills, woods and fields, in calmer colours
// (F-562). Mapbox's credit is on every map (AGENTS.md, rule 4).

import type { ExpressionSpecification } from 'mapbox-gl';

import { BASE_MAP_LIGHT, BASE_MAP_TERRAIN } from '../styles/tokens';

export type BaseMapKind = 'light' | 'satellite';

export const MAP_STYLES: Record<BaseMapKind, string> = {
  light: 'mapbox://styles/mapbox/light-v11',
  satellite: 'mapbox://styles/mapbox/satellite-streets-v12',
};

/** The light map of a page: Streets, for its hills and land cover. */
export const TERRAIN_STYLE = 'mapbox://styles/mapbox/streets-v12';

/** The style a map draws: Satellite is the same in a page. */
export function styleOf(kind: BaseMapKind, embedded: boolean): string {
  return embedded && kind === 'light' ? TERRAIN_STYLE : MAP_STYLES[kind];
}

/** Where the map opens: the province of Alberta. */
export const OPENING_VIEW = { center: [-114.5, 54.5] as [number, number], zoom: 4.6 };

/** The token from the build, or null: a secret token never reaches here (vite.config.ts). */
export function mapToken(value: string | undefined): string | null {
  const token = value?.trim();
  return token?.startsWith('pk.') ? token : null;
}

interface Paint {
  layer: string;
  property: string;
  /** A colour or an opacity, or Mapbox's expression that chooses one. */
  value: string | number | ExpressionSpecification;
}

const paintOf = (colours: { land: string; green: string; water: string }): readonly Paint[] => [
  { layer: 'land', property: 'background-color', value: colours.land },
  { layer: 'landcover', property: 'fill-color', value: colours.green },
  { layer: 'national-park', property: 'fill-color', value: colours.green },
  { layer: 'water', property: 'fill-color', value: colours.water },
  { layer: 'waterway', property: 'line-color', value: colours.water },
];

/** The paint changes that give Mapbox's Light map the board's colours, by the style's layer IDs. */
export const LIGHT_PAINT = paintOf(BASE_MAP_LIGHT);

const T = BASE_MAP_TERRAIN;
/** Streets draws its large roads in orange and yellow, which are the wells' colours here. */
const LARGE_ROADS = ['road', 'bridge', 'tunnel'].flatMap((where) => [
  `${where}-motorway-trunk`,
  `${where}-major-link`,
  `${where}-primary`,
]);

/** The colours of a map in a page, by the Streets style's layer IDs (F-562). */
export const TERRAIN_PAINT: readonly Paint[] = [
  { layer: 'land', property: 'background-color', value: T.bare },
  {
    layer: 'landcover',
    property: 'fill-color',
    // prettier-ignore
    value: ['match', ['get', 'class'], 'wood', T.wood, 'crop', T.open, 'snow', T.snow, T.grass],
  },
  // Streets draws it faint and lets it go at zoom 12, about where a parcel's map opens.
  { layer: 'landcover', property: 'fill-opacity', value: 1 },
  { layer: 'national-park', property: 'fill-color', value: T.wood },
  {
    layer: 'landuse',
    property: 'fill-color',
    // prettier-ignore
    value: [
      'match', ['get', 'class'],
      'wood', T.wood,
      ['scrub', 'grass', 'park', 'cemetery', 'pitch'], T.grass,
      'agriculture', T.open,
      'glacier', T.snow,
      T.bare,
    ],
  },
  { layer: 'water', property: 'fill-color', value: T.water },
  { layer: 'waterway', property: 'line-color', value: T.water },
  { layer: 'water-shadow', property: 'fill-color', value: T.waterEdge },
  { layer: 'waterway-shadow', property: 'line-color', value: T.waterEdge },
  ...[...LARGE_ROADS, 'bridge-motorway-trunk-2', 'bridge-major-link-2'].map((layer) => ({
    layer,
    property: 'line-color',
    value: T.road,
  })),
];
/** Shops, stops and the depth of the sea: they say nothing on these maps. */
export const TERRAIN_HIDDEN = ['poi-label', 'transit-label', 'water-depth'] as const;

interface PaintableMap {
  getLayer(id: string): unknown;
  setPaintProperty(layer: string, property: string, value: Paint['value']): void;
}

/** Sets the board's colours on the Light map; a layer the style lacks is passed over. */
export function paintLight(map: PaintableMap): void {
  paintAll(map, LIGHT_PAINT);
}

function paintAll(map: PaintableMap, paint: readonly Paint[]): void {
  for (const { layer, property, value } of paint)
    if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
}

interface TerrainMap extends PaintableMap {
  setLayoutProperty(layer: string, property: 'visibility', value: 'none'): void;
  setLayerZoomRange(layer: string, min: number, max: number): void;
  setFilter(layer: string, filter: null): void;
}

/** Sets a page's map in its colours; a layer the style lacks is passed over. */
export function paintTerrain(map: TerrainMap): void {
  paintAll(map, TERRAIN_PAINT);
  if (map.getLayer('landcover')) {
    map.setLayerZoomRange('landcover', 0, 24);
    // Streets' own filter drops the grass and scrub from zoom 8.
    map.setFilter('landcover', null);
  }
  for (const layer of TERRAIN_HIDDEN)
    if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', 'none');
}
