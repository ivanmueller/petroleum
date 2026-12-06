import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS } from '@grain/domain';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';

import { EditFormations } from '../formations/EditFormations';
import { FormationsLegend, FormationsRow, type FormationsLayer } from '../formations/LayerParts';
import { LandSalesLegend, LandSalesRow, type LandSalesLayer } from '../landSales/LayerParts';
import { PipelinesLegend, PipelinesRow, type PipelinesLayer } from '../pipelines/LayerParts';
import { WELL_STATUS_COLOURS } from '../styles/tokens';
import type { OilMonth } from './answer';
import { oilTotal, statusCounts, topOperators } from './counts';
import { EditLayer } from './EditLayer';
import { LayerMenu } from './LayerMenu';
import type { LimitFilter } from '../formations/limit';
import { applyFilters, isEmpty, type AppliedFilter, type WellFilter } from './filters';
import { count, day, month, unit } from './format';
import { StatusMark, wellsDate } from './legendParts';
import type { LegsSummary, WellsDisplay } from './mapLayer';
import type { WellsState } from './useWells';

export { menuPlace } from './LayerMenu';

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
  received,
  limited,
  onRetry,
  display,
  legs,
}: {
  display: WellsDisplay;
  /** What the legs came to when drawn (F-475-3), or null. */
  legs: LegsSummary | null;
  /** With a ready answer, `wells` holds the wells the filters let through. */
  state: WellsState;
  madeUp: boolean;
  /** How many wells were received for the view when the filters narrow them, else null. */
  received: number | null;
  /** The Formations layer's ticks limit the wells (F-475-5b). */
  limited: boolean;
  onRetry: () => void;
}) {
  if (state.phase === 'off') return null;
  const note = waiting(state);
  return (
    <>
      <div className="legend-group">
        <h2>Wells</h2>
        {state.phase === 'ready' && <span className="small quiet">{wellsDate(state, madeUp)}</span>}
        {state.phase === 'ready' && received !== null && (
          <p className="small num">
            Filtered: {count(state.wells.length)} of {count(received)} wells received.
          </p>
        )}
        {state.phase === 'ready' && limited && (
          <p className="small quiet">Limited to the pools and zones ticked under Formations.</p>
        )}
        {state.phase === 'ready' && received !== null && state.wells.length === 0 && (
          <p className="small quiet">No well received for this view passes the filters.</p>
        )}
        {note && <p className="quiet">{note}</p>}
        {state.phase === 'failed' && (
          <p className="quiet">
            The wells could not be loaded.{' '}
            <button type="button" className="link" onClick={onRetry}>
              Try again
            </button>
          </p>
        )}
        {state.phase === 'ready' && display.showAs === 'legs' && legs && legs.omitted > 0 && (
          <p className="small quiet">
            Legs are drawn for the first wells loaded; {count(legs.omitted)} are shown as dots.
          </p>
        )}
        {state.phase === 'ready' && display.showAs === 'legs' && (
          <p className="small quiet">
            {display.shade
              ? 'Lines show when zoomed in; farther out the shading shows, with the dots of wells not yet drilled.'
              : 'Lines show when zoomed in; farther out only the dots show.'}
          </p>
        )}
        {state.phase === 'ready' && display.shade && state.truncated && (
          <p className="small quiet">
            The shading is drawn from the wells loaded, not every well in view.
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
            {display.showAs === 'legs' && display.planned && legs && legs.planned > 0 && (
              <li>
                <span className="planned-swatch" aria-hidden="true" />
                <span>Planned line</span>
                <span className="num quiet">{count(legs.planned)}</span>
              </li>
            )}
          </ul>
        )}
        {state.phase === 'ready' && display.shade && state.wells.length > 0 && (
          <ul className="legend-rows" aria-label="Shading">
            <li>
              <span className="shade-swatch" aria-hidden="true" />
              <span>Shading when zoomed out: stronger where wells are denser</span>
            </li>
          </ul>
        )}
      </div>
    </>
  );
}

function Figures({
  state,
  oilMonth,
  filtered,
}: {
  state: Extract<WellsState, { phase: 'ready' }>;
  oilMonth: OilMonth | undefined;
  filtered: boolean;
}) {
  const ops = topOperators(state.wells);
  const most = ops[0]?.count ?? 1;
  const oil = oilMonth ? oilTotal(state.wells, oilMonth) : null;
  return (
    <>
      <div className="divider" />
      <p className="small quiet">
        {filtered
          ? 'Counts of the wells in view that pass the filters.'
          : 'Counts of the wells in view.'}
      </p>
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
  opener,
  onToggle,
  onEdit,
  onViewData,
  onNotBuilt,
  pipelines,
  landSales,
  formations,
  formsOpener,
  onEditForms,
}: {
  state: WellsState;
  madeUp: boolean;
  on: boolean;
  pipelines: PipelinesLayer;
  landSales: LandSalesLayer;
  formations: FormationsLayer;
  formsOpener: RefObject<HTMLButtonElement | null>;
  onEditForms: () => void;
  opener: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onEdit: () => void;
  onViewData: () => void;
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
        <LayerMenu
          opener={opener}
          onEdit={onEdit}
          onViewData={onViewData}
          onNotBuilt={onNotBuilt}
        />
      </div>
      <FormationsRow
        layer={formations}
        opener={formsOpener}
        onEdit={onEditForms}
        onNotBuilt={onNotBuilt}
      />
      <LandSalesRow layer={landSales} onNotBuilt={onNotBuilt} />
      <PipelinesRow layer={pipelines} onNotBuilt={onNotBuilt} />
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

/** The two tabs of the Layers panel. */
export type PanelTab = 'legend' | 'layers';

/** The legend and the layers, the glass panel at the map's top left (the board), and the layer's
 * editor beside it; at phone width the editor takes the panel's place (F-456-6-D1-01). */
export function LayersPanel({
  state,
  madeUp,
  oilMonth,
  on,
  filters,
  limit = null,
  onFilters,
  onToggle,
  onRetry,
  layerOperators,
  onViewData,
  onEdit,
  onEditClose,
  onNotBuilt,
  pipelines,
  landSales,
  formations,
  tab: shownTab,
  onTab,
  display,
  onDisplay,
  legs,
}: {
  /** How the wells are drawn (F-475-3), its change, and what the legs came to. */
  display: WellsDisplay;
  onDisplay: (next: WellsDisplay) => void;
  legs: LegsSummary | null;
  state: WellsState;
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
  on: boolean;
  /** The Pipelines layer (F-456-10): its state, its switch and its Try again. */
  pipelines: PipelinesLayer;
  /** The Land sales layer (F-456-11), the same. */
  landSales: LandSalesLayer;
  /** The Formations layer (F-475-5a): its state, switches and Try again. */
  formations: FormationsLayer;
  filters: readonly WellFilter[];
  /** The limit the Formations layer's pool and zone ticks make (F-475-5b), applied after the filters. */
  limit?: LimitFilter | null;
  onFilters: (next: WellFilter[]) => void;
  onToggle: () => void;
  onRetry: () => void;
  /** Every operator of the whole layer, where the source holds it all (F-456-7-D1-03). */
  layerOperators?: readonly (string | null)[] | undefined;
  /** Opens the table; it is given the button to return to, More for Wells. */
  onViewData?: ((opener: HTMLElement | null) => void) | undefined;
  /** Told when the layer's editor opens (F-456-8-R2-02). */
  onEdit?: (() => void) | undefined;
  /** Told when the layer's editor closes (F-462). */
  onEditClose?: (() => void) | undefined;
  onNotBuilt: (text: string) => void;
  /** Legend or Layers, where the workspace holds it, so a switch of workspace keeps it (F-456-14-R1-03). */
  tab?: PanelTab | undefined;
  onTab?: ((tab: PanelTab) => void) | undefined;
}) {
  const [ownTab, setOwnTab] = useState<PanelTab>(shownTab ?? 'legend');
  const tab = shownTab ?? ownTab;
  const setTab = (next: PanelTab) => {
    setOwnTab(next);
    onTab?.(next);
  };
  // One editor at a time: the Wells' or the Formations' (F-475-5a).
  const [editing, setEditing] = useState(false);
  const [editingForms, setEditingForms] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const formsOpener = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  const closedForms = useRef(false);
  useEffect(() => {
    // Back to the button that opened the editor, once the panel is on show again.
    if (!editing && closed.current) {
      closed.current = false;
      opener.current?.focus();
    }
  }, [editing]);
  useEffect(() => {
    if (!editingForms && closedForms.current) {
      closedForms.current = false;
      // The Layers tab may be gone by now (the Legend chosen while the editor stayed open): the
      // selected tab takes the focus then (F-475-5a-R1-02).
      (
        formsOpener.current ??
        document.querySelector<HTMLElement>('.panel-tabs [aria-selected="true"]')
      )?.focus();
    }
  }, [editingForms]);

  // The legend counts what the map draws: the same function over the same wells.
  const applied = useMemo<readonly AppliedFilter[]>(
    () => (limit ? [...filters, limit] : filters),
    [filters, limit],
  );
  const shown = useMemo(
    () => (state.phase === 'ready' ? applyFilters(applied, state.wells) : []),
    [state, applied],
  );
  const narrowed = applied.some((f) => !isEmpty(f));
  const legendState: WellsState = state.phase === 'ready' ? { ...state, wells: shown } : state;

  return (
    <>
      <section
        className={editing || editingForms ? 'layers-panel glass has-editor' : 'layers-panel glass'}
        aria-label="Legend and layers"
      >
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
            <Legend
              state={legendState}
              madeUp={madeUp}
              received={state.phase === 'ready' && narrowed ? state.wells.length : null}
              limited={limit !== null}
              onRetry={onRetry}
              display={display}
              legs={legs}
            />
            <FormationsLegend layer={formations} />
            <LandSalesLegend layer={landSales} />
            <PipelinesLegend layer={pipelines} />
            {legendState.phase === 'ready' && (
              <Figures state={legendState} oilMonth={oilMonth} filtered={narrowed} />
            )}
            {/* The Township grid is a map setting, not a layer (F-468): it does not count here. */}
            {state.phase === 'off' &&
              pipelines.state.phase === 'off' &&
              landSales.state.phase === 'off' &&
              formations.state.phase === 'off' && (
                <p className="quiet">No layer is on. Switch one on in Layers, or add one.</p>
              )}
          </div>
        ) : (
          <div role="tabpanel" id="pane-layers" aria-labelledby="tab-layers" className="panel-body">
            <Layers
              state={state}
              madeUp={madeUp}
              on={on}
              pipelines={pipelines}
              landSales={landSales}
              formations={formations}
              formsOpener={formsOpener}
              onEditForms={() => {
                setEditing(false);
                setEditingForms(true);
                onEdit?.();
              }}
              opener={opener}
              onToggle={onToggle}
              onEdit={() => {
                setEditingForms(false);
                setEditing(true);
                onEdit?.();
              }}
              onViewData={() => {
                onViewData?.(opener.current);
              }}
              onNotBuilt={onNotBuilt}
            />
          </div>
        )}
      </section>
      {editingForms && (
        <EditFormations
          layer={formations}
          onClose={() => {
            closedForms.current = true;
            setEditingForms(false);
            onEditClose?.();
          }}
        />
      )}
      {editing && (
        <EditLayer
          state={state}
          madeUp={madeUp}
          filters={filters}
          limit={limit}
          onFilters={onFilters}
          layerOperators={layerOperators}
          display={display}
          onDisplay={onDisplay}
          onNotBuilt={onNotBuilt}
          onClose={() => {
            closed.current = true;
            setEditing(false);
            onEditClose?.();
          }}
        />
      )}
    </>
  );
}
