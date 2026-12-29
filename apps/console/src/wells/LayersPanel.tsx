import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS } from '@grain/domain';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';

import { EditFormations } from '../formations/EditFormations';
import { EditPipelines } from '../pipelines/EditPipelines';
import { AddLayerPanel } from '../layers/AddLayerPanel';
import { ColumnTree } from '../layers/ColumnTree';
import { LayerName } from '../layers/LayerName';
import { SelectionContext, type SelPath } from '../layers/selection';
import {
  addGroup,
  groupOf,
  hiddenByGroup,
  inColumn,
  LAYER_NAMES,
  nextGroupId,
  type Column,
  type LayerKey,
} from '../layers/column';
import { FormationsLegend, FormationsRow, type FormationsLayer } from '../formations/LayerParts';
import { LandSalesLegend, LandSalesRow, type LandSalesLayer } from '../landSales/LayerParts';
import { PipelinesLegend, PipelinesRow, type PipelinesLayer } from '../pipelines/LayerParts';
import { LAYER_SWATCHES, WELL_STATUS_COLOURS } from '../styles/tokens';
import type { OilMonth } from './answer';
import { oilTotal, statusCounts, topOperators } from './counts';
import { EditLayer, type Page } from './EditLayer';
import { FilterTree, type EditAt } from './FilterTree';
import { PartsTree, type PartKey } from './PartsTree';
import { LayerEye, LegendIcon, SidebarIcon } from './LayerEye';
import { LayerMenu, PopMenu } from './LayerMenu';
import type { LimitFilter } from '../formations/limit';
import {
  applyFilters,
  isEmpty,
  albertaToday,
  resolveFilters,
  type AppliedFilter,
  type FilterKind,
  type WellFilter,
} from './filters';
import { count, day, month, unit } from './format';
import { StatusMark, wellsDate } from './legendParts';
import { DEFAULT_HOLES_LOOK, DEFAULT_LATERALS_LOOK, lineOneColour } from './look';
import { DETAIL_GONE, type Backdrop, type LegsSummary, type WellsDisplay } from './mapLayer';
import { SymbolSwitches } from './SymbolSwitches';
import type { WellSymbol } from './symbol';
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
  onHiddenSymbols,
  legs,
  zoom = null,
  backdrop = 'light',
}: {
  display: WellsDisplay;
  onHiddenSymbols: (hidden: readonly WellSymbol[]) => void;
  /** What the legs came to when drawn (F-475-3), or null. */
  legs: LegsSummary | null;
  /** The base map: Black laterals are keyed white on Satellite, as drawn (F-512-BOT-01). */
  backdrop?: Backdrop;
  /**
   * The map's zoom, or null when not known: the laterals are keyed only above the zoom where they
   * are drawn (F-502-2b-R1-01).
   */
  zoom?: number | null;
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
  // The key keys only what the map draws (F-502-2b-D1-01): the status marks while a drawn section
  // is coloured by status, and each drawn section in one colour by its own row. The counts by
  // status are facts, shown whatever the colours.
  const holesLook = display.holesLook ?? DEFAULT_HOLES_LOOK;
  const lateralsLook = display.lateralsLook ?? DEFAULT_LATERALS_LOOK;
  // The surface holes as symbols (F-510-3b), the laterals on or off (F-512).
  // The symbols' switches stay in the legend while anything of the wells is drawn: a symbol switched
  // off keeps its laterals off with the surface holes hidden (F-512-R1-01).
  // And while the shading is on, which they filter too (F-514-D1-01).
  const holesBySymbol =
    (display.holes || display.laterals || display.shade) && holesLook.colour === 'symbol';
  const holesByStatus = display.holes && holesLook.colour === 'status';
  // The laterals are drawn only above DETAIL_GONE: below it they are not keyed (F-502-2b-R1-01).
  const lateralsDrawn = display.laterals && (zoom === null || zoom > DETAIL_GONE);
  const lateralsByStatus = lateralsDrawn && lateralsLook.colour === 'status';
  const byStatus = holesByStatus || lateralsByStatus;
  const ones = [
    ...(display.holes && holesLook.colour === 'one'
      ? [{ name: 'Surface holes', swatch: LAYER_SWATCHES[holesLook.one] }]
      : []),
    ...(lateralsDrawn && lateralsLook.colour === 'one'
      ? [
          {
            name: 'Laterals',
            swatch: {
              name:
                lineOneColour(lateralsLook, backdrop) === LAYER_SWATCHES[lateralsLook.one].colour
                  ? LAYER_SWATCHES[lateralsLook.one].name
                  : `${LAYER_SWATCHES[lateralsLook.one].name}, white on Satellite`,
              colour: lineOneColour(lateralsLook, backdrop) ?? '',
            },
          },
        ]
      : []),
  ];
  const plannedColour = lineOneColour(lateralsLook, backdrop);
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
          <p className="small quiet">Limited to a formation under Formations.</p>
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
        {state.phase === 'ready' && !display.holes && !display.laterals && (
          <p className="small quiet">Surface holes and laterals are both off.</p>
        )}
        {state.phase === 'ready' && display.laterals && legs && legs.omitted > 0 && (
          <p className="small quiet">
            {display.holes
              ? `Lines are drawn for the first wells loaded; ${count(legs.omitted)} are shown by their surface holes alone.`
              : `Lines are drawn for the first wells loaded; ${count(legs.omitted)} have none and are not shown while Surface holes is off.`}
          </p>
        )}
        {state.phase === 'ready' && display.laterals && (
          <p className="small quiet">
            {display.holes
              ? display.shade
                ? 'Laterals show when zoomed in; farther out only the shading shows.'
                : 'Laterals show when zoomed in; farther out only the surface holes show.'
              : display.shade
                ? 'Laterals show when zoomed in; farther out only the shading shows.'
                : 'Laterals show when zoomed in; farther out nothing of the wells is drawn.'}
          </p>
        )}
        {state.phase === 'ready' && display.shade && state.truncated && (
          <p className="small quiet">
            The shading is drawn from the wells loaded, not every well in view.
          </p>
        )}
        {state.phase === 'ready' && ones.length > 0 && (
          <ul className="legend-rows" aria-label="Colours">
            {ones.map((o) => (
              <li key={o.name}>
                <span
                  className="one-swatch"
                  aria-hidden="true"
                  style={{ background: o.swatch.colour }}
                />
                <span>
                  {o.name}: {o.swatch.name}
                </span>
                <span />
              </li>
            ))}
          </ul>
        )}
        {state.phase === 'ready' && byStatus && !holesByStatus && (
          <p className="small quiet">Status colours: the laterals.</p>
        )}
        {state.phase === 'ready' && holesBySymbol && (
          <>
            <SymbolSwitches
              wells={state.wells}
              hidden={display.hiddenSymbols ?? []}
              onHidden={onHiddenSymbols}
              label="Wells by symbol, in view"
            />
            <p className="small quiet">
              A row switches its wells off and on. Not classified: a well whose fluid, use or state
              the AER&rsquo;s fields do not establish; never drawn as another.
            </p>
          </>
        )}
        {state.phase === 'ready' &&
          holesBySymbol &&
          (lateralsByStatus ||
            (display.laterals && display.planned && legs && legs.planned > 0)) && (
            // The laterals' own key beside the symbols (F-512-D1-06): their status colours, names
            // alone (a well counted may have no line), and the planned line.
            <ul className="legend-rows" aria-label="Laterals">
              {lateralsByStatus &&
                ST37_STATUS_CLASSES.map((s) => (
                  <li key={s}>
                    <StatusMark status={s} />
                    <span>{ST37_STATUS_LABELS[s]}</span>
                    <span />
                  </li>
                ))}
              {display.laterals && display.planned && legs && legs.planned > 0 && (
                <PlannedRow colour={plannedColour} n={legs.planned} />
              )}
            </ul>
          )}
        {state.phase === 'ready' && !holesBySymbol && (
          <ul className="legend-rows" aria-label="Wells by status, in view">
            {statusCounts(state.wells).map(({ status, count: n }) => (
              <li key={status}>
                {byStatus ? <StatusMark status={status} /> : <span />}
                <span>{ST37_STATUS_LABELS[status]}</span>
                <span className="num quiet">{count(n)}</span>
              </li>
            ))}
            {display.laterals && display.planned && legs && legs.planned > 0 && (
              <PlannedRow colour={plannedColour} n={legs.planned} />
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

/** The planned line's key, in the laterals' one colour where they have one, with its count. */
function PlannedRow({ colour, n }: { colour: string | null; n: number }) {
  return (
    <li>
      <span
        className="planned-swatch"
        aria-hidden="true"
        style={colour ? { borderTopColor: colour } : undefined}
      />
      <span>Planned line</span>
      <span className="num quiet">{count(n)}</span>
    </li>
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
            {oilMonth.preliminary && <span className="tag tag-review">Preliminary</span>}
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

/** The Wells layer's parts open at first (F-512). */
const PARTS_OPEN: ReadonlySet<PartKey> = new Set<PartKey>(['holes', 'laterals']);

/** The Wells layer's row: the fold of its parts and filters, its name, its menu, its eye. */
function WellsRow({
  state,
  on,
  inHiddenGroup,
  opener,
  onToggle,
  onEdit,
  onViewData,
  onNotBuilt,
  unfolded,
  onFold,
  foldButton,
}: {
  /** Whether its filters stand open under it (F-502-1), and the button that folds them. */
  unfolded: boolean;
  onFold: () => void;
  foldButton: RefObject<HTMLButtonElement | null>;
  state: WellsState;
  on: boolean;
  /** Its group's eye hides it, its own eye apart (F-495). */
  inHiddenGroup: boolean;
  opener: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onEdit: () => void;
  onViewData: () => void;
  onNotBuilt: (text: string) => void;
}) {
  return (
    <div className="layer-row has-fold">
      <button
        ref={foldButton}
        type="button"
        className="ib ib-small tree-fold"
        aria-expanded={unfolded}
        aria-label={unfolded ? 'Fold Wells' : 'Unfold Wells'}
        onClick={onFold}
      >
        <svg
          className={unfolded ? 'tree-chevron open' : 'tree-chevron'}
          width="9"
          height="9"
          viewBox="0 0 10 10"
          fill="currentColor"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M3 1.5 7.5 5 3 8.5z" />
        </svg>
      </button>
      <LayerName
        path={['wells']}
        swatch={<span className="layer-swatch" style={{ background: statusSwatch }} />}
        name="Wells"
        failed={on && state.phase === 'failed'}
        groupHidden={on && inHiddenGroup}
      />
      <LayerMenu opener={opener} onEdit={onEdit} onViewData={onViewData} onNotBuilt={onNotBuilt} />
      <LayerEye name="Wells" on={on} onToggle={onToggle} />
    </div>
  );
}

/** The wells the legend counts: the same function over the same wells as the map draws. */
function useShown(
  state: WellsState,
  filters: readonly WellFilter[],
  limit: LimitFilter | null,
  today: string | undefined,
) {
  const day = today ?? albertaToday();
  const applied = useMemo<readonly AppliedFilter[]>(() => {
    const resolved = resolveFilters(filters, day);
    return limit ? [...resolved, limit] : resolved;
  }, [filters, limit, day]);
  const shown = useMemo(
    () => (state.phase === 'ready' ? applyFilters(applied, state.wells) : []),
    [state, applied],
  );
  const narrowed = applied.some((f) => !isEmpty(f));
  const legendState: WellsState = state.phase === 'ready' ? { ...state, wells: shown } : state;
  return { narrowed, legendState };
}

/**
 * The layers column (F-491; the board "Layers as a column, legend behind a button"): glass, at the
 * left of the map from the top bar to the bottom, a row for each layer with its eye and its menu,
 * the plus to add a layer in its head and the button that hides it at its foot. The layer's editor
 * opens beside it, over the map. Hidden, only the editor (if open) stays.
 */
export function LayersColumn({
  open,
  onHide,
  state,
  madeUp,
  on,
  filters,
  limit = null,
  today,
  onFilters,
  onToggle,
  layerOperators,
  onViewData,
  onEdit,
  onEditClose,
  onNotBuilt,
  pipelines,
  landSales,
  formations,
  display,
  onDisplay,
  column,
  onColumn,
  workspaceId,
  workspaceName = '',
  addAsked = 0,
  onAddLayer,
  onAddClose,
  onRemove,
}: {
  /**
   * A layer removed, or a group with its layers (F-496): out of the column, its settings back to
   * its start, in one change of the workspace.
   */
  onRemove: (removed: { layer: LayerKey } | { group: string }) => void;
  /** Counts the map toolbar's "Add a layer" presses: each opens the panel (none on mounting). */
  addAsked?: number;
  /** The workspace's name, over "Add a layer". */
  workspaceName?: string;
  /** "Add a layer" (F-481-1): the layer put in the column, on, with its starting settings. */
  onAddLayer?: ((key: LayerKey) => void) | undefined;
  /**
   * Told when "Add a layer" closes, or the Wells editor it opened: the shared place is released,
   * the focus going back to the plus, not to a well's panel (F-481-1-D1-03).
   */
  onAddClose?: (() => void) | undefined;
  /** The workspace in force: a name being typed is dropped when another takes over. */
  workspaceId?: string;
  /** The column's order and its groups (F-491-2, F-495), and its change. */
  column: Column;
  onColumn: (next: Column) => void;
  /** Whether the column is on show (the workspace's choice, F-491). */
  open: boolean;
  /** Hides the column; the map's "Show the layers" button takes the focus. */
  onHide: () => void;
  /** How the wells are drawn (F-475-3) and its change. */
  display: WellsDisplay;
  onDisplay: (next: WellsDisplay) => void;
  state: WellsState;
  madeUp: boolean;
  on: boolean;
  /** The Pipelines layer (F-456-10): its state, its eye and its Try again. */
  pipelines: PipelinesLayer;
  /** The Land sales layer (F-456-11), the same. */
  landSales: LandSalesLayer;
  /** The Formations layer (F-475-5a): its state, switches and Try again. */
  formations: FormationsLayer;
  filters: readonly WellFilter[];
  /** The limit the Formations layer's pool and zone ticks make (F-475-5b), applied after the filters. */
  limit?: LimitFilter | null;
  /** The workspace's date, the one the presets are resolved with (F-499-1-D1-01). */
  today?: string | undefined;
  onFilters: (next: WellFilter[]) => void;
  onToggle: () => void;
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
  // One editor at a time: the Wells', the Formations' (F-475-5a) or the Pipelines' (F-515-2).
  const [editing, setEditing] = useState(false);
  const [editingForms, setEditingForms] = useState(false);
  const [editingPipes, setEditingPipes] = useState(false);
  // Asked for again while open, the editor opens anew, its heading taking the focus (F-515-2-R1-01).
  const [pipesTurn, setPipesTurn] = useState(0);
  // "Add a layer" (F-481-1), and whether the Wells editor was opened from it ("Add & filter"): then
  // it stands in its place, opens on "Add a filter", and its back leads to "Add a layer".
  const [adding, setAdding] = useState(false);
  const [editFromAdd, setEditFromAdd] = useState(false);
  const [said, setSaid] = useState('');
  // The Wells layer's filters as a tree under its row (F-502-1): whether they stand open, which of
  // them are unfolded, the row picked in the column, the page the editor opens on, and the button
  // it gives the focus back to. This page's memory, each let go when another workspace takes over.
  const [wellsUnfolded, setWellsUnfolded] = useState(false);
  const [unfolded, setUnfolded] = useState<ReadonlySet<FilterKind>>(new Set());
  // The Wells layer's parts unfolded (F-512): both, as the board draws them.
  const [partsOpen, setPartsOpen] = useState<ReadonlySet<PartKey>>(PARTS_OPEN);
  // The wells the switches count: the legend's own (F-512).
  const { legendState: counted } = useShown(state, filters, limit, today);
  const [selected, setSelected] = useState<SelPath | null>(null);
  const [editPage, setEditPage] = useState<Page>('layer');
  const [editTurn, setEditTurn] = useState(0);
  const [treeSaid, setTreeSaid] = useState('');
  const editOpener = useRef<HTMLElement | null>(null);
  const foldButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setWellsUnfolded(false);
    setUnfolded(new Set());
    setPartsOpen(PARTS_OPEN);
    setSelected(null);
  }, [workspaceId]);
  // A click anywhere but on the column's rows, the editor or a menu lets the selection go (the
  // owner, 2026-12-08), the map, the top bar, the column's heading and its empty space included.
  useEffect(() => {
    if (selected === null) return;
    const away = (e: PointerEvent) => {
      const t = e.target;
      if (
        t instanceof Element &&
        t.closest('.layers-column .layer-slot, .edit-layer, [role="menu"]') !== null
      )
        return;
      setSelected(null);
    };
    document.addEventListener('pointerdown', away, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
    };
  }, [selected]);
  const selection = useMemo(() => ({ selected, select: setSelected }), [selected]);
  const say = (line: string) => {
    setTreeSaid((was) => (was === line ? `${line}\u00a0` : line));
  };
  const addClosed = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const formsOpener = useRef<HTMLButtonElement>(null);
  const pipesOpener = useRef<HTMLButtonElement>(null);
  const closedPipes = useRef(false);
  const closed = useRef(false);
  const closedForms = useRef(false);
  const addOpener = useRef<HTMLButtonElement>(null);
  // The group whose name is being typed: a new group's at once (the board).
  const [renaming, setRenaming] = useState<string | null>(null);
  useEffect(() => {
    setRenaming(null);
  }, [workspaceId]);
  const openEditor = (at: Page = 'layer', from: HTMLElement | null = null) => {
    setEditingForms(false);
    setEditingPipes(false);
    setAdding(false);
    setEditFromAdd(false);
    setEditPage(at);
    // Opened again while open, it opens anew on the page asked for.
    setEditTurn((n) => n + 1);
    editOpener.current = from;
    setEditing(true);
    onEdit?.();
  };
  const openAdd = () => {
    setEditing(false);
    setEditingForms(false);
    setEditingPipes(false);
    setEditFromAdd(false);
    setSaid('');
    setAdding(true);
    onEdit?.();
  };
  // Closing "Add a layer", or the editor it opened: the focus back on the plus once drawn.
  const closeAdd = () => {
    addClosed.current = true;
    setAdding(false);
    setEditing(false);
    setEditFromAdd(false);
    onAddClose?.();
  };
  useEffect(() => {
    if (!adding && !editing && addClosed.current) {
      addClosed.current = false;
      (addOpener.current?.isConnected ? addOpener.current : null)?.focus();
    }
  }, [adding, editing]);
  // The map toolbar's "Add a layer" opens it here; a press before this column was drawn (another
  // workspace's) opens nothing.
  const asked = useRef(addAsked);
  useEffect(() => {
    if (addAsked === asked.current) return;
    asked.current = addAsked;
    openAdd();
  }, [addAsked]);
  // Hiding the column closes "Add a layer", and the editor standing in its place.
  // The space they held goes back to the well's panel; the focus stays on "Show the layers"
  // (F-481-1-R1-03).
  useEffect(() => {
    if (open) return;
    if (adding || editFromAdd) onAddClose?.();
    setAdding(false);
    if (editFromAdd) setEditing(false);
    setEditFromAdd(false);
  }, [open]);
  const add = (key: LayerKey) => {
    const name = LAYER_NAMES[key];
    if (inColumn(column, key)) {
      onNotBuilt(`A second ${name} layer is not built yet.`);
      return;
    }
    onAddLayer?.(key);
    setSaid(`${name} added to your layers`);
  };
  // With the Wells already in the column, nothing is added and their filters stay as they are: a
  // second copy is F-497 (F-481-1-R1-05).
  const addAndFilter = () => {
    if (inColumn(column, 'wells')) {
      onNotBuilt(`A second ${LAYER_NAMES.wells} layer is not built yet.`);
      return;
    }
    onAddLayer?.('wells');
    setAdding(false);
    setEditFromAdd(true);
    setEditing(true);
  };
  // Back to the button that opened the editor; where its group has been folded since, to the
  // group's name (F-495-D1-04); where the column has been hidden, to the map's "Show the layers".
  const columnNow = useRef(column);
  columnNow.current = column;
  const backTo = (button: HTMLElement | null, key: LayerKey) => {
    const g = groupOf(columnNow.current, key);
    const target =
      (button?.isConnected ? button : null) ??
      (g ? document.querySelector<HTMLElement>(`.layers-column [data-name="${g.id}"]`) : null) ??
      document.querySelector<HTMLElement>('.show-layers');
    target?.focus();
  };
  // A layer removed takes its editor with it (F-496), the one "Add & filter" opened included: the
  // shared place is released, the focus staying where the removal put it, on the column's plus.
  // "Add a layer" open on its own stays open.
  const wellsIn = inColumn(column, 'wells');
  const formsIn = inColumn(column, 'forms');
  const pipesIn = inColumn(column, 'pipes');
  useEffect(() => {
    if (!wellsIn && editing) {
      setEditing(false);
      setEditFromAdd(false);
      onAddClose?.();
    }
  }, [wellsIn]);
  useEffect(() => {
    if (!formsIn && editingForms) {
      setEditingForms(false);
      onAddClose?.();
    }
  }, [formsIn]);
  useEffect(() => {
    if (!editing && closed.current) {
      closed.current = false;
      // To the tree's button that opened it, while it is still drawn; otherwise More for Wells.
      const from = editOpener.current?.isConnected ? editOpener.current : opener.current;
      editOpener.current = null;
      backTo(from, 'wells');
    }
  }, [editing]);
  useEffect(() => {
    if (!editingForms && closedForms.current) {
      closedForms.current = false;
      backTo(formsOpener.current, 'forms');
    }
  }, [editingForms]);
  useEffect(() => {
    if (!pipesIn && editingPipes) {
      setEditingPipes(false);
      onAddClose?.();
    }
  }, [pipesIn]);
  // Closed, the focus goes to More for Pipelines alone: the shared place is given back without
  // asking the panel it returns to for the focus (F-515-2-D1-02).
  useEffect(() => {
    if (!editingPipes && closedPipes.current) {
      closedPipes.current = false;
      backTo(pipesOpener.current, 'pipes');
    }
  }, [editingPipes]);

  return (
    <>
      {open && (
        <aside className="layers-column on-glass" aria-label="Layers">
          <div className="column-head">
            <h2>Layers</h2>
            <PopMenu
              id="column-add-menu"
              label="Add a layer or a group"
              title="Add a layer or a group"
              className="ib column-add"
              opener={addOpener}
              items={() => [
                {
                  name: 'Add a layer',
                  keepFocus: true,
                  act: openAdd,
                },
                {
                  name: 'Add a group',
                  keepFocus: true,
                  act: () => {
                    const id = nextGroupId(column);
                    onColumn(addGroup(column, id));
                    setRenaming(id);
                  },
                },
              ]}
              button={
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  aria-hidden="true"
                  focusable="false"
                >
                  <circle cx="8" cy="8" r="6" />
                  <path d="M8 5v6M5 8h6" />
                </svg>
              }
            />
          </div>
          <div className="column-body">
            {column.length === 0 && (
              <p className="column-empty quiet">
                No layers yet. Add one, or a group, with the plus above.
              </p>
            )}
            <SelectionContext.Provider value={selection}>
              <ColumnTree
                column={column}
                onColumn={onColumn}
                renaming={renaming}
                onRenaming={setRenaming}
                onRemove={onRemove}
                onNotBuilt={onNotBuilt}
                rows={{
                  wells: (
                    <>
                      <WellsRow
                        state={state}
                        on={on}
                        inHiddenGroup={hiddenByGroup(column, 'wells')}
                        opener={opener}
                        onToggle={onToggle}
                        onEdit={() => {
                          openEditor();
                        }}
                        onViewData={() => {
                          onViewData?.(opener.current);
                        }}
                        onNotBuilt={onNotBuilt}
                        unfolded={wellsUnfolded}
                        onFold={() => {
                          setWellsUnfolded((u) => !u);
                        }}
                        foldButton={foldButton}
                      />
                      {wellsUnfolded && (
                        <PartsTree
                          display={display}
                          onDisplay={onDisplay}
                          wells={counted.phase === 'ready' ? counted.wells : null}
                          open={partsOpen}
                          onFold={(part) => {
                            setPartsOpen((was) => {
                              const next = new Set(was);
                              if (!next.delete(part)) next.add(part);
                              return next;
                            });
                          }}
                        />
                      )}
                      {wellsUnfolded && (
                        <FilterTree
                          state={state}
                          filters={filters}
                          limit={limit}
                          today={today ?? albertaToday()}
                          layerOperators={layerOperators}
                          open={unfolded}
                          onFold={(kind) => {
                            setUnfolded((was) => {
                              const next = new Set(was);
                              if (!next.delete(kind)) next.add(kind);
                              return next;
                            });
                          }}
                          onFilters={onFilters}
                          onEdit={(at: EditAt, from) => {
                            openEditor(at, from);
                          }}
                          onSaid={say}
                          foldButton={foldButton}
                        />
                      )}
                    </>
                  ),
                  forms: (
                    <FormationsRow
                      layer={formations}
                      opener={formsOpener}
                      onEdit={() => {
                        setEditing(false);
                        setAdding(false);
                        setEditFromAdd(false);
                        setEditingPipes(false);
                        setEditingForms(true);
                        onEdit?.();
                      }}
                      onNotBuilt={onNotBuilt}
                    />
                  ),
                  sales: <LandSalesRow layer={landSales} onNotBuilt={onNotBuilt} />,
                  pipes: (
                    <PipelinesRow
                      layer={pipelines}
                      opener={pipesOpener}
                      onEdit={() => {
                        setEditing(false);
                        setAdding(false);
                        setEditFromAdd(false);
                        setEditingForms(false);
                        setPipesTurn((n) => n + 1);
                        setEditingPipes(true);
                        onEdit?.();
                      }}
                      onNotBuilt={onNotBuilt}
                    />
                  ),
                }}
              />
            </SelectionContext.Provider>
            <p className="visually-hidden" aria-live="polite">
              {treeSaid}
            </p>
          </div>
          <div className="column-foot">
            <button
              type="button"
              className="ib side-toggle hide-layers"
              aria-label="Hide the layers"
              title="Hide the layers"
              aria-expanded="true"
              onClick={onHide}
            >
              <SidebarIcon />
            </button>
          </div>
        </aside>
      )}
      {editingForms && (
        <EditFormations
          layer={formations}
          attached={open}
          onClose={() => {
            closedForms.current = true;
            setEditingForms(false);
            onEditClose?.();
          }}
        />
      )}
      {editingPipes && (
        <EditPipelines
          key={pipesTurn}
          layer={pipelines}
          attached={open}
          onClose={() => {
            closedPipes.current = true;
            setEditingPipes(false);
            onAddClose?.();
          }}
        />
      )}
      {adding && open && (
        <AddLayerPanel
          over={workspaceName}
          onCount={(key) => (inColumn(column, key) ? 1 : 0)}
          onAdd={add}
          onAddFilter={{ wells: addAndFilter }}
          onClose={closeAdd}
          said={said}
        />
      )}
      {editing && (
        <EditLayer
          key={editFromAdd ? 'from-add' : `from-row-${String(editTurn)}`}
          startPage={editFromAdd ? 'add' : editPage}
          attached={editFromAdd || open}
          onBack={
            editFromAdd
              ? () => {
                  setEditing(false);
                  setEditFromAdd(false);
                  setSaid('');
                  setAdding(true);
                }
              : undefined
          }
          state={state}
          madeUp={madeUp}
          filters={filters}
          limit={limit}
          today={today}
          onFilters={onFilters}
          layerOperators={layerOperators}
          display={display}
          onDisplay={onDisplay}
          onClose={() => {
            if (editFromAdd) {
              closeAdd();
              return;
            }
            closed.current = true;
            setEditing(false);
            onEditClose?.();
          }}
        />
      )}
    </>
  );
}

/**
 * The map's bottom left corner (F-491): the legend's button, and, while the layers column is
 * hidden, the button that shows it again; the legend opens as a glass panel at the map's top left,
 * closed at the start (the owner, 2026-12-07). Escape in the legend closes it, the focus back on
 * its button.
 */
export function MapLegend({
  legendOpen,
  onLegend,
  columnOpen,
  onShowColumn,
  state,
  madeUp,
  oilMonth,
  filters,
  limit = null,
  today,
  onRetry,
  pipelines,
  landSales,
  formations,
  display,
  onHiddenSymbols,
  legs,
  zoom = null,
  backdrop = 'light',
}: {
  legendOpen: boolean;
  onLegend: (open: boolean) => void;
  columnOpen: boolean;
  onShowColumn: () => void;
  display: WellsDisplay;
  /** A symbol's switch in the legend, or Toggle all (F-510-3b): the symbols now off. */
  onHiddenSymbols: (hidden: readonly WellSymbol[]) => void;
  /** What the legs came to when drawn (F-475-3), or null. */
  legs: LegsSummary | null;
  /** The map's zoom after its last move, or null (F-502-2b-R1-01). */
  zoom?: number | null;
  /** The base map under the wells (F-512-BOT-01). */
  backdrop?: Backdrop;
  state: WellsState;
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
  pipelines: PipelinesLayer;
  landSales: LandSalesLayer;
  formations: FormationsLayer;
  filters: readonly WellFilter[];
  limit?: LimitFilter | null;
  /** The workspace's date, the one the presets are resolved with (F-499-1-D1-01). */
  today?: string | undefined;
  onRetry: () => void;
}) {
  const { narrowed, legendState } = useShown(state, filters, limit, today);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    onLegend(false);
    button.current?.focus();
  };
  return (
    <>
      {legendOpen && (
        <section
          className="layers-legend glass"
          aria-labelledby="legend-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
            }
          }}
        >
          <div className="legend-head">
            <h2 id="legend-title">Legend</h2>
            <button
              type="button"
              className="ib"
              aria-label="Close the legend"
              title="Close the legend"
              onClick={close}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
                focusable="false"
              >
                <path d="m3 3 8 8M11 3l-8 8" />
              </svg>
            </button>
          </div>
          <div className="panel-body">
            <Legend
              state={legendState}
              madeUp={madeUp}
              received={state.phase === 'ready' && narrowed ? state.wells.length : null}
              limited={limit !== null}
              onRetry={onRetry}
              display={display}
              onHiddenSymbols={onHiddenSymbols}
              legs={legs}
              zoom={zoom}
              backdrop={backdrop}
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
                <p className="quiet">No layer is on. Show one in the layers column, or add one.</p>
              )}
          </div>
        </section>
      )}
      <div className="map-corner">
        {!columnOpen && (
          <span className="tip-box">
            <button
              type="button"
              className="corner-button glass show-layers"
              aria-label="Show the layers"
              aria-expanded="false"
              onClick={onShowColumn}
            >
              <SidebarIcon />
            </button>
            <span className="tip" aria-hidden="true">
              Show the layers
            </span>
          </span>
        )}
        <span className="tip-box legend-box">
          <button
            ref={button}
            type="button"
            className="corner-button glass legend-button"
            aria-label="Legend"
            aria-expanded={legendOpen}
            onClick={() => {
              onLegend(!legendOpen);
            }}
          >
            <LegendIcon />
          </button>
          <span className="tip" aria-hidden="true">
            {legendOpen ? 'Hide the legend' : 'Show the legend'}
          </span>
        </span>
      </div>
    </>
  );
}
