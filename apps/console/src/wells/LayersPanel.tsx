import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS, type St37StatusClass } from '@grain/domain';
import { useState } from 'react';

import { WELL_MARK_RINGS, WELL_STATUS_COLOURS } from '../styles/tokens';
import type { OilMonth } from './answer';
import { oilTotal, statusCounts, topOperators } from './counts';
import { count, day, dayOf, month, unit } from './format';
import { MARK_SHAPES } from './marks';
import type { WellsState } from './useWells';

/** A status's mark as the map draws it (wells/marks.ts), for the legend. */
export function StatusMark({ status }: { status: St37StatusClass }) {
  const colour = WELL_STATUS_COLOURS[status];
  const shape = MARK_SHAPES[status];
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="6.5" fill={WELL_MARK_RINGS.edge} />
      <circle cx="9" cy="9" r="5.5" fill={WELL_MARK_RINGS.inner} />
      {shape === 'ring' ? (
        <circle cx="9" cy="9" r="3.4" fill="none" stroke={colour} strokeWidth="1.7" />
      ) : (
        <circle cx="9" cy="9" r="4.25" fill={colour} />
      )}
      {shape === 'slash' && (
        <path
          d="M6.2 11.8 11.8 6.2"
          stroke={WELL_MARK_RINGS.inner}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

/** The wells' date line: the publisher's file and the load, named apart (F-456-5-D1-05). */
export function wellsDate(state: WellsState, madeUp: boolean): string {
  if (state.phase !== 'ready') return '';
  const { sourceDate, loadedAt } = state.source;
  const loaded = `loaded ${dayOf(loadedAt)}`;
  const line = sourceDate ? `File of ${day(sourceDate)}, ${loaded}` : `Loaded ${dayOf(loadedAt)}`;
  return madeUp ? `${line} (made up)` : line;
}

function waiting(state: WellsState): string | null {
  switch (state.phase) {
    case 'no-map':
      return 'The wells are drawn once the map has loaded.';
    case 'loading':
      return 'Loading the wells in view…';
    case 'no-view':
      return 'No wells can be asked for in this view.';
    default:
      return null;
  }
}

function Legend({
  state,
  madeUp,
  oilMonth,
  onRetry,
}: {
  state: WellsState;
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
  onRetry: () => void;
}) {
  if (state.phase === 'off')
    return <p className="quiet">No layer is shown. Open Layers to add one.</p>;
  const note = waiting(state);
  return (
    <>
      <div className="legend-group">
        <h2>Wells</h2>
        {state.phase === 'ready' && <span className="small quiet">{wellsDate(state, madeUp)}</span>}
        {note && <p className="quiet">{note}</p>}
        {state.phase === 'failed' && (
          <p className="quiet">
            The wells could not be loaded.{' '}
            <button type="button" className="link" onClick={onRetry}>
              Try again
            </button>
          </p>
        )}
        {state.phase === 'ready' && (
          <ul className="legend-rows" aria-label="Wells by status, in view">
            {statusCounts(state.wells).map(({ status, count: n }) => (
              <li key={status}>
                <StatusMark status={status} />
                <span>{ST37_STATUS_LABELS[status]}</span>
                <span className="num quiet">{count(n)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {state.phase === 'ready' && <Figures state={state} oilMonth={oilMonth} />}
    </>
  );
}

function Figures({
  state,
  oilMonth,
}: {
  state: Extract<WellsState, { phase: 'ready' }>;
  oilMonth: OilMonth | undefined;
}) {
  const ops = topOperators(state.wells);
  const most = ops[0]?.count ?? 1;
  const oil = oilMonth ? oilTotal(state.wells, oilMonth) : null;
  return (
    <>
      <div className="divider" />
      <p className="small quiet">Counts of the wells in view.</p>
      {state.truncated && <p className="small">Not every well in view is shown.</p>}
      <div className="figures">
        <div>
          <span className="small quiet">Wells shown</span>
          <span className="num figure">{count(state.wells.length)}</span>
        </div>
        {oilMonth && oil && (
          <div>
            <span className="small quiet">Oil, {month(oilMonth.month)}</span>
            <span className="num figure">
              {oil.total === null ? '—' : count(oil.total)}{' '}
              <span className="figure-unit">{unit(oilMonth.unit)}</span>
            </span>
          </div>
        )}
      </div>
      {oilMonth && oil && (
        <>
          <div className="small quiet prelim-line">
            {oilMonth.preliminary && <span className="tag-preliminary">Preliminary</span>}
            <span>
              Production to {month(oilMonth.month)}, loaded {day(oilMonth.loadedOn)}
            </span>
          </div>
          {oil.known < oil.of && (
            <p className="small quiet">
              From {count(oil.known)} of {count(oil.of)} wells; the others’ oil is not known.
            </p>
          )}
        </>
      )}
      {ops.length > 0 && (
        <div className="operators">
          <span className="small quiet">Wells by operator</span>
          <ul>
            {ops.map((o) => (
              <li key={o.name}>
                <div className="operator-line">
                  <span>{o.name}</span>
                  <span className="num">{count(o.count)}</span>
                </div>
                <span
                  className="operator-bar"
                  style={{ width: `${String(Math.round((o.count / most) * 100))}%` }}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** The seven status colours, as the Wells row's swatch (by status). */
const statusSwatch = `conic-gradient(${ST37_STATUS_CLASSES.map((s, i) => {
  const step = 100 / ST37_STATUS_CLASSES.length;
  return `${WELL_STATUS_COLOURS[s]} ${String(i * step)}% ${String((i + 1) * step)}%`;
}).join(', ')})`;

function Layers({
  state,
  madeUp,
  on,
  onToggle,
  onNotBuilt,
}: {
  state: WellsState;
  madeUp: boolean;
  on: boolean;
  onToggle: () => void;
  onNotBuilt: (text: string) => void;
}) {
  const sub = !on
    ? 'Hidden'
    : state.phase === 'ready'
      ? wellsDate(state, madeUp)
      : state.phase === 'failed'
        ? 'Could not be loaded'
        : state.phase === 'no-map'
          ? 'Waiting for the map'
          : 'Loading';
  return (
    <div className="layer-list">
      <div className="layer-row">
        <div className="layer-name">
          <span className="layer-swatch" style={{ background: statusSwatch }} />
          <span className="layer-text">
            <span>Wells</span>
            <span className="small quiet num">{sub}</span>
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Show Wells"
          className="switch"
          onClick={onToggle}
        >
          <span className="track">
            <span className="knob" />
          </span>
        </button>
        <button
          type="button"
          className="ib"
          aria-label="More for Wells"
          aria-haspopup="menu"
          onClick={() => {
            onNotBuilt('Editing a layer is not built yet.');
          }}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
            <circle cx="7" cy="2.5" r="1.3" />
            <circle cx="7" cy="7" r="1.3" />
            <circle cx="7" cy="11.5" r="1.3" />
          </svg>
        </button>
      </div>
      <button
        type="button"
        className="add-layer"
        onClick={() => {
          onNotBuilt('Adding a layer is not built yet.');
        }}
      >
        Add a layer
      </button>
    </div>
  );
}

/** The legend and the layers, the glass panel at the map's top left (the board). */
export function LayersPanel({
  state,
  madeUp,
  oilMonth,
  on,
  onToggle,
  onRetry,
  onNotBuilt,
}: {
  state: WellsState;
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
  on: boolean;
  onToggle: () => void;
  onRetry: () => void;
  onNotBuilt: (text: string) => void;
}) {
  const [tab, setTab] = useState<'legend' | 'layers'>('legend');
  return (
    <section className="layers-panel glass" aria-label="Legend and layers">
      <div role="tablist" className="panel-tabs">
        <button
          type="button"
          role="tab"
          id="tab-legend"
          aria-selected={tab === 'legend'}
          aria-controls="pane-legend"
          onClick={() => {
            setTab('legend');
          }}
        >
          Legend
        </button>
        <button
          type="button"
          role="tab"
          id="tab-layers"
          aria-selected={tab === 'layers'}
          aria-controls="pane-layers"
          onClick={() => {
            setTab('layers');
          }}
        >
          Layers
        </button>
      </div>
      {tab === 'legend' ? (
        <div role="tabpanel" id="pane-legend" aria-labelledby="tab-legend" className="panel-body">
          <Legend state={state} madeUp={madeUp} oilMonth={oilMonth} onRetry={onRetry} />
        </div>
      ) : (
        <div role="tabpanel" id="pane-layers" aria-labelledby="tab-layers" className="panel-body">
          <Layers
            state={state}
            madeUp={madeUp}
            on={on}
            onToggle={onToggle}
            onNotBuilt={onNotBuilt}
          />
        </div>
      )}
    </section>
  );
}
