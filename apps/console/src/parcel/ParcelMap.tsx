// Follows: docs/design/references/felt/detail-panel-beside-the-map.jpg
// Follows: docs/design/references/felt/whole-map-screen-with-legend-panel-and-table.jpg
// Follows: docs/design/references/novi/land-grid-with-well-sticks-and-legend-table.jpg
// Follows: docs/design/references/felt/areas-by-range-with-a-detail-card.jpg
// Follows: docs/design/references/felt/satellite-map-with-zones-roads-and-icons.jpg

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon, PATHS } from '../frame/icons';
import { HOME_PATHS } from '../home/icons';
import { boxOf, outlineOf } from '../home/model';
import type { Point } from '../home/nearby';
import { drawParcels } from '../home/parcelLayer';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import { PARCEL_COLOURS } from '../styles/tokens';
import type { LayerEvent } from '../wells/mapLayer';
import { drawShown } from './mapLayer';
import type { Shown } from './shown';
import type { Box } from '../wells/answer';
import { drawView, VIEW_PRESSED, type View } from './viewLayer';

/** The closest the map goes by itself: a section is still a small square in it. */
const CLOSEST = 13;

/**
 * How far around the parcel the map fits, in kilometres. With the margin the map keeps by itself,
 * a parcel of a section or two stands about 2 km from the map's edge.
 */
const AROUND_KM = 1.2;
const KM_A_DEGREE = 111.2;

/** The parcel with the land around it. */
function around(parcel: SaleParcel): Point[] {
  const box = boxOf(outlineOf(parcel));
  if (!box) return [];
  const up = AROUND_KM / KM_A_DEGREE;
  const across = up / Math.cos((((box.south + box.north) / 2) * Math.PI) / 180);
  return [
    [box.west - across, box.south - up],
    [box.east + across, box.north + up],
  ];
}

/** What the map fits: the parcel and around it, and the thing picked, kept clear of the label at its foot. */
export function viewOf(parcel: SaleParcel, shown: Shown | null) {
  const box = boxOf([
    ...around(parcel),
    ...(shown === null ? [] : [...shown.places, ...(shown.path ?? [])]),
    ...(shown?.land ? outlineOf(shown.land) : []),
  ]);
  return box && shown ? { ...box, south: box.south - (box.north - box.south) / 4 } : box;
}

/**
 * The parcel alone (F-550-3; the board "G2"), or what the part of the page on show is about (F-554);
 * and the one thing picked in the tables, or on the map.
 */
export function ParcelMap({
  token,
  parcel,
  shown,
  wide,
  arrows = null,
  view = null,
  mapKey = null,
  beside = 0,
  onPress,
  onSeen,
  onClear,
}: {
  token: string | null;
  parcel: SaleParcel;
  shown: Shown | null;
  /** It lies across the page: it fits its box again when that changes. */
  wide: boolean;
  /** What makes it larger, over its corner; when it is large they are over the page. */
  arrows?: ReactNode;
  /** Null is the parcel alone. */
  view?: View | null;
  /** The key that lies over it, and how much of its left that covers. */
  mapKey?: ReactNode;
  beside?: number;
  /** Something of the view was pressed: its ID, for the caller to say what it is. */
  onPress?: (id: string) => void;
  /** The land in view, once the map is ready and each time it has moved. */
  onSeen?: (view: Box) => void;
  onClear: () => void;
}) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const drawn = useMemo(
    () =>
      // A view draws the parcel and what is picked itself, by their edges.
      view
        ? []
        : [
            { parcel, colour: PARCEL_COLOURS.own },
            ...(shown?.land ? [{ parcel: shown.land, colour: PARCEL_COLOURS.other }] : []),
          ],
    [parcel, shown, view],
  );
  useEffect(() => {
    if (!map) return;
    const paint = () => {
      if (!map.layers.isStyled()) return;
      drawView(map.layers.gl, view, parcel, shown);
      drawParcels(map.layers.gl, drawn, parcel.id);
      drawShown(map.layers.gl, shown);
    };
    paint();
    return map.layers.onStyled(paint);
  }, [map, drawn, parcel, shown, view]);
  // What is pressed on the map is in sight already: the map stays.
  const aim = shown?.still ? null : shown;
  useEffect(() => {
    const box = viewOf(parcel, aim);
    if (map && box) map.fit(box, CLOSEST, beside);
  }, [map, parcel, aim, wide, beside]);
  const seen = useRef(onSeen);
  seen.current = onSeen;
  useEffect(() => {
    if (!map) return;
    const { gl } = map.layers;
    const tell = () => {
      const b = gl.getBounds();
      if (!b) return;
      seen.current?.({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
      });
    };
    tell();
    gl.on('moveend', tell);
    return () => {
      gl.off('moveend', tell);
    };
  }, [map]);
  const press = useRef(onPress);
  press.current = onPress;
  useEffect(() => {
    if (!map || !view) return;
    const { gl, pick } = map.layers;
    const canvas = pick.getCanvas();
    const onClick = (e: LayerEvent) => {
      if (!e.point || !map.layers.isStyled()) return;
      const layers = VIEW_PRESSED.filter((layer) => gl.getLayer(layer));
      if (layers.length === 0) return;
      const [found] = pick.queryRenderedFeatures(e.point, { layers });
      const id = found?.properties?.id;
      if (typeof id === 'string') press.current?.(id);
    };
    const over = () => {
      canvas.style.cursor = 'pointer';
    };
    const out = () => {
      canvas.style.cursor = '';
    };
    pick.on('click', onClick);
    for (const layer of VIEW_PRESSED) {
      pick.on('mouseenter', layer, over);
      pick.on('mouseleave', layer, out);
    }
    return () => {
      out();
      pick.off('click', onClick);
      for (const layer of VIEW_PRESSED) {
        pick.off('mouseenter', layer, over);
        pick.off('mouseleave', layer, out);
      }
    };
  }, [map, view]);

  return (
    <section aria-label="Parcel location">
      <div className="parcel-map">
        <BaseMap
          token={token}
          kind={view?.satellite ? 'satellite' : 'light'}
          embedded
          onReady={setMap}
        />
        {mapKey}
        {arrows && <div className="parcel-zoom">{arrows}</div>}
        {map && wide && (
          <div className="parcel-zoom">
            <button
              type="button"
              className="ib"
              aria-label="Zoom in"
              title="Zoom in"
              onClick={() => {
                map.zoomIn();
              }}
            >
              <Icon d={PATHS.zoomIn} />
            </button>
            <button
              type="button"
              className="ib"
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() => {
                map.zoomOut();
              }}
            >
              <Icon d={PATHS.zoomOut} />
            </button>
          </div>
        )}
        <div role="status">
          {shown && (
            <div className="parcel-shown">
              <span title={`${shown.name} ${shown.what}`}>
                <span className="home-strong">{shown.name}</span> {shown.what}
              </span>
              <button
                type="button"
                className="ib ib-small"
                aria-label="Show the parcel only"
                title="Show the parcel only"
                onClick={onClear}
              >
                <Icon d={HOME_PATHS.close} size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
      {parcel.inexact && (
        <p className="parcel-note parcel-under">
          The parcel’s shape is approximate: some of its land is only part of a section, or lies
          outside the area loaded.
        </p>
      )}
    </section>
  );
}
