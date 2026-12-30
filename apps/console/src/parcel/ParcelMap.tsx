// Follows: docs/design/references/felt/detail-panel-beside-the-map.jpg
// Follows: docs/design/references/felt/whole-map-screen-with-legend-panel-and-table.jpg
// Follows: docs/design/references/novi/land-grid-with-well-sticks-and-legend-table.jpg

import { useEffect, useMemo, useState } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon, PATHS } from '../frame/icons';
import { HOME_PATHS } from '../home/icons';
import { boxOf, outlineOf } from '../home/model';
import type { Point } from '../home/nearby';
import { drawParcels } from '../home/parcelLayer';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import { PARCEL_COLOURS } from '../styles/tokens';
import { drawShown } from './mapLayer';
import type { Shown } from './shown';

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

/** The parcel alone (F-550-3; the board "G2"), or with the one thing picked in the tables. */
export function ParcelMap({
  token,
  parcel,
  shown,
  wide,
  onClear,
}: {
  token: string | null;
  parcel: SaleParcel;
  shown: Shown | null;
  /** It lies across the page: it fits its box again when that changes. */
  wide: boolean;
  onClear: () => void;
}) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const drawn = useMemo(
    () => [
      { parcel, colour: PARCEL_COLOURS.shown },
      ...(shown?.land ? [{ parcel: shown.land, colour: PARCEL_COLOURS.other }] : []),
    ],
    [parcel, shown],
  );
  useEffect(() => {
    if (!map) return;
    const paint = () => {
      if (!map.layers.isStyled()) return;
      drawParcels(map.layers.gl, drawn, parcel.id);
      drawShown(map.layers.gl, shown);
    };
    paint();
    return map.layers.onStyled(paint);
  }, [map, drawn, parcel, shown]);
  useEffect(() => {
    const box = viewOf(parcel, shown);
    if (map && box) map.fit(box, CLOSEST);
  }, [map, parcel, shown, wide]);

  return (
    <section aria-label="Parcel location">
      <div className="parcel-map">
        <BaseMap token={token} kind="light" embedded onReady={setMap} />
        {map && (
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
