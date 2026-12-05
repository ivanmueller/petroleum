// The Township grid layer's row in Layers and its group in the Legend (F14; F-456-12), as the
// board draws them: a small square with a dashed edge, the name, "Alberta Township System" where
// the other layers show a date (the province's grid answers with no date; the board's choice),
// the switch and More for Township grid; in the Legend, the name, that line, and one row naming
// the level drawn at this zoom: a township, a section, a quarter section or a legal subdivision
// (F-456-12-D1-02).

import { useRef } from 'react';

import type { GridLevel } from '@grain/domain';

import { LayerMenu } from '../wells/LayerMenu';
import type { GridState } from './useGrid';

/** What the workspace hands the Layers panel for the Township grid layer. */
export interface GridLayer {
  state: GridState;
  madeUp: boolean;
  on: boolean;
  onToggle: () => void;
  onRetry: () => void;
}

/** The legend's row for the outlines drawn at each level. */
export const GRID_LEVEL_NAMES: Record<GridLevel, string> = {
  township: 'A township',
  section: 'A section',
  quarter: 'A quarter section',
  lsd: 'A legal subdivision',
};

/** The line the row and the legend show in place of a date. */
export function gridLine(madeUp: boolean): string {
  return madeUp ? 'Alberta Township System (made up)' : 'Alberta Township System';
}

function waiting(state: GridState): string | null {
  switch (state.phase) {
    case 'no-map':
      return 'The grid is drawn once the map has loaded.';
    case 'loading':
      return 'Loading the grid in view…';
    case 'zoom-in':
      return 'The grid is drawn from closer in. Zoom in to see it.';
    case 'too-wide':
      return 'This view is too wide for the grid. Zoom in to see it.';
    case 'no-view':
      return 'The grid covers Alberta only; none is in this view.';
    default:
      return null;
  }
}

/** The square the row and the legend show for the layer, with a dashed edge (tokens). */
function GridSwatch() {
  return <span className="grid-swatch" aria-hidden="true" />;
}

export function GridRow({
  layer,
  onNotBuilt,
}: {
  layer: GridLayer;
  onNotBuilt: (text: string) => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const { state, on } = layer;
  const sub = !on
    ? 'Hidden'
    : state.phase === 'ready'
      ? gridLine(layer.madeUp)
      : state.phase === 'failed'
        ? 'Could not be loaded'
        : state.phase === 'no-map'
          ? 'Waiting for the map'
          : state.phase === 'zoom-in' || state.phase === 'too-wide'
            ? 'Zoom in to see it'
            : state.phase === 'no-view'
              ? 'None in this view'
              : 'Loading';
  return (
    <div className="layer-row">
      <div className="layer-name">
        <GridSwatch />
        <span className="layer-text">
          <span>Township grid</span>
          <span className="small quiet num">{sub}</span>
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Show Township grid"
        className="switch"
        onClick={layer.onToggle}
      >
        <span className="track">
          <span className="knob" />
        </span>
      </button>
      <LayerMenu name="Township grid" opener={opener} onNotBuilt={onNotBuilt} />
    </div>
  );
}

export function GridLegend({ layer }: { layer: GridLayer }) {
  const { state } = layer;
  if (state.phase === 'off') return null;
  const note = waiting(state);
  return (
    <div className="legend-group">
      <h2>Township grid</h2>
      <span className="small quiet">{gridLine(layer.madeUp)}</span>
      {note && <p className="quiet">{note}</p>}
      {state.phase === 'failed' && (
        <p className="quiet">
          The grid could not be loaded.{' '}
          <button type="button" className="link" onClick={layer.onRetry}>
            Try again
          </button>
        </p>
      )}
      {state.phase === 'ready' && (
        <>
          <ul className="legend-rows" aria-label="Township grid">
            <li>
              <GridSwatch />
              <span>{GRID_LEVEL_NAMES[state.level]}</span>
              <span />
            </li>
          </ul>
          {state.truncated && <p className="small">Not every line in view is shown.</p>}
        </>
      )}
    </div>
  );
}
