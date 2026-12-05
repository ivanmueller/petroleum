import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS } from '@grain/domain';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { WELL_STATUS_COLOURS } from '../styles/tokens';
import type { OilMonth } from './answer';
import { oilTotal, statusCounts, topOperators } from './counts';
import { EditLayer } from './EditLayer';
import { applyFilters, isEmpty, type WellFilter } from './filters';
import { count, day, month, unit } from './format';
import { StatusMark, wellsDate } from './legendParts';
import type { WellsState } from './useWells';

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
  received,
  onRetry,
}: {
  /** With a ready answer, `wells` holds the wells the filters let through. */
  state: WellsState;
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
  /** How many wells were received for the view when the filters narrow them, else null. */
  received: number | null;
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
        {state.phase === 'ready' && received !== null && (
          <p className="small num">
            Filtered: {count(state.wells.length)} of {count(received)} wells received.
          </p>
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
      {state.phase === 'ready' && (
        <Figures state={state} oilMonth={oilMonth} filtered={received !== null} />
      )}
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

/** The menu after Edit the layer, in the board's order; a note for each item not built yet. */
const MENU_ITEMS: readonly [string, string | null][] = [
  ['Rename', 'Renaming a layer is not built yet.'],
  ['Zoom to the layer', 'Zooming to a layer is not built yet.'],
  ['View the data', null],
  ['Duplicate', 'Duplicating a layer is not built yet.'],
  ['Remove', 'Removing a layer is not built yet.'],
];

const MENU_WIDTH = 204;
const MENU_HEIGHT = 6 * 32 + 8;

/**
 * Where the menu opens, on the screen (it is fixed, so the panel's scrolling box cannot cut it):
 * beside the panel at the row, as the board draws it; where that would leave the screen (a phone),
 * under the button, or above it near the bottom.
 */
export function menuPlace(button: HTMLElement): { left: number; top: number } {
  const b = button.getBoundingClientRect();
  const panel = button.closest('.layers-panel')?.getBoundingClientRect() ?? b;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (panel.right + 8 + MENU_WIDTH <= w - 8)
    return { left: panel.right + 8, top: Math.max(8, Math.min(b.top - 4, h - MENU_HEIGHT - 8)) };
  const left = Math.max(8, Math.min(b.right - MENU_WIDTH, w - MENU_WIDTH - 8));
  const top =
    b.bottom + 4 + MENU_HEIGHT <= h - 8 ? b.bottom + 4 : Math.max(8, b.top - 4 - MENU_HEIGHT);
  return { left, top };
}

/** "More for Wells" and its menu (the board): Edit the layer, View the data; the rest are not
 * built yet. */
function LayerMenu({
  opener,
  onEdit,
  onViewData,
  onNotBuilt,
}: {
  opener: RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
  onViewData: () => void;
  onNotBuilt: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // Drawn in the map's stage, outside the glass panel: its backdrop filter would hold a fixed
  // menu inside its own scrolling box and cut it off.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = () => [
    ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
  ];
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !opener.current?.contains(t)) setOpen(false);
    };
    // Placed once on opening, so a change of the window's size closes it rather than leave it astray.
    const resized = () => {
      setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', resized);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('resize', resized);
    };
  }, [open, opener]);
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) opener.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      list[(at + step + list.length) % list.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      (e.key === 'Home' ? list[0] : list.at(-1))?.focus();
    } else if (e.key === 'Tab') {
      // The menu is drawn at the end of the stage; Tab goes back to its button, not past the map.
      e.preventDefault();
      close(true);
    }
  };
  return (
    <div className="layer-menu-anchor">
      <button
        ref={opener}
        type="button"
        className="ib"
        aria-label="More for Wells"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? 'wells-menu' : undefined}
        onClick={() => {
          if (!open && opener.current) {
            setAt(menuPlace(opener.current));
            setHost(opener.current.closest<HTMLElement>('.stage') ?? document.body);
          }
          setOpen((v) => !v);
        }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
          <circle cx="7" cy="2.5" r="1.3" />
          <circle cx="7" cy="7" r="1.3" />
          <circle cx="7" cy="11.5" r="1.3" />
        </svg>
      </button>
      {open &&
        host &&
        createPortal(
          <div
            id="wells-menu"
            ref={menu}
            className="layer-menu glass"
            style={at ?? undefined}
            role="menu"
            aria-label="More for Wells"
            onKeyDown={onKeyDown}
          >
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close(false);
                onEdit();
              }}
            >
              Edit the layer
            </button>
            {MENU_ITEMS.map(([name, note]) => (
              <button
                key={name}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={note === null ? undefined : 'quiet'}
                onClick={() => {
                  close(true);
                  if (note === null) onViewData();
                  else onNotBuilt(note);
                }}
              >
                {name}
              </button>
            ))}
          </div>,
          host,
        )}
    </div>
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
}: {
  state: WellsState;
  madeUp: boolean;
  on: boolean;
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

/** The legend and the layers, the glass panel at the map's top left (the board), and the layer's
 * editor beside it; at phone width the editor takes the panel's place (F-456-6-D1-01). */
export function LayersPanel({
  state,
  madeUp,
  oilMonth,
  on,
  filters,
  onFilters,
  onToggle,
  onRetry,
  layerOperators,
  onViewData,
  onEdit,
  onEditClose,
  onNotBuilt,
}: {
  state: WellsState;
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
  on: boolean;
  filters: readonly WellFilter[];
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
}) {
  const [tab, setTab] = useState<'legend' | 'layers'>('legend');
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  useEffect(() => {
    // Back to the button that opened the editor, once the panel is on show again.
    if (!editing && closed.current) {
      closed.current = false;
      opener.current?.focus();
    }
  }, [editing]);

  // The legend counts what the map draws: the same function over the same wells.
  const shown = useMemo(
    () => (state.phase === 'ready' ? applyFilters(filters, state.wells) : []),
    [state, filters],
  );
  const narrowed = filters.some((f) => !isEmpty(f));
  const legendState: WellsState = state.phase === 'ready' ? { ...state, wells: shown } : state;

  return (
    <>
      <section
        className={editing ? 'layers-panel glass has-editor' : 'layers-panel glass'}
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
              oilMonth={oilMonth}
              received={state.phase === 'ready' && narrowed ? state.wells.length : null}
              onRetry={onRetry}
            />
          </div>
        ) : (
          <div role="tabpanel" id="pane-layers" aria-labelledby="tab-layers" className="panel-body">
            <Layers
              state={state}
              madeUp={madeUp}
              on={on}
              opener={opener}
              onToggle={onToggle}
              onEdit={() => {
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
      {editing && (
        <EditLayer
          state={state}
          madeUp={madeUp}
          filters={filters}
          onFilters={onFilters}
          layerOperators={layerOperators}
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
