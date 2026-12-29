import { useCallback, useEffect, useRef, useState } from 'react';

import type { Me } from '../api/me';
import type { MenuTheme } from '../styles/tokens';
import { DataDates, MadeUpTag } from './DataDates';
import { HomeMenu } from './HomeMenu';
import { MADE_UP_HOME } from './madeUp';
import { bestOf, ranked, type HomeRecords, type View } from './model';
import { Changes, Rankings, SaleMap, Sales } from './sections';

type Section = 'changes' | 'map' | 'rankings';

/** How many parcels Recent keeps. */
const RECENT = 3;
const NOTE_MS = 4_000;

/**
 * The home page (F-539; docs/design/console/home-1798509787-42cb.dc.html): the coming sales, what
 * changed beside the chosen sale's parcels, and the parcels ranked. The sale, the area and the parcel
 * chosen are one state, so every section answers a choice made in any of them. It keeps nothing but
 * the open page's memory (the console's rule, F-456-4).
 */
export function Home({
  me,
  shown,
  onSignOut,
  records = MADE_UP_HOME,
}: {
  me: Me;
  /** False while another page of the console is in front: its shortcuts sleep. */
  shown: boolean;
  onSignOut: () => void;
  records?: HomeRecords;
}) {
  const [view, setView] = useState<View>({ sale: records.sales[0]?.id ?? '', area: null });
  const [picked, setPicked] = useState<string | null>(
    () => bestOf(records.parcels, records.sales[0]?.id ?? '', null)?.id ?? null,
  );
  const [open, setOpen] = useState<Section | null>(null);
  const [views, setViews] = useState<readonly View[]>(records.views);
  const [recent, setRecent] = useState<readonly string[]>(records.recent);
  const [theme, setTheme] = useState<MenuTheme>('white');
  const [closed, setClosed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (note === null) return;
    const timer = setTimeout(() => {
      setNote(null);
    }, NOTE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [note]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'b' || event.target instanceof HTMLInputElement) return;
      event.preventDefault();
      setClosed((c) => !c);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [shown]);

  const goTo = useCallback(
    (next: View) => {
      setView(next);
      setPicked(bestOf(records.parcels, next.sale, next.area)?.id ?? null);
    },
    [records],
  );
  const chooseArea = (area: string | null) => {
    const now = records.parcels.find((p) => p.id === picked);
    setView({ ...view, area });
    // The parcel picked stays while it is still in view.
    if (!now || (area !== null && now.area !== area))
      setPicked(bestOf(records.parcels, view.sale, area)?.id ?? null);
  };
  const openParcel = (id: string) => {
    const parcel = records.parcels.find((p) => p.id === id);
    if (!parcel) return;
    setPicked(id);
    setView({
      sale: parcel.sale,
      area: view.area === null || view.area === parcel.area ? view.area : null,
    });
    setRecent([id, ...recent.filter((r) => r !== id)].slice(0, RECENT));
  };
  const toggle = (section: Section) => () => {
    setOpen(open === section ? null : section);
  };

  const sale = records.sales.find((s) => s.id === view.sale);
  const list = ranked(records.parcels, view.area);
  const area = records.areas.find((a) => a.key === view.area) ?? null;
  const parcel = records.parcels.find((p) => p.id === picked) ?? null;

  return (
    <div className="home">
      <button
        type="button"
        className="home-skip"
        onClick={() => {
          main.current?.focus();
        }}
      >
        Skip to the page
      </button>
      <HomeMenu
        me={me}
        records={records}
        view={view}
        views={views}
        recent={recent}
        closed={closed}
        theme={theme}
        onTheme={setTheme}
        onClosed={setClosed}
        onArea={chooseArea}
        onView={(v) => {
          setOpen(null);
          goTo(v);
        }}
        onViews={setViews}
        onOpenParcel={openParcel}
        onClearRecent={() => {
          setRecent([]);
        }}
        onNotBuilt={setNote}
        onSignOut={onSignOut}
      />
      <main ref={main} tabIndex={-1} className="home-page">
        <h1 className="home-hidden">Home</h1>
        {open === null && (
          <Sales
            sales={records.sales}
            chosen={view.sale}
            parcels={list}
            area={area}
            onChoose={(id) => {
              goTo({ ...view, sale: id });
            }}
          />
        )}
        <div className={open === null ? 'home-halves' : 'home-halves home-halves-one'}>
          {(open === null || open === 'changes') && (
            <Changes
              key="changes"
              records={records}
              area={view.area}
              open={open === 'changes'}
              onOpen={toggle('changes')}
              onChange={() => {
                setNote('The page of a change is not built yet.');
              }}
            />
          )}
          {(open === null || open === 'map') && sale && (
            <SaleMap
              key="map"
              records={records}
              sale={sale}
              area={view.area}
              picked={parcel}
              open={open === 'map'}
              onOpen={toggle('map')}
              onPick={openParcel}
            />
          )}
        </div>
        {(open === null || open === 'rankings') && (
          <Rankings
            records={records}
            list={list}
            area={view.area}
            picked={picked}
            open={open === 'rankings'}
            onOpen={toggle('rankings')}
            onArea={chooseArea}
            onPick={openParcel}
          />
        )}
        <div className={closed ? 'home-foot home-foot-shown' : 'home-foot'}>
          {records.madeUp && <MadeUpTag />}
          <DataDates dates={records.dates} />
        </div>
      </main>
      <p className="home-note" role="status" hidden={note === null}>
        {note}
      </p>
    </div>
  );
}
