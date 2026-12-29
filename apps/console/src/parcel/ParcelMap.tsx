import { useEffect, useMemo, useState } from 'react';

import type { SaleParcel } from '../api/landSales';
import { drawParcels } from '../home/parcelLayer';
import { Head } from '../home/sections';
import type { Point } from '../home/nearby';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import type { PipelineLine } from '../pipelines/lines';
import { PARCEL_COLOURS } from '../styles/tokens';
import type { LayerEvent } from '../wells/mapLayer';
import { viewAround, type NearWell } from './around';
import { drawAround, WELL_HEADS, WELL_LINES } from './mapLayer';
import type { PipesState } from './useAround';

const CLOSEST = 12;
const NO_PIPES: readonly PipelineLine[] = [];
const PIPES_SAY = {
  loading: null,
  'not-loaded': 'Pipelines are not loaded here.',
  failed: 'The pipelines could not be loaded.',
  ready: null,
} as const;

/** The parcel among its wells, the new licences and the pipelines (F-550), all within 10 km. */
export function ParcelMap({
  token,
  parcel,
  at,
  wells,
  licences,
  pipes,
  picked,
  onPick,
}: {
  token: string | null;
  parcel: SaleParcel;
  at: Point;
  wells: readonly NearWell[];
  licences: readonly Point[];
  pipes: PipesState;
  picked: string | null;
  onPick: (uwi: string) => void;
}) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const lines = pipes.phase === 'ready' ? pipes.lines : NO_PIPES;
  const shape = useMemo(() => [{ parcel, colour: PARCEL_COLOURS.shown }], [parcel]);
  useEffect(() => {
    if (!map) return;
    const paint = () => {
      if (!map.layers.isStyled()) return;
      drawParcels(map.layers.gl, shape, parcel.id);
      drawAround(map.layers.gl, { wells, licences, pipes: lines }, picked);
    };
    paint();
    return map.layers.onStyled(paint);
  }, [map, shape, parcel, wells, licences, lines, picked]);
  const [x, y] = at;
  useEffect(() => {
    const box = viewAround(parcel, [x, y]);
    if (map && box) map.fit(box, CLOSEST);
  }, [map, parcel, x, y]);
  useEffect(() => {
    if (!map) return;
    const { pick } = map.layers;
    const named = new WeakSet();
    const click = (e: LayerEvent) => {
      // One click reaches each layer it is over, the heads first: it picks once, or it would let go again.
      if (e.originalEvent) {
        if (named.has(e.originalEvent)) return;
        named.add(e.originalEvent);
      }
      const uwi = e.features?.[0]?.properties?.uwi;
      if (typeof uwi === 'string') onPick(uwi);
    };
    const hand = () => {
      pick.getCanvas().style.cursor = 'pointer';
    };
    const noHand = () => {
      pick.getCanvas().style.cursor = '';
    };
    const layers = [WELL_HEADS, WELL_LINES];
    for (const layer of layers) {
      pick.on('click', layer, click);
      pick.on('mouseenter', layer, hand);
      pick.on('mouseleave', layer, noHand);
    }
    return () => {
      for (const layer of layers) {
        pick.off('click', layer, click);
        pick.off('mouseenter', layer, hand);
        pick.off('mouseleave', layer, noHand);
      }
    };
  }, [map, onPick]);

  const has = (type: NearWell['type']) => wells.some((w) => w.type === type);
  const said = PIPES_SAY[pipes.phase];
  return (
    <section aria-label="Parcel Location">
      <Head title="Parcel Location" />
      <div className="parcel-map">
        <BaseMap token={token} kind="light" embedded onReady={setMap} />
      </div>
      <div className="parcel-key">
        {has('oil') && (
          <span>
            <i className="parcel-key-oil" />
            Oil well
          </span>
        )}
        {has('gas') && (
          <span>
            <i className="parcel-key-gas" />
            Gas well
          </span>
        )}
        {has(null) && (
          <span>
            <i className="parcel-key-other" />
            Other well
          </span>
        )}
        {licences.length > 0 && (
          <span>
            <i className="parcel-key-licence" />
            New licence
          </span>
        )}
        {lines.length > 0 && (
          <span>
            <i className="parcel-key-pipe" />
            Pipeline
          </span>
        )}
      </div>
      {said !== null && <p className="parcel-note">{said}</p>}
      {pipes.phase === 'ready' && pipes.truncated && (
        <p className="parcel-note">Not every pipeline is shown.</p>
      )}
      {parcel.inexact && (
        <p className="parcel-note">
          The parcel’s shape is approximate: some of its land is only part of a section, or lies
          outside the area loaded.
        </p>
      )}
    </section>
  );
}
