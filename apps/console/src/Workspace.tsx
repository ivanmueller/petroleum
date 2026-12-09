import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Me } from './api/me';
import { SideMenu } from './frame/SideMenu';
import { Search } from './frame/Search';
import { TopBar } from './frame/TopBar';
import { BaseMap, type MapHandle } from './map/BaseMap';
import { mapToken, type BaseMapKind } from './map/baseMap';
import { ComingSoonPanel, type PickedOther } from './map/ComingSoonPanel';
import { clearOfPanels, freePadding } from './map/padding';
import { WHERE_I_AM_NOTES, WHERE_I_AM_ZOOM, type WhereIAm } from './map/whereIAm';
import { MapToolbar, ZoomControls } from './map/MapControls';
import type { FormationsSource } from './formations/answer';
import { fileFormationsSource } from './formations/files';
import { useFormations } from './formations/useFormations';
import type { GridSource } from './grid/answer';
import { madeUpGridSource } from './grid/madeUp';
import { useGrid } from './grid/useGrid';
import type { LandSalesSource } from './landSales/answer';
import { madeUpLandSalesSource } from './landSales/madeUp';
import { usePickParcel } from './landSales/pick';
import { useLandSales } from './landSales/useLandSales';
import type { PipelinesSource } from './pipelines/answer';
import { madeUpPipelinesSource } from './pipelines/madeUp';
import { loadDate, segmentRows } from './pipelines/LayerParts';
import { usePickSegment } from './pipelines/pick';
import { usePipelines } from './pipelines/usePipelines';
import type { WellRow, WellsAnswer, WellsSource } from './wells/answer';
import { drawable } from './wells/counts';
import { buildLimit } from './formations/limit';
import {
  addToColumn,
  groupOf,
  hiddenByGroup,
  inColumn,
  layerOrder,
  NEW_COLUMN,
  type Column,
  type LayerKey,
} from './layers/column';
import { coveredAbove } from './layers/pick';
import type { LayerEvent, LayerHost } from './wells/mapLayer';
import { useLayerOrder } from './layers/stack';
import { resolveFilters, setFilter, setFilterOff, type AppliedFilter } from './wells/filters';
import { useToday } from './wells/useToday';
import { LayersColumn, MapLegend } from './wells/LayersPanel';
import { madeUpSource } from './wells/madeUp';
import { usePickOnMap } from './wells/pick';
import { madeUpProductionSource, type ProductionSource } from './wells/production';
import { useWells } from './wells/useWells';
import {
  activeOf,
  addLayer,
  removeLayers,
  addWorkspace,
  closeWorkspace,
  editLayers,
  initialWorkspaces,
  saveWorkspace,
  SAVED_IN_PAGE_NOTE,
  selectWorkspace,
  setPick,
  type WorkspaceLayers,
  type Workspaces,
} from './workspaces/workspaces';
import { WellPanel, type PickedWell } from './wells/WellPanel';
import { day, dayOf } from './wells/format';
import { WellsTable } from './wells/WellsTable';
import { bottomsLookOf } from './wells/look';
import { orderedSymbols } from './wells/symbol';

const TOKEN = mapToken(import.meta.env.VITE_MAPBOX_TOKEN);
/** The wells read the made-up records until their switch to the route (the contract, section 1). */
const WELLS: WellsSource = madeUpSource();
/** The well's production, made up until its switch to the route, as the wells are. */
const PRODUCTION: ProductionSource = madeUpProductionSource();
/** The pipelines, made up until their switch to the route (F-456-10; section D first). */
const PIPELINES: PipelinesSource = madeUpPipelinesSource();
/** The land sales, made up until their switch to the route (F-456-11; section E first). */
const LAND_SALES: LandSalesSource = madeUpLandSalesSource();
/** The formations' outlines: the files kept with the app (F-475-5c, G7); zones wait for the wells route. */
const FORMATIONS: FormationsSource = fileFormationsSource();
/** The township grid, made up until its switch to the route (F-456-12; last of the layers). */
const GRID: GridSource = madeUpGridSource();

/** Where the focus falls back to on the layers' side (F-491): the column's plus, else the map's
 * "Show the layers". */
const LAYERS_FALLBACK = '.layers-column .column-add, .show-layers';

/** The widths at which the layer's editor and the well's panel share one place (app.css). */
export const ONE_PANEL = '(max-width: 1000px)';

/** Whether the window is at a width where the editor and the well's panel share one place. */
export function useNarrow(): boolean {
  const query = useMemo(
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(ONE_PANEL) : null),
    [],
  );
  const [narrow, setNarrow] = useState(() => query?.matches ?? false);
  useEffect(() => {
    if (!query) return;
    const follow = () => {
      setNarrow(query.matches);
    };
    follow();
    query.addEventListener('change', follow);
    return () => {
      query.removeEventListener('change', follow);
    };
  }, [query]);
  return narrow;
}

/** The widths at which the layers column starts hidden and opens over the map (app.css). */
export const PHONE = '(max-width: 760px)';

/** Is the element on show, so that focus can go to it (a control hidden at phone width is not)? */
export function isShown(el: HTMLElement | null | undefined): el is HTMLElement {
  return !!el && el.isConnected && el.getClientRects().length > 0;
}

/**
 * The map workspace (F-456; the frozen board). Drawn only for a person the account check let in
 * (App.tsx), and mounted afresh for each person, so nothing of one person's workspace is ever shown
 * to another. Everything here lives in this page's memory only and goes with it.
 */
export function Workspace({
  me,
  onSignOut,
  mapboxToken = TOKEN,
  wellsSource = WELLS,
  productionSource = PRODUCTION,
  pipelinesSource = PIPELINES,
  landSalesSource = LAND_SALES,
  gridSource = GRID,
  formationsSource = FORMATIONS,
  startColumn = NEW_COLUMN,
}: {
  /**
   * The column a new workspace starts with: empty (F-481-1). Tests give it rows, each layer off, to
   * try a layer's row without adding it first.
   */
  startColumn?: Column;
  me: Me;
  onSignOut: () => void;
  mapboxToken?: string | null;
  wellsSource?: WellsSource;
  productionSource?: ProductionSource;
  pipelinesSource?: PipelinesSource;
  landSalesSource?: LandSalesSource;
  gridSource?: GridSource;
  formationsSource?: FormationsSource;
}) {
  const [kind, setKind] = useState<BaseMapKind>('light');
  // The Township grid (F-468): a setting of the map, beside its kind, on at start; shared by every
  // workspace, never saved with one, its change never a change to save. This page's memory only.
  const [gridOn, setGridOn] = useState(true);
  const [map, setMap] = useState<MapHandle | null>(null);
  // The map could not start (no token, or its first style refused): no view will ever come.
  const [mapFailed, setMapFailed] = useState(false);
  const onMapFailed = useCallback(() => {
    setMapFailed(true);
  }, []);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The side menu behind the top bar's menu button (F-490); closed, the focus goes back to it.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const refocusMenuButton = useRef(false);
  const closeMenu = useCallback(() => {
    refocusMenuButton.current = true;
    setMenuOpen(false);
  }, []);
  useEffect(() => {
    // After the page behind is no longer inert, so the button can take the focus.
    if (menuOpen || !refocusMenuButton.current) return;
    refocusMenuButton.current = false;
    menuButton.current?.focus();
  }, [menuOpen]);
  // The open workspaces and their tabs (F3; F-456-14): this page's memory only, never stored or
  // sent. Each holds its own layers and filters and its own pick; only the one in force reaches the
  // layers below, so a workspace not in force asks for nothing and holds no answer.
  const [spaces, setSpaces] = useState<Workspaces>(() => initialWorkspaces(startColumn));
  const ws = activeOf(spaces);
  const layer =
    <K extends keyof WorkspaceLayers>(key: K) =>
    (next: WorkspaceLayers[K] | ((was: WorkspaceLayers[K]) => WorkspaceLayers[K])) => {
      setSpaces((s) =>
        editLayers(s, (w) => ({
          [key]: typeof next === 'function' ? next(w[key]) : next,
        })),
      );
    };
  // The Wells layer and its filters (F-456-6), the Pipelines layer (F-456-10) and the Land sales
  // layer (F-456-11): every one off in a new workspace, the page's first included (F-468; the
  // owner, 2026-12-05), so none asks for anything until the person switches it on.
  const {
    wellsOn,
    filters,
    pipesOn,
    pipesHiddenKinds,
    pipesFilters,
    pipesColourBy,
    salesOn,
    wellsHoles,
    wellsLaterals,
    wellsPlanned,
    wellsShade,
    wellsHolesLook,
    wellsLateralsLook,
    wellsHiddenSymbols,
    wellsBottoms,
    wellsBottomsLook,
  } = ws;
  const { formsOn, formsShown, formsZones, formsLimit, column } = ws;
  const setColumn = layer('column');
  // What the map draws: each layer by its own eye, and by its group's (F-495). The rows keep showing
  // each layer's own eye; a layer its group hides says so.
  // A layer not in the column is never drawn and asks for nothing (F-481-1), whatever its eye.
  const drawn = (own: boolean, key: LayerKey) =>
    own && inColumn(column, key) && !hiddenByGroup(column, key);
  const order = useMemo(() => layerOrder(column), [column]);
  // A click picks the topmost in the column of the layers drawn at its point (F-495-D1-01).
  const covered = useMemo(
    () => ({
      wells: (h: LayerHost, e: LayerEvent) => coveredAbove(h, e, order, 'wells'),
      pipes: (h: LayerHost, e: LayerEvent) => coveredAbove(h, e, order, 'pipes'),
      sales: (h: LayerHost, e: LayerEvent) => coveredAbove(h, e, order, 'sales'),
    }),
    [order],
  );
  useLayerOrder(map?.layers ?? null, order);
  const wellsDrawn = drawn(wellsOn, 'wells');
  // The group hiding the Wells while their own eye is on, named where they are said to be hidden.
  const wellsHiddenBy = wellsOn && !wellsDrawn ? (groupOf(column, 'wells')?.name ?? null) : null;
  const formsDrawn = drawn(formsOn, 'forms');
  const display = useMemo(
    () => ({
      holes: wellsHoles,
      laterals: wellsLaterals,
      planned: wellsPlanned,
      shade: wellsShade,
      holesLook: wellsHolesLook,
      lateralsLook: wellsLateralsLook,
      hiddenSymbols: wellsHiddenSymbols,
      bottoms: wellsBottoms,
      bottomsLook: wellsBottomsLook,
    }),
    [
      wellsHoles,
      wellsLaterals,
      wellsPlanned,
      wellsShade,
      wellsHolesLook,
      wellsLateralsLook,
      wellsHiddenSymbols,
      wellsBottoms,
      wellsBottomsLook,
    ],
  );
  const setWellsOn = layer('wellsOn');
  const setFilters = layer('filters');
  const setHoles = layer('wellsHoles');
  const setLaterals = layer('wellsLaterals');
  const setPlanned = layer('wellsPlanned');
  const setShade = layer('wellsShade');
  const setHolesLook = layer('wellsHolesLook');
  const setHiddenSymbols = layer('wellsHiddenSymbols');
  const setLateralsLook = layer('wellsLateralsLook');
  const setBottoms = layer('wellsBottoms');
  const setBottomsLook = layer('wellsBottomsLook');
  const setPipesOn = layer('pipesOn');
  const setPipesHiddenKinds = layer('pipesHiddenKinds');
  const setPipesFilters = layer('pipesFilters');
  const setPipesColourBy = layer('pipesColourBy');
  const setSalesOn = layer('salesOn');
  const setFormsOn = layer('formsOn');
  const setFormsShown = layer('formsShown');
  const setFormsZones = layer('formsZones');
  const setFormsLimit = layer('formsLimit');
  // The picked well (F-456-8): kept until the person closes its panel or picks another, whatever
  // the map's later answers (the lesson of F-458). A picked segment or parcel is held as the picked
  // well is; the well, the segment and the parcel share the panel's place, one at a time. Each
  // workspace keeps its own (the board's `sel`); a pick is never a change to save.
  const { picked, other } = ws;
  // The legend behind its button, closed at the start (F-491; the owner, 2026-12-07), and the
  // layers column, on show at the start but on a phone, where it would cover the map: shared by the
  // workspaces, as the panel's tab was (F-456-14-R1-03); this page's memory only.
  const [legendOpen, setLegendOpen] = useState(false);
  // Each press of the map toolbar's "Add a layer" (F-481-1): the column opens it.
  const [addAsked, setAddAsked] = useState(0);
  const [columnOpen, setColumnOpen] = useState(
    () => !(typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches),
  );
  // Hidden or shown, the focus goes to the button that does the other, once it is drawn.
  const [focusSide, setFocusSide] = useState<'show' | 'hide' | null>(null);
  useEffect(() => {
    if (focusSide === null) return;
    setFocusSide(null);
    document
      .querySelector<HTMLElement>(focusSide === 'show' ? '.show-layers' : '.hide-layers')
      ?.focus();
  }, [focusSide]);
  const pickedUwi = picked?.row.uwi ?? null;
  const setPicked = useCallback((next: PickedWell | null) => {
    setSpaces((s) => setPick(s, { picked: next }));
  }, []);
  const setOther = useCallback((next: PickedOther | null) => {
    setSpaces((s) => setPick(s, { other: next }));
  }, []);
  const detailOpen = picked !== null || other !== null;
  // Which of the well's panel and the layer's editor was opened last, kept apart from the width
  // (F-462-R2-01): true once the editor is opened with a well picked, until the editor closes or a
  // well is picked or closed. Where the two share one place (ONE_PANEL), the one opened last has
  // it, and the well's panel is set aside, its pick, mark and row kept (F-462).
  const [editorLast, setEditorLast] = useState(false);
  const narrow = useNarrow();
  const wellAside = editorLast && narrow;
  // The picked segment's id, drawn bolder (F-515).
  const pickedSegment = other?.key.startsWith('segment:') ? Number(other.key.slice(8)) : null;
  const pipelines = usePipelines(
    map?.layers ?? null,
    pipelinesSource,
    drawn(pipesOn, 'pipes'),
    pipesHiddenKinds,
    pickedSegment !== null && Number.isSafeInteger(pickedSegment) ? pickedSegment : null,
    pipesFilters,
    pipesColourBy,
  );
  const landSales = useLandSales(map?.layers ?? null, landSalesSource, drawn(salesOn, 'sales'));
  const grid = useGrid(map?.layers ?? null, gridSource, gridOn, kind);
  const formations = useFormations(
    map?.layers ?? null,
    formationsSource,
    formsDrawn,
    formsShown,
    formsZones,
    kind,
    ws.id,
  );
  // The pools and zones ticked under the formations that are on limit the wells (F-475-5b): one
  // more filter after the person's own, applied by the one function the map, the legend, the table
  // and the search all use. It is built from what the formations hold now, so a zone not held limits
  // to no well, never to more.
  const limit = useMemo(
    () =>
      buildLimit(
        formsDrawn,
        formsShown,
        formsLimit,
        formations.state.phase === 'on' ? formations.state.items : null,
      ),
    [formsDrawn, formsShown, formsLimit, formations.state],
  );
  // One date for every reader of the filters, a preset turned into its dates with it (F-499-1-D1-01).
  const today = useToday();
  const resolved = useMemo(() => resolveFilters(filters, today), [filters, today]);
  const applied = useMemo<readonly AppliedFilter[]>(
    () => (limit ? [...resolved, limit] : resolved),
    [resolved, limit],
  );
  const wells = useWells(
    map?.layers ?? null,
    wellsSource,
    wellsDrawn,
    applied,
    pickedUwi,
    display,
    kind,
  );
  // The whole layer, where the source holds it all (the made-up records), for the table's "All".
  const all = useMemo(() => wellsSource.allWells?.() ?? null, [wellsSource]);
  const layerOperators = useMemo(
    () => (all ? [...new Set(drawable(all.wells).map((w) => w.licensee))] : undefined),
    [all],
  );
  // The table (F-456-7): closed at start (F-468; the owner, 2026-12-05); this page's memory only.
  const [tableOpen, setTableOpen] = useState(false);
  const tableButton = useRef<HTMLButtonElement>(null);
  const tableOpener = useRef<HTMLElement | null>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (tableOpen || !refocus.current) return;
    refocus.current = false;
    // Back to what opened the table, or to a control on show (F-456-7-D1-02): at phone width the
    // toolbar is hidden, so the layer's editor's heading where it is open (F-456-7-R1-01), else the
    // well's tab in force, then its heading (F-456-8-R1-02), else the segment's or the parcel's
    // heading, else the layers column's plus or the map's "Show the layers" (F-491).
    const editor = document.getElementById('edit-layer-title');
    const wellTab = document.querySelector<HTMLElement>(
      '.well-panel .panel-tabs [role="tab"][aria-selected="true"]',
    );
    const well = document.getElementById('well-panel-title');
    const seg = document.getElementById('other-panel-title');
    const layers = [...document.querySelectorAll<HTMLElement>(LAYERS_FALLBACK)];
    const target = [
      tableOpener.current,
      tableButton.current,
      editor,
      wellTab,
      well,
      seg,
      ...layers,
    ].find(isShown);
    target?.focus();
  }, [tableOpen]);
  const openTable = (opener: HTMLElement | null) => {
    tableOpener.current = opener;
    setTableOpen(true);
  };
  const closeTable = () => {
    refocus.current = true;
    setTableOpen(false);
  };

  // Where the panel was opened from, and whether its heading takes the focus once drawn.
  const panelOpener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement | null>(null);
  const [focusPanel, setFocusPanel] = useState(0);
  useEffect(() => {
    if (focusPanel > 0) panelHeading.current?.focus();
  }, [focusPanel]);
  const pick = useCallback(
    (row: WellRow, from: Pick<WellsAnswer, 'source'>, opener: HTMLElement | null) => {
      panelOpener.current = opener;
      setEditorLast(false);
      setOther(null);
      setPicked({
        row,
        source: from.source,
        madeUp: wellsSource.madeUp,
        oilMonth: wellsSource.oilMonth,
      });
      setFocusPanel((n) => n + 1);
    },
    [wellsSource, setPicked, setOther],
  );
  // A click on a mark opens only a well among the rows held: the view's answer, then the whole
  // layer where the source holds it. A mark of a well held nowhere does nothing.
  const pickOnMap = useCallback(
    (uwi: string) => {
      for (const answer of [wells.state.phase === 'ready' ? wells.state : null, all]) {
        const row = answer?.wells.find((w) => w.uwi === uwi);
        if (answer && row) {
          pick(row, answer, null);
          return;
        }
      }
    },
    [wells.state, all, pick],
  );
  usePickOnMap(map?.layers ?? null, pickOnMap, covered.wells);
  // A click on a line opens only a segment among the lines held for the view (F-456-10).
  const pickSegment = useCallback(
    (id: number) => {
      const held = pipelines.state.phase === 'ready' ? pipelines.state : null;
      const line = held?.lines.find((l) => l.id === id);
      if (!held?.load || !line) return;
      panelOpener.current = null;
      setEditorLast(false);
      setPicked(null);
      setOther({
        key: `segment:${String(line.id)}`,
        kind: 'Pipeline segment',
        title: line.line,
        rows: segmentRows(line),
        dates: [loadDate(held.load, pipelinesSource.madeUp)],
        note: null,
        madeUp: pipelinesSource.madeUp,
        closeLabel: 'Close the segment',
      });
      setFocusPanel((n) => n + 1);
    },
    [pipelines.state, pipelinesSource, setPicked, setOther],
  );
  usePickSegment(map?.layers ?? null, pickSegment, covered.pipes);
  // A click on a parcel opens only a parcel among those held (F-456-11), with its sale's date, its
  // load's date and, for a parcel placed by its land, the warning that says so.
  const pickParcel = useCallback(
    (id: string) => {
      const held = landSales.state.phase === 'ready' ? landSales.state : null;
      const parcel = held?.parcels.find((p) => p.id === id);
      const loadedAt = held?.source.loadedAt;
      if (!parcel || !loadedAt) return;
      // Its own sale's date, then its load's (the newest sale of the load is the layer's, not its).
      const loaded = `Loaded ${dayOf(loadedAt)}${landSalesSource.madeUp ? ' (made up)' : ''}`;
      panelOpener.current = null;
      setEditorLast(false);
      setPicked(null);
      setOther({
        key: `parcel:${parcel.id}`,
        kind: 'Land sale parcel',
        title: parcel.contractNo,
        dates: [`Sale of ${day(parcel.saleDate)}`, loaded],
        note: parcel.inexact ? 'Placed on the grid by its land, not drawn by the publisher.' : null,
        madeUp: landSalesSource.madeUp,
        closeLabel: 'Close the parcel',
      });
      setFocusPanel((n) => n + 1);
    },
    [landSales.state, landSalesSource, setPicked, setOther],
  );
  usePickParcel(map?.layers ?? null, pickParcel, covered.sales);
  // The map flies to the picked well (Zoom to well, and a well picked in the search), to the middle
  // of the part of the map the panel leaves free. Only the map moves: the base map then loads its
  // tiles as on any move (F-456-9-D1-01).
  const flyToPicked = useCallback(() => {
    const at = picked?.row.surface;
    const box = document.querySelector('.stage .map');
    const panel = document.querySelector('.stage .well-panel');
    // The layers column lies over the map's left (F-491), and "Add a layer" or the editor it opened
    // beside it (F-481-1-R1-04): the free part starts after the furthest of them.
    const over = [
      ...document.querySelectorAll<HTMLElement>(
        '.work .layers-column, .work .add-layer, .work .edit-layer.attached',
      ),
    ].filter(isShown);
    if (map && at && box) {
      const rect = box.getBoundingClientRect();
      const padding = freePadding(rect, panel?.getBoundingClientRect() ?? null);
      const right = Math.max(0, ...over.map((el) => el.getBoundingClientRect().right - rect.left));
      const left = Math.max(0, Math.min(right, rect.width - padding.right - 40));
      map.zoomTo(at[0], at[1], { ...padding, left });
    }
  }, [map, picked]);
  // A well picked in the search flies the map once its panel is drawn, so the panel's box is known
  // (F-456-9). The flight waits for the map while it loads, and is dropped when the well is closed
  // or another is picked (F-456-9-R1-01).
  const [flyFor, setFlyFor] = useState<string | null>(null);
  useEffect(() => {
    if (flyFor === null) return;
    if (pickedUwi !== flyFor) {
      setFlyFor(null);
      return;
    }
    if (!map) return;
    setFlyFor(null);
    flyToPicked();
  }, [flyFor, pickedUwi, map, flyToPicked]);
  const pickFromSearch = useCallback(
    (row: WellRow, from: Pick<WellsAnswer, 'source'>, opener: HTMLElement | null) => {
      pick(row, from, opener);
      setFlyFor(row.uwi);
    },
    [pick],
  );
  // Close: the focus moves once the panel has gone, when what it hid at phone width is back.
  const refocusPanel = useRef(false);
  useEffect(() => {
    if (picked || other || !refocusPanel.current) return;
    refocusPanel.current = false;
    // Back to what opened it if on show, else the map or the note in its place, else the layers
    // column's plus or the map's "Show the layers" (F-456-8-D1-05; F-491).
    const target = [
      panelOpener.current,
      document.querySelector<HTMLElement>('.stage .map, .stage .map-missing'),
      ...document.querySelectorAll<HTMLElement>(LAYERS_FALLBACK),
    ].find(isShown);
    panelOpener.current = null;
    target?.focus();
  }, [picked, other]);
  const closePanel = () => {
    refocusPanel.current = true;
    setEditorLast(false);
    setPicked(null);
    setOther(null);
  };

  const showNote = useCallback((text: string) => {
    setNote(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setNote(null);
    }, 4000);
  }, []);
  // A change of the workspace in force (F-456-14-D1-01, D1-03): the layer's editor closes, a
  // pending flight is dropped and what opened a panel is forgotten, so closing a panel brought back
  // by the switch falls back to the map; closing a workspace not in force changes none of these.
  const changeSpaces = (next: Workspaces) => {
    if (next.active !== spaces.active) {
      setEditorLast(false);
      setFlyFor(null);
      panelOpener.current = null;
    }
    setSpaces(next);
  };

  // Show where I am (F6; F-456-13): the map goes to the position, in the middle of the part every
  // open panel leaves free (F-456-13-D1-01); the position is used for this move only.
  const whereIAm = useCallback(
    (answer: WhereIAm) => {
      const box = document.querySelector('.stage .map');
      if (answer.kind === 'here') {
        if (!map || !box) return;
        const panels = [
          ...document.querySelectorAll<HTMLElement>(
            '.work .layers-column, .work .layers-legend, .work .edit-layer, .work .add-layer, .work .well-panel',
          ),
        ]
          .filter(isShown)
          .map((panel) => panel.getBoundingClientRect());
        map.zoomTo(
          answer.lon,
          answer.lat,
          clearOfPanels(box.getBoundingClientRect(), panels),
          WHERE_I_AM_ZOOM,
        );
      }
      showNote(WHERE_I_AM_NOTES[answer.kind]);
    },
    [map, showNote],
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // The three layers' parts, given to both the column and the legend (F-491).
  const layerParts = {
    pipelines: {
      state: pipelines.state,
      madeUp: pipelinesSource.madeUp,
      on: pipesOn,
      inHiddenGroup: hiddenByGroup(column, 'pipes'),
      onToggle: () => {
        setPipesOn((v) => !v);
      },
      onRetry: pipelines.retry,
      hiddenKinds: pipesHiddenKinds,
      onHiddenKinds: setPipesHiddenKinds,
      filters: pipesFilters,
      onFilters: setPipesFilters,
      colourBy: pipesColourBy,
      onColourBy: setPipesColourBy,
    },
    landSales: {
      state: landSales.state,
      madeUp: landSalesSource.madeUp,
      on: salesOn,
      inHiddenGroup: hiddenByGroup(column, 'sales'),
      onToggle: () => {
        setSalesOn((v) => !v);
      },
      onRetry: landSales.retry,
    },
    formations: {
      state: formations.state,
      madeUp: formationsSource.madeUp,
      on: formsOn,
      inHiddenGroup: hiddenByGroup(column, 'forms'),
      onToggle: () => {
        setFormsOn((v) => !v);
      },
      shown: formsShown,
      onShown: setFormsShown,
      zones: formsZones,
      onZones: setFormsZones,
      limit: formsLimit,
      onLimit: setFormsLimit,
      wells: wells.state.phase === 'ready' ? drawable(wells.state.wells) : null,
      // The pools are of the wells in view while the Wells layer is on; with it off, a source
      // that holds every well (the made-up records) lists those, so the pools show without
      // switching Wells on (F-488). The zone counts stay those of the wells in view.
      poolWells:
        wells.state.phase === 'ready'
          ? drawable(wells.state.wells)
          : !wellsDrawn && all
            ? drawable(all.wells)
            : null,
      onRetry: formations.retry,
      tone: kind,
    },
  };

  return (
    <div className={kind === 'satellite' ? 'app sat' : 'app'}>
      {menuOpen && <SideMenu onNotBuilt={showNote} onClose={closeMenu} />}
      <div className="column" inert={menuOpen}>
        <TopBar
          me={me}
          menuOpen={menuOpen}
          menuButton={menuButton}
          onOpenMenu={() => {
            setMenuOpen(true);
          }}
          onSignOut={onSignOut}
          onNotBuilt={showNote}
          tabs={spaces.list.map((w) => ({
            id: w.id,
            name: w.name,
            active: w.id === ws.id,
            saved: w.saved,
          }))}
          saved={ws.saved}
          onSelect={(id) => {
            changeSpaces(selectWorkspace(spaces, id));
          }}
          onAdd={() => {
            changeSpaces(addWorkspace(spaces, startColumn));
          }}
          onClose={(id) => {
            changeSpaces(closeWorkspace(spaces, id, startColumn));
          }}
          onSave={() => {
            // Saved in this page only, and the first Save says so (the owner, 2026-12-05).
            if (!spaces.savedOnce) showNote(SAVED_IN_PAGE_NOTE);
            setSpaces(saveWorkspace(spaces));
          }}
          search={
            <Search
              layer={all}
              madeUp={wellsSource.madeUp}
              filters={applied}
              on={wellsDrawn}
              hiddenBy={wellsHiddenBy}
              mapMissing={!mapboxToken || mapFailed}
              onPickWell={pickFromSearch}
              onPickOperator={(name) => {
                // The Wells layer shows that operator's wells only (F-456-6's operator filter), its
                // other filters kept; switched on if it was off, since the person asked to see them.
                // An Operator filter turned off by its eye is turned on with it, in the same change,
                // so what is said is what is drawn (F-502-1-D1-01; the owner, 2026-12-08).
                setFilters((f) =>
                  setFilterOff(
                    setFilter(f, { kind: 'operator', values: [name] }),
                    'operator',
                    false,
                  ),
                );
                // Not in the column, the Wells layer is added to it, at its top, so it has its row
                // and is drawn (F-481-1); its starting settings keep the filter just set.
                const added = !inColumn(column, 'wells');
                if (added) setColumn((c) => addToColumn(c, 'wells'));
                setWellsOn(true);
                // A group hiding the Wells is left as it is, and named, so the empty map is explained
                // (F-495-R1-03): showing it would show its other layers too.
                const hider = hiddenByGroup(column, 'wells') ? groupOf(column, 'wells') : null;
                showNote(
                  hider
                    ? `Wells filtered to the operator ${name}. They are hidden with the group ${hider.name}: show the group to see them.`
                    : added
                      ? `Wells added and filtered to the operator ${name}`
                      : `Wells filtered to the operator ${name}`,
                );
              }}
            />
          }
        />
        <div
          className={[
            'work',
            detailOpen && !wellAside ? 'has-well' : '',
            columnOpen ? 'has-column' : '',
            legendOpen ? 'has-legend' : '',
            tableOpen ? 'has-table' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <LayersColumn
            key={ws.id}
            open={columnOpen}
            onHide={() => {
              setColumnOpen(false);
              setFocusSide('show');
            }}
            state={wells.state}
            madeUp={wellsSource.madeUp}
            on={wellsOn}
            column={column}
            onColumn={setColumn}
            workspaceId={ws.id}
            pipelines={layerParts.pipelines}
            landSales={layerParts.landSales}
            formations={layerParts.formations}
            filters={filters}
            limit={limit}
            today={today}
            onFilters={setFilters}
            display={display}
            onDisplay={(next) => {
              setHoles(next.holes);
              setLaterals(next.laterals);
              setPlanned(next.planned);
              setShade(next.shade);
              // Each look is made by the editor's controls through clampLook (F-502-2b).
              if (next.holesLook) setHolesLook(next.holesLook);
              if (next.lateralsLook) setLateralsLook(next.lateralsLook);
              // Only the symbols' ids, in the legend's order (F-510-3b).
              if (next.hiddenSymbols) setHiddenSymbols(orderedSymbols(next.hiddenSymbols));
              // Only a value among the looks, else the default (F-512).
              if (next.bottoms !== undefined) setBottoms(next.bottoms);
              if (next.bottomsLook !== undefined) setBottomsLook(bottomsLookOf(next.bottomsLook));
            }}
            onToggle={() => {
              setWellsOn((v) => !v);
            }}
            layerOperators={layerOperators}
            onViewData={openTable}
            onEdit={() => {
              // The editor asked for last takes the shared place where there is one (F-456-8-R2-02,
              // F-462).
              if (detailOpen) setEditorLast(true);
            }}
            onEditClose={() => {
              // The well's panel comes back; where it was set aside, its heading takes the focus,
              // after the Layers panel has put it on More for Wells (F-462).
              if (wellAside) setFocusPanel((n) => n + 1);
              setEditorLast(false);
            }}
            onNotBuilt={showNote}
            workspaceName={ws.name}
            addAsked={addAsked}
            onAddLayer={(key) => {
              setSpaces((s) => addLayer(s, key));
            }}
            onAddClose={() => {
              // The well's panel comes back, the focus staying on the plus (F-481-1-D1-03).
              setEditorLast(false);
            }}
            onRemove={(removed) => {
              setSpaces((s) =>
                'group' in removed
                  ? removeLayers(s, [], removed.group)
                  : removeLayers(s, [removed.layer]),
              );
            }}
          />
          <main className={detailOpen && !wellAside ? 'stage has-well' : 'stage'}>
            <BaseMap token={mapboxToken} kind={kind} onReady={setMap} onFailed={onMapFailed} />
            <MapLegend
              legendOpen={legendOpen}
              onLegend={setLegendOpen}
              columnOpen={columnOpen}
              onShowColumn={() => {
                setColumnOpen(true);
                setFocusSide('hide');
              }}
              state={wells.state}
              madeUp={wellsSource.madeUp}
              oilMonth={wellsSource.oilMonth}
              filters={filters}
              limit={limit}
              today={today}
              onRetry={wells.retry}
              pipelines={layerParts.pipelines}
              landSales={layerParts.landSales}
              formations={layerParts.formations}
              display={display}
              onHiddenSymbols={(list) => {
                setHiddenSymbols(orderedSymbols(list));
              }}
              legs={wells.legs}
              zoom={wells.zoom}
              backdrop={kind}
            />
            {picked && (
              <WellPanel
                key={`${ws.id}:${picked.row.uwi}`}
                picked={picked}
                production={productionSource}
                canZoom={!!map && picked.row.surface !== null}
                zoomReason={
                  !map ? 'The map cannot be shown' : 'This well has no location on the map'
                }
                headingRef={panelHeading}
                onZoom={flyToPicked}
                onNotBuilt={showNote}
                onClose={closePanel}
                hidden={wellAside}
              />
            )}
            {other && (
              <ComingSoonPanel
                key={`${ws.id}:${other.key}`}
                picked={other}
                headingRef={panelHeading}
                onClose={closePanel}
                hidden={wellAside}
              />
            )}
            <p className="note glass" role="status" hidden={note === null}>
              {note}
            </p>
            <MapToolbar
              onAddLayer={() => {
                setColumnOpen(true);
                setAddAsked((n) => n + 1);
              }}
              kind={kind}
              onKind={setKind}
              grid={{
                state: grid.state,
                madeUp: gridSource.madeUp,
                on: gridOn,
                onToggle: () => {
                  setGridOn((v) => !v);
                },
                onRetry: grid.retry,
              }}
              tableOpen={tableOpen}
              tableButton={tableButton}
              onTable={() => {
                if (tableOpen) setTableOpen(false);
                else openTable(tableButton.current);
              }}
              onNotBuilt={showNote}
            />
            <ZoomControls map={map} onWhereIAm={whereIAm} />
          </main>
          {tableOpen && (
            <WellsTable
              state={wells.state}
              on={wellsDrawn}
              hiddenBy={wellsHiddenBy}
              madeUp={wellsSource.madeUp}
              oilMonth={wellsSource.oilMonth}
              all={all}
              mapMissing={!mapboxToken || mapFailed}
              filters={applied}
              onRetry={wells.retry}
              onClose={closeTable}
              picked={pickedUwi}
              onPick={pick}
            />
          )}
        </div>
      </div>
    </div>
  );
}
