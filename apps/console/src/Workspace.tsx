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
import type { GridSource } from './grid/answer';
import { madeUpGridSource } from './grid/madeUp';
import { useGrid } from './grid/useGrid';
import type { LandSalesSource } from './landSales/answer';
import { madeUpLandSalesSource } from './landSales/madeUp';
import { usePickParcel } from './landSales/pick';
import { useLandSales } from './landSales/useLandSales';
import type { PipelinesSource } from './pipelines/answer';
import { madeUpPipelinesSource } from './pipelines/madeUp';
import { loadDate } from './pipelines/LayerParts';
import { usePickSegment } from './pipelines/pick';
import { usePipelines } from './pipelines/usePipelines';
import type { WellRow, WellsAnswer, WellsSource } from './wells/answer';
import { drawable } from './wells/counts';
import { setFilter, type WellFilter } from './wells/filters';
import { LayersPanel } from './wells/LayersPanel';
import { madeUpSource } from './wells/madeUp';
import { usePickOnMap } from './wells/pick';
import { madeUpProductionSource, type ProductionSource } from './wells/production';
import { useWells } from './wells/useWells';
import { WellPanel, type PickedWell } from './wells/WellPanel';
import { day, dayOf } from './wells/format';
import { WellsTable } from './wells/WellsTable';

const TOKEN = mapToken(import.meta.env.VITE_MAPBOX_TOKEN);
/** The wells read the made-up records until their switch to the route (the contract, section 1). */
const WELLS: WellsSource = madeUpSource();
/** The well's production, made up until its switch to the route, as the wells are. */
const PRODUCTION: ProductionSource = madeUpProductionSource();
/** The pipelines, made up until their switch to the route (F-456-10; section D first). */
const PIPELINES: PipelinesSource = madeUpPipelinesSource();
/** The land sales, made up until their switch to the route (F-456-11; section E first). */
const LAND_SALES: LandSalesSource = madeUpLandSalesSource();
/** The township grid, made up until its switch to the route (F-456-12; last of the layers). */
const GRID: GridSource = madeUpGridSource();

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
}: {
  me: Me;
  onSignOut: () => void;
  mapboxToken?: string | null;
  wellsSource?: WellsSource;
  productionSource?: ProductionSource;
  pipelinesSource?: PipelinesSource;
  landSalesSource?: LandSalesSource;
  gridSource?: GridSource;
}) {
  const [kind, setKind] = useState<BaseMapKind>('light');
  const [map, setMap] = useState<MapHandle | null>(null);
  // The map could not start (no token, or its first style refused): no view will ever come.
  const [mapFailed, setMapFailed] = useState(false);
  const onMapFailed = useCallback(() => {
    setMapFailed(true);
  }, []);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [wellsOn, setWellsOn] = useState(true);
  // The wells layer's filters (F-456-6): this page's memory only, never sent anywhere.
  const [filters, setFilters] = useState<WellFilter[]>([]);
  // The picked well (F-456-8): kept until the person closes its panel or picks another, whatever
  // the map's later answers (the lesson of F-458); this page's memory only.
  const [picked, setPicked] = useState<PickedWell | null>(null);
  const pickedUwi = picked?.row.uwi ?? null;
  // The Pipelines layer (F-456-10) and the Land sales layer (F-456-11): off at start (the owner,
  // 2026-12-05). A picked segment or parcel is held as the picked well is, until closed or
  // replaced; the well, the segment and the parcel share the panel's place, one at a time.
  const [pipesOn, setPipesOn] = useState(false);
  const [salesOn, setSalesOn] = useState(false);
  // The Township grid layer (F-456-12): on at start, as the board draws it.
  const [gridOn, setGridOn] = useState(true);
  const [other, setOther] = useState<PickedOther | null>(null);
  const detailOpen = picked !== null || other !== null;
  // Which of the well's panel and the layer's editor was opened last, kept apart from the width
  // (F-462-R2-01): true once the editor is opened with a well picked, until the editor closes or a
  // well is picked or closed. Where the two share one place (ONE_PANEL), the one opened last has
  // it, and the well's panel is set aside, its pick, mark and row kept (F-462).
  const [editorLast, setEditorLast] = useState(false);
  const narrow = useNarrow();
  const wellAside = editorLast && narrow;
  const pipelines = usePipelines(map?.layers ?? null, pipelinesSource, pipesOn);
  const landSales = useLandSales(map?.layers ?? null, landSalesSource, salesOn);
  const grid = useGrid(map?.layers ?? null, gridSource, gridOn, kind);
  const wells = useWells(map?.layers ?? null, wellsSource, wellsOn, filters, pickedUwi);
  // The whole layer, where the source holds it all (the made-up records), for the table's "All".
  const all = useMemo(() => wellsSource.allWells?.() ?? null, [wellsSource]);
  const layerOperators = useMemo(
    () => (all ? [...new Set(drawable(all.wells).map((w) => w.licensee))] : undefined),
    [all],
  );
  // The table (F-456-7): open as the board draws it; this page's memory only.
  const [tableOpen, setTableOpen] = useState(true);
  const tableButton = useRef<HTMLButtonElement>(null);
  const tableOpener = useRef<HTMLElement | null>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (tableOpen || !refocus.current) return;
    refocus.current = false;
    // Back to what opened the table, or to a control on show (F-456-7-D1-02): at phone width the
    // toolbar is hidden, so the panel's tab in force takes the focus; and where the layer's editor
    // has taken the panel's place, its heading (F-456-7-R1-01).
    // With a well open (F-456-8-R1-02), the first tab in force that is on show, the well's panel's
    // included, then the well's heading.
    const tabs = [
      ...document.querySelectorAll<HTMLElement>('.panel-tabs [role="tab"][aria-selected="true"]'),
    ];
    const editor = document.getElementById('edit-layer-title');
    const well = document.getElementById('well-panel-title');
    const seg = document.getElementById('other-panel-title');
    const target = [tableOpener.current, tableButton.current, ...tabs, editor, well, seg].find(
      isShown,
    );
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
    [wellsSource],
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
  usePickOnMap(map?.layers ?? null, pickOnMap);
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
        dates: [loadDate(held.load, pipelinesSource.madeUp)],
        note: null,
        madeUp: pipelinesSource.madeUp,
        closeLabel: 'Close the segment',
      });
      setFocusPanel((n) => n + 1);
    },
    [pipelines.state, pipelinesSource],
  );
  usePickSegment(map?.layers ?? null, pickSegment);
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
    [landSales.state, landSalesSource],
  );
  usePickParcel(map?.layers ?? null, pickParcel);
  // The map flies to the picked well (Zoom to well, and a well picked in the search), to the middle
  // of the part of the map the panel leaves free. Only the map moves: the base map then loads its
  // tiles as on any move (F-456-9-D1-01).
  const flyToPicked = useCallback(() => {
    const at = picked?.row.surface;
    const box = document.querySelector('.stage .map');
    const panel = document.querySelector('.stage .well-panel');
    if (map && at && box)
      map.zoomTo(
        at[0],
        at[1],
        freePadding(box.getBoundingClientRect(), panel?.getBoundingClientRect() ?? null),
      );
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
    // Back to what opened it if on show, else the map or the note in its place, else the Layers
    // panel's tab in force (F-456-8-D1-05).
    const target = [
      panelOpener.current,
      document.querySelector<HTMLElement>('.stage .map, .stage .map-missing'),
      ...document.querySelectorAll<HTMLElement>('.panel-tabs [role="tab"][aria-selected="true"]'),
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
  // Show where I am (F6; F-456-13): the map goes to the position, in the middle of the part every
  // open panel leaves free (F-456-13-D1-01); the position is used for this move only.
  const whereIAm = useCallback(
    (answer: WhereIAm) => {
      const box = document.querySelector('.stage .map');
      if (answer.kind === 'here') {
        if (!map || !box) return;
        const panels = [
          ...document.querySelectorAll<HTMLElement>(
            '.stage .layers-panel, .stage .edit-layer, .stage .well-panel',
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

  return (
    <div className={kind === 'satellite' ? 'app sat' : 'app'}>
      <SideMenu me={me} onSignOut={onSignOut} onNotBuilt={showNote} />
      <div className="column">
        <TopBar
          me={me}
          onSignOut={onSignOut}
          onNotBuilt={showNote}
          search={
            <Search
              layer={all}
              madeUp={wellsSource.madeUp}
              filters={filters}
              on={wellsOn}
              mapMissing={!mapboxToken || mapFailed}
              onPickWell={pickFromSearch}
              onPickOperator={(name) => {
                // The Wells layer shows that operator's wells only (F-456-6's operator filter), its
                // other filters kept; switched on if it was off, since the person asked to see them.
                setFilters((f) => setFilter(f, { kind: 'operator', values: [name] }));
                setWellsOn(true);
                showNote(`Wells filtered to the operator ${name}`);
              }}
            />
          }
        />
        <main className={detailOpen && !wellAside ? 'stage has-well' : 'stage'}>
          <BaseMap token={mapboxToken} kind={kind} onReady={setMap} onFailed={onMapFailed} />
          <LayersPanel
            state={wells.state}
            madeUp={wellsSource.madeUp}
            oilMonth={wellsSource.oilMonth}
            on={wellsOn}
            pipelines={{
              state: pipelines.state,
              madeUp: pipelinesSource.madeUp,
              on: pipesOn,
              onToggle: () => {
                setPipesOn((v) => !v);
              },
              onRetry: pipelines.retry,
            }}
            landSales={{
              state: landSales.state,
              madeUp: landSalesSource.madeUp,
              on: salesOn,
              onToggle: () => {
                setSalesOn((v) => !v);
              },
              onRetry: landSales.retry,
            }}
            grid={{
              state: grid.state,
              madeUp: gridSource.madeUp,
              on: gridOn,
              onToggle: () => {
                setGridOn((v) => !v);
              },
              onRetry: grid.retry,
            }}
            filters={filters}
            onFilters={setFilters}
            onToggle={() => {
              setWellsOn((v) => !v);
            }}
            onRetry={wells.retry}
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
          />
          {picked && (
            <WellPanel
              key={picked.row.uwi}
              picked={picked}
              production={productionSource}
              canZoom={!!map && picked.row.surface !== null}
              zoomReason={!map ? 'The map cannot be shown' : 'This well has no location on the map'}
              headingRef={panelHeading}
              onZoom={flyToPicked}
              onNotBuilt={showNote}
              onClose={closePanel}
              hidden={wellAside}
            />
          )}
          {other && (
            <ComingSoonPanel
              key={other.key}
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
            kind={kind}
            onKind={setKind}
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
            on={wellsOn}
            madeUp={wellsSource.madeUp}
            oilMonth={wellsSource.oilMonth}
            all={all}
            mapMissing={!mapboxToken || mapFailed}
            filters={filters}
            onRetry={wells.retry}
            onClose={closeTable}
            picked={pickedUwi}
            onPick={pick}
          />
        )}
      </div>
    </div>
  );
}
