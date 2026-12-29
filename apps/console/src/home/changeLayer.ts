// What changed, on the home page's map (F-547): each change its kind's icon on its tint, the same as in
// the list, in place of the parcels' dots. Far out one for each line of the list, at the nearest of its
// places; close in every place. Written only while the map's style is loaded.

import { CHANGE_TAGS, LAND_SALE_DOT_EDGE } from '../styles/tokens';
import type { WellsMap } from '../wells/mapLayer';
import { MARK_PIXEL_RATIO, type MarkImage } from '../wells/marks';
import { CHANGE_KINDS } from './icons';
import type { Change, ChangeKind } from './nearby';
import { PARCEL_DOTS, PARCEL_RING, SHAPES_FROM } from './parcelLayer';

export const CHANGE_PLACES = 'home-change-places';
export const CHANGES_FAR = 'home-changes-far';
export const CHANGES_NEAR = 'home-changes-near';

/** A mark's width on the map, its white edge included. */
const SIZE = 28;

/** The list's mark, drawn for the map: the tint in its own colour's ring, on a white edge. */
export function drawChangeMark(kind: ChangeKind): MarkImage | null {
  const canvas = document.createElement('canvas');
  const side = SIZE * MARK_PIXEL_RATIO;
  canvas.width = side;
  canvas.height = side;
  const ink = canvas.getContext('2d');
  const icon = CHANGE_KINDS.find((k) => k.kind === kind)?.icon;
  if (!ink || !icon) return null;
  ink.scale(MARK_PIXEL_RATIO, MARK_PIXEL_RATIO);
  const disc = (radius: number, colour: string) => {
    ink.beginPath();
    ink.arc(SIZE / 2, SIZE / 2, radius, 0, 2 * Math.PI);
    ink.fillStyle = colour;
    ink.fill();
  };
  disc(14, LAND_SALE_DOT_EDGE);
  disc(12.5, CHANGE_TAGS[kind].text);
  disc(11, CHANGE_TAGS[kind].ground);
  // The icon, 16 by 16, drawn at 13.
  const scale = 13 / 16;
  ink.translate(SIZE / 2 - 8 * scale, SIZE / 2 - 8 * scale);
  ink.scale(scale, scale);
  ink.lineWidth = 1.75;
  ink.lineCap = 'round';
  ink.lineJoin = 'round';
  ink.strokeStyle = CHANGE_TAGS[kind].text;
  ink.stroke(new Path2D(icon));
  return { width: side, height: side, data: ink.getImageData(0, 0, side, side).data };
}

/** How far each mark on one spot stands from the one before, and how many are told apart. */
const STEP = 16;
const STEPS = [1, 2, 3, 4];

/**
 * A point for each place, the newest drawn last and so on top, the marked one over all. Those on one
 * spot, such as a rig on a well just licensed, stand side by side: `far` and `near` are a point's place
 * in that row, of the points drawn far out and of all.
 */
export function changeFeatures(changes: readonly Change[], marked: string | null) {
  const taken = new Map<string, number>();
  const next = (spot: string) => {
    const before = taken.get(spot) ?? 0;
    taken.set(spot, before + 1);
    return Math.min(before, STEPS.length);
  };
  return {
    type: 'FeatureCollection' as const,
    features: changes.flatMap((c, i) =>
      c.places.map((coordinates, place) => {
        // To about ten metres.
        const spot = coordinates.map((n) => n.toFixed(4)).join();
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates },
          properties: {
            id: c.id,
            kind: c.kind,
            first: place === 0,
            far: place === 0 ? next(`far:${spot}`) : 0,
            near: next(`near:${spot}`),
            marked: c.id === marked,
            order: c.id === marked ? changes.length + 1 : changes.length - i,
          },
        };
      }),
    ),
  };
}

const besides = (row: 'far' | 'near') => [
  'match',
  ['get', row],
  ...STEPS.flatMap((n) => [n, ['literal', [n * STEP, 0]]]),
  ['literal', [0, 0]],
];

const imageOf = (kind: ChangeKind) => `home-change-${kind}`;

/** Draws the changes in place of the parcels' dots; with null, the dots are back. */
export function drawChanges(
  map: WellsMap,
  changes: readonly Change[] | null,
  marked: string | null,
): void {
  for (const layer of [PARCEL_DOTS, PARCEL_RING])
    if (map.getLayer(layer))
      map.setLayoutProperty(layer, 'visibility', changes === null ? 'visible' : 'none');
  const data = changeFeatures(changes ?? [], marked);
  const source = map.getSource(CHANGE_PLACES) as { setData(d: unknown): void } | undefined;
  if (source) {
    source.setData(data);
    return;
  }
  if (changes === null) return;
  for (const { kind } of CHANGE_KINDS) {
    const image = map.hasImage(imageOf(kind)) ? null : drawChangeMark(kind);
    if (image) map.addImage(imageOf(kind), image, { pixelRatio: MARK_PIXEL_RATIO });
  }
  map.addSource(CHANGE_PLACES, { type: 'geojson', data });
  const layer = (row: 'far' | 'near') => ({
    type: 'symbol',
    source: CHANGE_PLACES,
    layout: {
      'icon-image': ['concat', 'home-change-', ['get', 'kind']],
      'icon-size': ['case', ['get', 'marked'], 1.4, 1],
      'icon-offset': besides(row),
      // None is left out for want of room.
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'order'],
    },
  });
  map.addLayer({
    ...layer('far'),
    id: CHANGES_FAR,
    maxzoom: SHAPES_FROM,
    filter: ['get', 'first'],
  });
  map.addLayer({ ...layer('near'), id: CHANGES_NEAR, minzoom: SHAPES_FROM });
}
