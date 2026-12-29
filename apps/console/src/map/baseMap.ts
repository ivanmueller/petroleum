// The base map (F5): Mapbox's Light and Satellite maps, from the browser with the app's own public
// token (the contract, section 3). The Light map takes the board's land and water colours; its
// roads, borders and labels stay Mapbox's own. Mapbox's credit is always shown (AGENTS.md, rule 4).

import { BASE_MAP_LIGHT, BASE_MAP_QUIET } from '../styles/tokens';

export type BaseMapKind = 'light' | 'satellite';

export const MAP_STYLES: Record<BaseMapKind, string> = {
  light: 'mapbox://styles/mapbox/light-v11',
  satellite: 'mapbox://styles/mapbox/satellite-streets-v12',
};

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
  value: string;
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
/** The same map in greys, for the home page (F-541). */
export const QUIET_PAINT = paintOf(BASE_MAP_QUIET);

interface PaintableMap {
  getLayer(id: string): unknown;
  setPaintProperty(layer: string, property: string, value: string): void;
}

/** Sets the board's colours on the Light map; a layer the style lacks is passed over. */
export function paintLight(map: PaintableMap, paint: readonly Paint[] = LIGHT_PAINT): void {
  for (const { layer, property, value } of paint)
    if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
}
