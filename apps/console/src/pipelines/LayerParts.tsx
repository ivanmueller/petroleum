// The Pipelines layer's row in Layers and its group in the Legend (F12; F-456-10), as the board
// draws them: a short line in the layer's colour, the name, the date of the load (the publisher's
// file and the load, named apart), the switch and More for Pipelines; in the Legend, the name, the
// date and the one row "A licensed pipeline".

import { useRef } from 'react';

import { day, dayOf } from '../wells/format';
import { SelectName } from '../layers/selection';
import { LayerEye } from '../wells/LayerEye';
import { LayerMenu } from '../wells/LayerMenu';
import type { PipelineLoad } from './answer';
import type { PipelinesState } from './usePipelines';

/** What the workspace hands the Layers panel for the Pipelines layer. */
export interface PipelinesLayer {
  /** Its group's eye hides it, its own eye apart (F-495). */
  inHiddenGroup?: boolean;
  state: PipelinesState;
  madeUp: boolean;
  on: boolean;
  onToggle: () => void;
  onRetry: () => void;
}

/** A load's date line: the publisher's file and the load, named apart. */
export function loadDate(load: PipelineLoad, madeUp: boolean): string {
  const { fileDate, loadedAt } = load;
  const loaded = `loaded ${dayOf(loadedAt)}`;
  const line = fileDate ? `File of ${day(fileDate)}, ${loaded}` : `Loaded ${dayOf(loadedAt)}`;
  return madeUp ? `${line} (made up)` : line;
}

/** The layer's date line, from its load; null when there is no answer to date it. */
export function pipelinesDate(state: PipelinesState, madeUp: boolean): string | null {
  if (state.phase !== 'ready') return null;
  if (state.load === null) return 'No pipeline was loaded';
  return loadDate(state.load, madeUp);
}

function waiting(state: PipelinesState): string | null {
  switch (state.phase) {
    case 'no-map':
      return 'The pipelines are drawn once the map has loaded.';
    case 'loading':
      return 'Loading the pipelines in view…';
    case 'no-view':
      return 'No pipelines can be asked for in this view.';
    case 'too-wide':
      return 'This view is too wide for the pipelines. Zoom in to see them.';
    default:
      return null;
  }
}

/** The line the row and the legend show for the layer, in its one colour (tokens). */
function LineSwatch() {
  return <span className="pipeline-swatch" aria-hidden="true" />;
}

export function PipelinesRow({
  layer,
  onNotBuilt,
}: {
  layer: PipelinesLayer;
  onNotBuilt: (text: string) => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const { state, on } = layer;
  const sub = !on
    ? 'Hidden'
    : layer.inHiddenGroup
      ? 'Hidden with its group'
      : state.phase === 'ready'
        ? pipelinesDate(state, layer.madeUp)
        : state.phase === 'failed'
          ? 'Could not be loaded'
          : state.phase === 'no-map'
            ? 'Waiting for the map'
            : state.phase === 'too-wide'
              ? 'Zoom in to see them'
              : state.phase === 'no-view'
                ? 'None in this view'
                : 'Loading';
  return (
    <div className="layer-row">
      <SelectName path={['pipes']} className="layer-name">
        <LineSwatch />
        <span className="layer-text">
          <span>Pipelines</span>
          <span className="small quiet num">{sub}</span>
        </span>
      </SelectName>
      <LayerMenu name="Pipelines" opener={opener} onNotBuilt={onNotBuilt} />
      <LayerEye name="Pipelines" on={on} onToggle={layer.onToggle} />
    </div>
  );
}

export function PipelinesLegend({ layer }: { layer: PipelinesLayer }) {
  const { state } = layer;
  if (state.phase === 'off') return null;
  const note = waiting(state);
  const date = pipelinesDate(state, layer.madeUp);
  return (
    <div className="legend-group">
      <h2>Pipelines</h2>
      {date && <span className="small quiet">{date}</span>}
      {note && <p className="quiet">{note}</p>}
      {state.phase === 'failed' && (
        <p className="quiet">
          The pipelines could not be loaded.{' '}
          <button type="button" className="link" onClick={layer.onRetry}>
            Try again
          </button>
        </p>
      )}
      {state.phase === 'ready' && state.load !== null && (
        <>
          <ul className="legend-rows" aria-label="Pipelines">
            <li>
              <LineSwatch />
              <span>A licensed pipeline</span>
              <span />
            </li>
          </ul>
          {state.truncated && <p className="small">Not every pipeline in view is shown.</p>}
        </>
      )}
    </div>
  );
}
