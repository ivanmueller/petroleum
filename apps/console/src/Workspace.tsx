import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Me } from './api/me';
import { SideMenu } from './frame/SideMenu';
import { TopBar } from './frame/TopBar';
import { BaseMap, type MapHandle } from './map/BaseMap';
import { mapToken, type BaseMapKind } from './map/baseMap';
import { MapToolbar, ZoomControls } from './map/MapControls';
import type { WellsSource } from './wells/answer';
import { drawable } from './wells/counts';
import type { WellFilter } from './wells/filters';
import { LayersPanel } from './wells/LayersPanel';
import { madeUpSource } from './wells/madeUp';
import { useWells } from './wells/useWells';
import { WellsTable } from './wells/WellsTable';

const TOKEN = mapToken(import.meta.env.VITE_MAPBOX_TOKEN);
/** The wells read the made-up records until their switch to the route (the contract, section 1). */
const WELLS: WellsSource = madeUpSource();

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
}: {
  me: Me;
  onSignOut: () => void;
  mapboxToken?: string | null;
  wellsSource?: WellsSource;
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
  const wells = useWells(map?.layers ?? null, wellsSource, wellsOn, filters);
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
    const tab = document.querySelector<HTMLElement>(
      '.panel-tabs [role="tab"][aria-selected="true"]',
    );
    const editor = document.getElementById('edit-layer-title');
    const target = [tableOpener.current, tableButton.current, tab, editor].find(isShown);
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

  const showNote = useCallback((text: string) => {
    setNote(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setNote(null);
    }, 4000);
  }, []);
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
        <TopBar me={me} onSignOut={onSignOut} onNotBuilt={showNote} />
        <main className="stage">
          <BaseMap token={mapboxToken} kind={kind} onReady={setMap} onFailed={onMapFailed} />
          <LayersPanel
            state={wells.state}
            madeUp={wellsSource.madeUp}
            oilMonth={wellsSource.oilMonth}
            on={wellsOn}
            filters={filters}
            onFilters={setFilters}
            onToggle={() => {
              setWellsOn((v) => !v);
            }}
            onRetry={wells.retry}
            layerOperators={layerOperators}
            onViewData={openTable}
            onNotBuilt={showNote}
          />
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
          <ZoomControls map={map} onNotBuilt={showNote} />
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
          />
        )}
      </div>
    </div>
  );
}
