import { useCallback, useEffect, useRef, useState } from 'react';

import type { Me } from './api/me';
import { SideMenu } from './frame/SideMenu';
import { TopBar } from './frame/TopBar';
import { BaseMap, type MapHandle } from './map/BaseMap';
import { mapToken, type BaseMapKind } from './map/baseMap';
import { MapToolbar, ZoomControls } from './map/MapControls';
import type { WellsSource } from './wells/answer';
import type { WellFilter } from './wells/filters';
import { LayersPanel } from './wells/LayersPanel';
import { madeUpSource } from './wells/madeUp';
import { useWells } from './wells/useWells';

const TOKEN = mapToken(import.meta.env.VITE_MAPBOX_TOKEN);
/** The wells read the made-up records until their switch to the route (the contract, section 1). */
const WELLS: WellsSource = madeUpSource();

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
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [wellsOn, setWellsOn] = useState(true);
  // The wells layer's filters (F-456-6): this page's memory only, never sent anywhere.
  const [filters, setFilters] = useState<WellFilter[]>([]);
  const wells = useWells(map?.layers ?? null, wellsSource, wellsOn, filters);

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
          <BaseMap token={mapboxToken} kind={kind} onReady={setMap} />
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
            onNotBuilt={showNote}
          />
          <p className="note glass" role="status" hidden={note === null}>
            {note}
          </p>
          <MapToolbar kind={kind} onKind={setKind} onNotBuilt={showNote} />
          <ZoomControls map={map} onNotBuilt={showNote} />
        </main>
      </div>
    </div>
  );
}
