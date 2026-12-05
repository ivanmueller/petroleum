// The Township grid in Map settings (F-468; the approved board, version 1796497215-f2c1): not a
// layer but a setting of the map, beside Light and Satellite. A small square with a dashed edge,
// the name, a line saying what is shown, and the switch; under it, after a failure, Try again, and
// when the answer was cut, the note that says so. What the grid keeps and asks for is useGrid's rule,
// unchanged (F-456-12).

import { useRef } from 'react';

import type { GridState } from './useGrid';

/** What the workspace hands Map settings for the Township grid. */
export interface GridSettingProps {
  state: GridState;
  madeUp: boolean;
  on: boolean;
  onToggle: () => void;
  onRetry: () => void;
}

/** The line shown in place of a date (the province's grid answers with no date; the board's). */
export function gridLine(madeUp: boolean): string {
  return madeUp ? 'Alberta Township System (made up)' : 'Alberta Township System';
}

/** The setting's second line: what the grid shows now, as its layer row said before F-468. */
export function gridStatus(on: boolean, state: GridState, madeUp: boolean): string {
  if (!on) return 'Hidden';
  switch (state.phase) {
    case 'ready':
      return gridLine(madeUp);
    case 'failed':
      return 'Could not be loaded';
    case 'no-map':
      return 'Waiting for the map';
    case 'zoom-in':
    case 'too-wide':
      return 'Zoom in to see it';
    case 'no-view':
      return 'None in this view';
    default:
      return 'Loading';
  }
}

export function GridSetting({ state, madeUp, on, onToggle, onRetry }: GridSettingProps) {
  // Try again goes with the failure: the focus moves to the switch first, so it stays in Map
  // settings and Escape still closes them (F-468-R1-01).
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <div className="map-setting">
      <div className="map-setting-row">
        <span className="grid-swatch" aria-hidden="true" />
        <span className="layer-text">
          <span>Township grid</span>
          <span className="small quiet num">{gridStatus(on, state, madeUp)}</span>
        </span>
        <button
          ref={toggle}
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Township grid"
          className="switch"
          onClick={onToggle}
        >
          <span className="track">
            <span className="knob" />
          </span>
        </button>
      </div>
      {on && state.phase === 'failed' && (
        <p className="small quiet">
          The grid could not be loaded.{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              toggle.current?.focus();
              onRetry();
            }}
          >
            Try again
          </button>
        </p>
      )}
      {on && state.phase === 'ready' && state.truncated && (
        <p className="small">Not every line in view is shown.</p>
      )}
    </div>
  );
}
