// The Land sales layer's row in Layers and its group in the Legend (F13; F-456-11), as the board
// draws them: a small square with the parcels' faint fill and dark edge, the name, the date (the
// newest sale loaded and the load, named apart), the switch and More for Land sales; in the
// Legend, the name, the date and the one row "A parcel offered".

import { useRef } from 'react';

import { day, dayOf } from '../wells/format';
import { SelectName } from '../layers/selection';
import { LayerEye } from '../wells/LayerEye';
import { LayerMenu } from '../wells/LayerMenu';
import type { LandSalesSourceMeta } from './answer';
import type { LandSalesState } from './useLandSales';

/** What the workspace hands the Layers panel for the Land sales layer. */
export interface LandSalesLayer {
  /** Its group's eye hides it, its own eye apart (F-495). */
  inHiddenGroup?: boolean;
  state: LandSalesState;
  madeUp: boolean;
  on: boolean;
  onToggle: () => void;
  onRetry: () => void;
}

/** A load's date line: the newest sale loaded and the load; null when nothing is loaded. */
export function saleLoadDate(source: LandSalesSourceMeta, madeUp: boolean): string | null {
  if (source.loadedAt === null) return null;
  const loaded = `loaded ${dayOf(source.loadedAt)}`;
  const line = source.lastSale
    ? `Sale of ${day(source.lastSale)}, ${loaded}`
    : `Loaded ${dayOf(source.loadedAt)}`;
  return madeUp ? `${line} (made up)` : line;
}

/** The layer's date line; null when there is no answer to date it. */
export function landSalesDate(state: LandSalesState, madeUp: boolean): string | null {
  if (state.phase !== 'ready') return null;
  return saleLoadDate(state.source, madeUp) ?? 'No land sale was loaded';
}

function waiting(state: LandSalesState): string | null {
  switch (state.phase) {
    case 'no-map':
      return 'The land sales are drawn once the map has loaded.';
    case 'loading':
      return 'Loading the land sales…';
    case 'no-view':
      return 'No land sales can be asked for in this view.';
    default:
      return null;
  }
}

/** The square the row and the legend show for the layer (tokens). */
function ParcelSwatch() {
  return <span className="land-sale-swatch" aria-hidden="true" />;
}

export function LandSalesRow({
  layer,
  onNotBuilt,
}: {
  layer: LandSalesLayer;
  onNotBuilt: (text: string) => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const { state, on } = layer;
  const sub = !on
    ? 'Hidden'
    : layer.inHiddenGroup
      ? 'Hidden with its group'
      : state.phase === 'ready'
        ? landSalesDate(state, layer.madeUp)
        : state.phase === 'failed'
          ? 'Could not be loaded'
          : state.phase === 'no-map'
            ? 'Waiting for the map'
            : state.phase === 'no-view'
              ? 'None in this view'
              : 'Loading';
  return (
    <div className="layer-row">
      <SelectName path={['sales']} className="layer-name">
        <ParcelSwatch />
        <span className="layer-text">
          <span>Land sales</span>
          <span className="small quiet num">{sub}</span>
        </span>
      </SelectName>
      <LayerMenu name="Land sales" opener={opener} onNotBuilt={onNotBuilt} />
      <LayerEye name="Land sales" on={on} onToggle={layer.onToggle} />
    </div>
  );
}

export function LandSalesLegend({ layer }: { layer: LandSalesLayer }) {
  const { state } = layer;
  if (state.phase === 'off') return null;
  const note = waiting(state);
  const date = landSalesDate(state, layer.madeUp);
  return (
    <div className="legend-group">
      <h2>Land sales</h2>
      {date && <span className="small quiet">{date}</span>}
      {note && <p className="quiet">{note}</p>}
      {state.phase === 'failed' && (
        <p className="quiet">
          The land sales could not be loaded.{' '}
          <button type="button" className="link" onClick={layer.onRetry}>
            Try again
          </button>
        </p>
      )}
      {state.phase === 'ready' && state.source.loadedAt !== null && (
        <>
          <ul className="legend-rows" aria-label="Land sales">
            <li>
              <ParcelSwatch />
              <span>A parcel offered</span>
              <span />
            </li>
          </ul>
          {state.truncated && <p className="small">Not every parcel is shown.</p>}
        </>
      )}
    </div>
  );
}
