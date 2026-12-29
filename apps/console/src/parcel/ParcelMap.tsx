import { useEffect, useMemo, useState } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { HOME_PATHS } from '../home/icons';
import { boxOf, outlineOf } from '../home/model';
import { drawParcels } from '../home/parcelLayer';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import { PARCEL_COLOURS } from '../styles/tokens';
import { drawShown } from './mapLayer';
import type { Shown } from './shown';

/** The closest the map goes by itself: a section is still a small square in it. */
const CLOSEST = 13;

/** What the map fits: the parcel, and the thing picked, kept clear of the label at its foot. */
export function viewOf(parcel: SaleParcel, shown: Shown | null) {
  const box = boxOf([
    ...outlineOf(parcel),
    ...(shown === null ? [] : [...shown.places, ...(shown.path ?? [])]),
    ...(shown?.sold ? outlineOf(shown.sold) : []),
  ]);
  return box && shown ? { ...box, south: box.south - (box.north - box.south) / 4 } : box;
}

/** The parcel alone (F-550-3; the board "G2"), or with the one thing picked in the tables. */
export function ParcelMap({
  token,
  parcel,
  shown,
  onClear,
}: {
  token: string | null;
  parcel: SaleParcel;
  shown: Shown | null;
  onClear: () => void;
}) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const drawn = useMemo(
    () => [
      { parcel, colour: PARCEL_COLOURS.shown },
      ...(shown?.sold ? [{ parcel: shown.sold, colour: PARCEL_COLOURS.other }] : []),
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
  }, [map, parcel, shown]);

  return (
    <section aria-label="Parcel location">
      <div className="parcel-map">
        <BaseMap token={token} kind="light" embedded onReady={setMap} />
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
