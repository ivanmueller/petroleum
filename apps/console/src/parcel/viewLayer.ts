// What a part of a parcel's page puts on the map (F-554; the board "Map for each tab"): the land by who
// holds it, the rock in bands, the wells, or the pipelines over the Satellite picture; and over them
// the parcel, by its edge alone, and what is picked. The layers are made once, in their order; each
// draw fills or empties their sources. Written only while the map's style is loaded.

import type { Carried } from '../api/pipelines';
import type { NotCrown } from '../api/ground';
import type { GroundRoad, GroundSite, Reserve } from '../api/onGround';
import type { Outline } from '../home/model';
import { boundsOf } from '../home/model';
import type { Point } from '../home/nearby';
import { PARCEL_FILL } from '../home/parcelLayer';
import { drawableShape } from '../landSales/mapLayer';
import { parseHex } from '../styles/colour';
import { SATELLITE_DIM, SATELLITE_PIPES, VIEW_COLOURS } from '../styles/tokens';
import type { WellsMap } from '../wells/mapLayer';
import type { MarkImage } from '../wells/marks';
import type { LandView } from './landView';
import type { RockView } from './rockView';
import type { GroundPicture } from './usePicture';

export interface ViewWell {
  id: string;
  at: Point;
  path: readonly Point[] | null;
  colour: string;
  /** Its head is a ring of this colour: it mixes zones. */
  ring?: string;
}
/** What the map draws for a part; what is not of that part is left out. */
export interface View {
  satellite: boolean;
  land?: LandView | null;
  /** The land in light fills with thin edges, as on the board of one zone (F-558-7). */
  soft?: boolean;
  /** Land that is not the province's to lease. */
  notCrown?: readonly NotCrown[] | null;
  /** The other parcels on offer, by their edges. */
  offered?: readonly Outline[];
  /** The land with no surface access. */
  closed?: Outline['shape'] | null;
  rock?: RockView | null;
  wells?: readonly ViewWell[];
  ground?: GroundDrawn | null;
  /** The dated picture, over the map's own. */
  picture?: GroundPicture | null;
  pipes?: readonly { id: number; carries: Carried; parts: readonly Point[][] }[];
}
/** What is on the ground, over the Satellite picture (F-557-6). */
export interface GroundDrawn {
  roads: readonly GroundRoad[];
  sites: readonly (GroundSite & { id: string })[];
  reserves: readonly (Reserve & { id: string })[];
}
export interface PickedThing {
  land: Outline | null;
  path: readonly Point[] | null;
}

const id = (name: string) => `parcel-view-${name}`;
export const VIEW_DIM = id('dim');
export const VIEW_ROCK = id('rock');
export const VIEW_HATCH = id('not-crown');
export const VIEW_LAND = id('land');
export const VIEW_STRIPES = id('land-stripes');
export const VIEW_LAND_EDGE = id('land-edge');
export const VIEW_CLOSED = id('closed');
export const VIEW_CLOSED_EDGE = id('closed-edge');
export const VIEW_OFFERED = id('offered');
export const VIEW_OFFERED_EDGE = id('offered-edge');
export const VIEW_PICTURE = id('picture');
export const VIEW_RESERVES = id('reserves');
export const VIEW_RESERVE_NAMES = id('reserve-names');
export const VIEW_ROADS = id('roads');
export const VIEW_TRAILS = id('trails');
export const VIEW_SEEN = id('roads-seen');
export const VIEW_SITES = id('sites');
const SITE_EDGE = id('site-edges');
export const VIEW_PIPES = id('pipes');
export const VIEW_WELLS = id('wells');
export const VIEW_HEADS = id('well-heads');
export const VIEW_PARCEL = id('parcel');
export const VIEW_PICKED = id('picked');
export const VIEW_NAMES = id('names');
export const VIEW_NAME = id('parcel-name');
const cased = (layer: string) => `${layer}-casing`;

/** What a press on the map finds, the topmost first. */
export const VIEW_PRESSED = [
  VIEW_HEADS,
  VIEW_WELLS,
  VIEW_SITES,
  VIEW_OFFERED,
  VIEW_LAND,
  VIEW_RESERVES,
] as const;

const FILL = 0.42;
const SOFT = { fill: 0.22, edge: 0.55, width: 1 };
const FIRM = { fill: FILL, edge: 1, width: 1.5 };
const HATCH_IMAGE = id('hatch');
const CLOSED_IMAGE = id('closed-stripes');
const PILL_IMAGE = id('pill');
const stripesOf = (colour: string) => id(`stripes-${colour}`);

/** A square that repeats without a seam: stripes on a slant, `on` pixels of `period`. */
export function slantImage(hex: string, period: number, on: number, alpha: number): MarkImage {
  const { r, g, b } = parseHex(hex);
  const data = new Uint8ClampedArray(period * period * 4);
  for (let y = 0; y < period; y += 1)
    for (let x = 0; x < period; x += 1)
      if ((x + y) % period < on) data.set([r, g, b, Math.round(alpha * 255)], (y * period + x) * 4);
  return { width: period, height: period, data };
}

const collection = (features: object[]) => ({ type: 'FeatureCollection' as const, features });
const feature = (type: string, coordinates: unknown, properties: object = {}) => ({
  type: 'Feature',
  geometry: { type, coordinates },
  properties,
});

const KM_A_DEGREE = 111.2;
/** A square around a cleared site, a little wider than the ground it covers: only its size is known. */
export function siteSquare({ at: [lon, lat], hectares }: GroundSite): Point[] {
  const up = Math.max(0.05, Math.sqrt(hectares / 100) * 0.7) / KM_A_DEGREE;
  const across = up / Math.cos((lat * Math.PI) / 180);
  return [
    [lon - across, lat + up],
    [lon + across, lat + up],
    [lon + across, lat - up],
    [lon - across, lat - up],
    [lon - across, lat + up],
  ];
}

function groundFeatures(ground: GroundDrawn | null | undefined) {
  const roads = (test: (road: GroundRoad) => boolean) =>
    (ground?.roads ?? []).filter(test).map((r) => feature('MultiLineString', r.parts));
  return {
    [VIEW_RESERVES]: (ground?.reserves ?? []).map((r) =>
      feature('MultiPolygon', drawableShape(r.shape), { id: r.id }),
    ),
    [VIEW_RESERVE_NAMES]: (ground?.reserves ?? []).flatMap((r) => {
      const box = boundsOf([{ id: r.id, shape: r.shape, centre: null }]);
      return box
        ? [
            feature('Point', [(box.west + box.east) / 2, (box.south + box.north) / 2], {
              text: r.name,
            }),
          ]
        : [];
    }),
    [VIEW_ROADS]: roads((r) => r.source === 'map' && r.kind !== 'trail'),
    [VIEW_TRAILS]: roads((r) => r.source === 'map' && r.kind === 'trail'),
    [VIEW_SEEN]: roads((r) => r.source === 'picture'),
    [VIEW_SITES]: (ground?.sites ?? []).map((s) =>
      feature('Polygon', [siteSquare(s)], {
        id: s.id,
        colour: s.wells > 0 ? VIEW_COLOURS.road : VIEW_COLOURS.seen,
      }),
    ),
  };
}

function features(
  view: View,
  parcel: Outline & { contractNo: string },
  picked: PickedThing | null,
) {
  const box = boundsOf([parcel]);
  const over = view.satellite || Boolean(view.rock);
  const look = view.soft ? SOFT : FIRM;
  return {
    [VIEW_ROCK]: (view.rock?.bands ?? []).map((b) =>
      feature('MultiPolygon', b.shape, { colour: b.colour }),
    ),
    [VIEW_HATCH]: (view.notCrown ?? []).map((f) => feature('MultiPolygon', drawableShape(f.shape))),
    [VIEW_LAND]: (view.land?.leases ?? []).map(({ lease, colour, fill }) =>
      feature('MultiPolygon', drawableShape(lease.agreement.shape), {
        id: `held:${lease.agreement.id}`,
        colour,
        opacity: fill === 'whole' ? look.fill : 0,
        edge: look.edge,
        width: look.width,
        stripes: fill === 'stripes',
        image: stripesOf(colour),
      }),
    ),
    [VIEW_CLOSED]: view.closed ? [feature('MultiPolygon', drawableShape(view.closed))] : [],
    [VIEW_OFFERED]: (view.offered ?? []).map((p) =>
      feature('MultiPolygon', drawableShape(p.shape), { id: `offered:${p.id}` }),
    ),
    ...groundFeatures(view.ground),
    [VIEW_PIPES]: (view.pipes ?? []).map((l) =>
      feature('MultiLineString', l.parts, { colour: SATELLITE_PIPES[l.carries] }),
    ),
    [VIEW_WELLS]: (view.wells ?? []).flatMap((w) =>
      w.path ? [feature('LineString', w.path, { id: w.id, colour: w.colour })] : [],
    ),
    [VIEW_HEADS]: (view.wells ?? []).map((w) =>
      feature('Point', w.at, {
        ...{ id: w.id, colour: w.colour },
        ...(w.ring !== undefined && { fill: VIEW_COLOURS.casing, edge: w.ring }),
      }),
    ),
    [VIEW_PARCEL]: [feature('MultiPolygon', drawableShape(parcel.shape))],
    [VIEW_PICKED]: [
      ...(picked?.land ? [feature('MultiPolygon', drawableShape(picked.land.shape))] : []),
      ...(picked?.path ? [feature('LineString', picked.path, { well: true })] : []),
    ],
    [VIEW_NAMES]: (view.land?.names ?? []).map((n) => feature('Point', n.at, { text: n.text })),
    [VIEW_NAME]: box
      ? [
          feature('Point', [(box.west + box.east) / 2, (box.south + box.north) / 2], {
            text: parcel.contractNo,
            pill: over ? PILL_IMAGE : '',
          }),
        ]
      : [],
  };
}

const COLOUR = ['get', 'colour'];
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };
const TEXT = {
  'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
  'text-size': 12,
  'text-field': ['get', 'text'],
};
const halo = (colour: string) => ({
  'text-color': colour,
  'text-halo-color': VIEW_COLOURS.casing,
  'text-halo-width': 1.5,
});

function addLayers(map: WellsMap) {
  // Under the marks of what is picked, which the parcel alone may have put there already.
  const under = map.getLayer(PARCEL_FILL) ? PARCEL_FILL : undefined;
  const add = (layer: Record<string, unknown>) => {
    map.addLayer(layer, under);
  };
  const line = (layer: string, source: string, paint: object, layout: object = ROUND) => {
    add({ id: layer, type: 'line', source, layout, paint });
  };
  add({
    id: VIEW_DIM,
    type: 'background',
    paint: { 'background-color': VIEW_COLOURS.casingSatellite, 'background-opacity': 0 },
  });
  add({
    id: VIEW_ROCK,
    type: 'fill',
    source: VIEW_ROCK,
    // The pieces of a band meet edge to edge: smoothed edges would show as lines between them.
    paint: { 'fill-color': COLOUR, 'fill-antialias': false },
  });
  add({
    id: VIEW_HATCH,
    type: 'fill',
    source: VIEW_HATCH,
    paint: { 'fill-pattern': HATCH_IMAGE },
  });
  add({
    id: VIEW_LAND,
    type: 'fill',
    source: VIEW_LAND,
    paint: { 'fill-color': COLOUR, 'fill-opacity': ['get', 'opacity'] },
  });
  add({
    id: VIEW_STRIPES,
    type: 'fill',
    source: VIEW_LAND,
    filter: ['get', 'stripes'],
    paint: { 'fill-pattern': ['get', 'image'] },
  });
  line(VIEW_LAND_EDGE, VIEW_LAND, {
    'line-color': COLOUR,
    'line-opacity': ['get', 'edge'],
    'line-width': ['get', 'width'],
  });
  add({
    id: VIEW_CLOSED,
    type: 'fill',
    source: VIEW_CLOSED,
    paint: { 'fill-pattern': CLOSED_IMAGE },
  });
  line(VIEW_CLOSED_EDGE, VIEW_CLOSED, { 'line-color': VIEW_COLOURS.closed, 'line-width': 1.5 });
  // Unseen, so that a press inside the edge finds the parcel.
  add({
    id: VIEW_OFFERED,
    type: 'fill',
    source: VIEW_OFFERED,
    paint: { 'fill-color': VIEW_COLOURS.parcel, 'fill-opacity': 0 },
  });
  line(
    VIEW_OFFERED_EDGE,
    VIEW_OFFERED,
    { 'line-color': VIEW_COLOURS.parcel, 'line-width': 2, 'line-dasharray': [2.5, 2] },
    { 'line-join': 'round' },
  );
  add({
    id: VIEW_RESERVES,
    type: 'fill',
    source: VIEW_RESERVES,
    paint: { 'fill-color': VIEW_COLOURS.reserve, 'fill-opacity': 0.16 },
  });
  const dark = { 'line-color': VIEW_COLOURS.casingSatellite, 'line-opacity': 0.5 };
  line(cased(VIEW_RESERVES), VIEW_RESERVES, { ...dark, 'line-width': 4 });
  line(id('reserve-edges'), VIEW_RESERVES, {
    'line-color': VIEW_COLOURS.reserve,
    'line-width': 2,
  });
  line(cased(VIEW_ROADS), VIEW_ROADS, { ...dark, 'line-width': 4 });
  line(VIEW_ROADS, VIEW_ROADS, { 'line-color': VIEW_COLOURS.road, 'line-width': 1.75 });
  line(
    VIEW_TRAILS,
    VIEW_TRAILS,
    { 'line-color': VIEW_COLOURS.road, 'line-width': 1.25, 'line-dasharray': [3.5, 2.5] },
    { 'line-join': 'round' },
  );
  line(cased(VIEW_SEEN), VIEW_SEEN, { ...dark, 'line-width': 5 });
  line(VIEW_SEEN, VIEW_SEEN, { 'line-color': VIEW_COLOURS.seen, 'line-width': 2.5 });
  // Unseen, so that a press inside the edge finds the site.
  add({
    id: VIEW_SITES,
    type: 'fill',
    source: VIEW_SITES,
    paint: { 'fill-color': VIEW_COLOURS.road, 'fill-opacity': 0 },
  });
  line(cased(SITE_EDGE), VIEW_SITES, { ...dark, 'line-width': 4 });
  line(SITE_EDGE, VIEW_SITES, { 'line-color': COLOUR, 'line-width': 2 });
  line(cased(VIEW_PIPES), VIEW_PIPES, {
    'line-color': VIEW_COLOURS.casingSatellite,
    'line-opacity': 0.55,
    'line-width': 4.5,
  });
  line(
    VIEW_PIPES,
    VIEW_PIPES,
    { 'line-color': COLOUR, 'line-width': 2, 'line-dasharray': [3.5, 2] },
    { 'line-join': 'round' },
  );
  line(cased(VIEW_WELLS), VIEW_WELLS, { 'line-color': VIEW_COLOURS.casing, 'line-width': 7 });
  line(VIEW_WELLS, VIEW_WELLS, { 'line-color': COLOUR, 'line-width': 3 });
  add({
    id: VIEW_HEADS,
    type: 'circle',
    source: VIEW_HEADS,
    paint: {
      'circle-radius': 4,
      'circle-color': ['coalesce', ['get', 'fill'], COLOUR],
      'circle-stroke-color': ['coalesce', ['get', 'edge'], VIEW_COLOURS.casing],
      'circle-stroke-width': 2,
    },
  });
  line(cased(VIEW_PARCEL), VIEW_PARCEL, {
    'line-color': VIEW_COLOURS.casing,
    'line-width': 6.5,
  });
  line(VIEW_PARCEL, VIEW_PARCEL, { 'line-color': VIEW_COLOURS.parcel, 'line-width': 3 });
  line(cased(VIEW_PICKED), VIEW_PICKED, {
    'line-color': VIEW_COLOURS.casing,
    'line-width': ['case', ['has', 'well'], 11, 6.5],
  });
  line(VIEW_PICKED, VIEW_PICKED, {
    'line-color': VIEW_COLOURS.picked.light,
    'line-width': ['case', ['has', 'well'], 8, 3],
  });
  add({
    id: VIEW_RESERVE_NAMES,
    type: 'symbol',
    source: VIEW_RESERVE_NAMES,
    layout: { ...TEXT, 'text-max-width': 8, 'text-padding': 4 },
    paint: {
      ...halo(VIEW_COLOURS.reserve),
      'text-halo-color': VIEW_COLOURS.casingSatellite,
    },
  });
  // Added over the names on the land, so it is placed first and they give way to it.
  add({
    id: VIEW_NAMES,
    type: 'symbol',
    source: VIEW_NAMES,
    layout: { ...TEXT, 'text-max-width': 8, 'text-padding': 4 },
    paint: halo(VIEW_COLOURS.name),
  });
  add({
    id: VIEW_NAME,
    type: 'symbol',
    source: VIEW_NAME,
    layout: {
      ...TEXT,
      'text-allow-overlap': true,
      'icon-image': ['get', 'pill'],
      'icon-text-fit': 'both',
      'icon-text-fit-padding': [2, 8, 2, 8],
      'icon-allow-overlap': true,
    },
    paint: halo(VIEW_COLOURS.parcelName),
  });
}

/** Mapbox's source of one picture laid between four corners. */
interface TakesPicture {
  addSource(
    id: string,
    source: { type: 'image'; url: string; coordinates: GroundPicture['corners'] },
  ): void;
}
/** The dated picture lies under the dimming and all that is drawn. */
function drawPicture(map: WellsMap, picture: GroundPicture | null) {
  const before = map.getSource(VIEW_PICTURE) as
    | { updateImage(image: { url: string; coordinates: GroundPicture['corners'] }): void }
    | undefined;
  if (picture && before) before.updateImage({ url: picture.url, coordinates: picture.corners });
  else if (picture) {
    (map as unknown as TakesPicture).addSource(VIEW_PICTURE, {
      type: 'image',
      url: picture.url,
      coordinates: picture.corners,
    });
    map.addLayer(
      {
        id: VIEW_PICTURE,
        type: 'raster',
        source: VIEW_PICTURE,
        paint: { 'raster-fade-duration': 0 },
      },
      VIEW_DIM,
    );
  }
  if (map.getLayer(VIEW_PICTURE))
    map.setLayoutProperty(VIEW_PICTURE, 'visibility', picture ? 'visible' : 'none');
}

/** A part's picture, or nothing of it (`view` null: the parcel alone, as drawParcels draws it). */
export function drawView(
  map: WellsMap,
  view: View | null,
  parcel: Outline & { contractNo: string },
  picked: PickedThing | null,
): void {
  const add = (image: string, pixels: () => MarkImage) => {
    if (!map.hasImage(image)) map.addImage(image, pixels(), { pixelRatio: 2 });
  };
  const made = Boolean(map.getLayer(VIEW_PARCEL));
  // Nothing has asked for a view yet: the map keeps to the parcel alone.
  if (!view && !made) return;
  add(HATCH_IMAGE, () => slantImage(VIEW_COLOURS.private, 14, 3, 1));
  add(CLOSED_IMAGE, () => slantImage(VIEW_COLOURS.closed, 16, 5, 0.75));
  add(PILL_IMAGE, () => slantImage(VIEW_COLOURS.casing, 8, 8, 1));
  for (const colour of new Set(view?.land?.leases.map((l) => l.colour)))
    add(stripesOf(colour), () => slantImage(colour, 16, 8, 0.6));
  const of = view && features(view, parcel, picked);
  for (const source of [
    VIEW_ROCK,
    VIEW_HATCH,
    VIEW_LAND,
    VIEW_CLOSED,
    VIEW_OFFERED,
    VIEW_RESERVES,
    VIEW_RESERVE_NAMES,
    VIEW_ROADS,
    VIEW_TRAILS,
    VIEW_SEEN,
    VIEW_SITES,
    VIEW_PIPES,
    VIEW_WELLS,
    VIEW_HEADS,
    VIEW_PARCEL,
    VIEW_PICKED,
    VIEW_NAMES,
    VIEW_NAME,
  ]) {
    const data = collection(of?.[source] ?? []);
    const before = map.getSource(source) as { setData(d: unknown): void } | undefined;
    if (before) before.setData(data);
    else map.addSource(source, { type: 'geojson', data });
  }
  if (!made) addLayers(map);
  drawPicture(map, view?.picture ?? null);
  const satellite = view?.satellite ?? false;
  map.setPaintProperty(VIEW_DIM, 'background-opacity', satellite ? SATELLITE_DIM : 0);
  const [ink, casing] = satellite
    ? [VIEW_COLOURS.picked.satellite, VIEW_COLOURS.casingSatellite]
    : [VIEW_COLOURS.picked.light, VIEW_COLOURS.casing];
  map.setPaintProperty(VIEW_PICKED, 'line-color', ink);
  map.setPaintProperty(cased(VIEW_PICKED), 'line-color', casing);
}
