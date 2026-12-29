import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { AskActivity } from '../api/activity';
import type { AskLandSales, SaleParcel } from '../api/landSales';
import type { Me } from '../api/me';
import { mapToken } from '../map/baseMap';
import type { MenuTheme } from '../styles/tokens';
import { DataDates } from './DataDates';
import { HomeMenu } from './HomeMenu';
import { regionOf, regionsIn, type Region, type Sale, type View } from './model';
import { changesNear, daysBefore, rankParcels, type Ranked } from './nearby';
import { Changes, ParcelFacts, Rankings, SaleMap, Sales } from './sections';
import { useComingSales } from './useComingSales';
import { useNearby } from './useNearby';

type Section = 'changes' | 'map' | 'rankings';

/** How many parcels Recent keeps. */
const RECENT = 3;
/** How far back What changed goes, and when it is opened to the full page (the lists' 30 days). */
const CHANGED_DAYS = 14;
const CHANGED_DAYS_OPEN = 30;
const NOTE_MS = 4_000;
const TOKEN = mapToken(import.meta.env.VITE_MAPBOX_TOKEN);
const NO_SALES: readonly Sale[] = [];
const NO_RANKS: readonly Ranked[] = [];

/**
 * The home page (F-539) on real records (F-540): the coming Crown land sales, what changed near
 * their parcels (or the parcel opened) beside the sale's map, and the parcels ranked. The sale, the region and the parcel chosen
 * are one state, so every section answers a choice made in any of them. It keeps nothing but the
 * open page's memory (the console's rule, F-456-4).
 */
export function Home({
  me,
  shown,
  askSales,
  askActivity,
  onSignOut,
  mapboxToken = TOKEN,
}: {
  me: Me;
  /** False while another page of the console is in front: its shortcuts sleep. */
  shown: boolean;
  askSales: AskLandSales;
  askActivity: AskActivity;
  onSignOut: () => void;
  mapboxToken?: string | null;
}) {
  const { state, today, retry } = useComingSales(askSales);
  const sales = state.phase === 'ready' ? state.sales : NO_SALES;
  const regions = useMemo(() => regionsIn(sales), [sales]);
  const { state: near, retry: retryNear } = useNearby(askSales, askActivity, today);
  const coming = useMemo(() => sales.flatMap((s) => s.parcels), [sales]);
  const ranks = useMemo(
    () => (near.phase === 'ready' ? rankParcels(coming, near.past, near.activity) : NO_RANKS),
    [coming, near],
  );

  const [saleDay, setSaleDay] = useState<string | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** The picked parcel's notice stands in front of What changed. */
  const [reading, setReading] = useState(false);
  const [zoomTo, setZoomTo] = useState<{ parcel: SaleParcel } | null>(null);
  const [open, setOpen] = useState<Section | null>(null);
  const [views, setViews] = useState<readonly View[]>([]);
  const [recent, setRecent] = useState<readonly string[]>([]);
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

  const since = daysBefore(today, open === 'changes' ? CHANGED_DAYS_OPEN : CHANGED_DAYS);
  const changes = useMemo(
    () => (near.phase === 'ready' ? changesNear(coming, near.past, near.activity, since) : []),
    [coming, near, since],
  );

  // The next sale until another is chosen; the best parcel in view until one is picked (the largest
  // while there are no points).
  const sale = sales.find((s) => s.day === saleDay) ?? sales[0] ?? null;
  const list = useMemo(
    () => (sale?.parcels ?? []).filter((p) => region === null || regionOf(p) === region),
    [sale, region],
  );
  const ranked = useMemo(
    () => ranks.filter((r) => region === null || regionOf(r.parcel) === region),
    [ranks, region],
  );
  const parcel =
    list.find((p) => p.id === picked) ??
    ranked.find((r) => r.parcel.saleDate === sale?.day)?.parcel ??
    list[0] ??
    null;

  const openParcel = useCallback(
    (id: string) => {
      const home = sales.find((s) => s.parcels.some((p) => p.id === id));
      const found = home?.parcels.find((p) => p.id === id);
      if (!home || !found) return null;
      setPicked(id);
      setReading(true);
      setSaleDay(home.day);
      setRegion((r) => (r === null || r === regionOf(found) ? r : null));
      setRecent((before) => [id, ...before.filter((r) => r !== id)].slice(0, RECENT));
      return found;
    },
    [sales],
  );
  const pickOnMap = useCallback((id: string) => void openParcel(id), [openParcel]);
  /** Opened from a list: the map goes to it. */
  const openAndShow = (id: string) => {
    const found = openParcel(id);
    if (found) setZoomTo({ parcel: found });
  };
  const chooseRegion = (next: Region | null) => {
    setZoomTo(null);
    setReading(false);
    setRegion(next);
  };
  const goTo = (view: View) => {
    setZoomTo(null);
    setReading(false);
    setSaleDay(view.sale);
    setRegion(view.region);
  };
  const toggle = (section: Section) => () => {
    setOpen(open === section ? null : section);
  };
  const dates =
    state.phase === 'ready'
      ? {
          lastSale: state.answer.lastSale,
          loadedAt: state.answer.loadedAt,
          activity: near.phase === 'ready' ? near.activity.latest : null,
        }
      : null;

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
        sales={sales}
        regions={regions}
        dates={dates}
        view={sale ? { sale: sale.day, region } : null}
        views={views}
        recent={recent}
        closed={closed}
        theme={theme}
        onTheme={setTheme}
        onClosed={setClosed}
        onRegion={chooseRegion}
        onView={(v) => {
          setOpen(null);
          goTo(v);
        }}
        onViews={setViews}
        onOpenParcel={openAndShow}
        onClearRecent={() => {
          setRecent([]);
        }}
        onNotBuilt={setNote}
        onSignOut={onSignOut}
      />
      <main ref={main} tabIndex={-1} className="home-page">
        <h1 className="home-hidden">Home</h1>
        {open === null && (
          <section className="home-sales" aria-label="Coming Crown land sales">
            <h2>Coming Crown land sales</h2>
            {state.phase === 'loading' && <p role="status">Loading the coming sales…</p>}
            {state.phase === 'no-access' && (
              <p role="alert">Your account cannot see the land sales.</p>
            )}
            {state.phase === 'second-factor' && (
              <p role="alert">
                Your sign-in needs its second step again. <a href="/">Go to sign-in</a>
              </p>
            )}
            {state.phase === 'failed' && (
              <p role="alert">
                The land sales could not be loaded.{' '}
                <button type="button" className="link" onClick={retry}>
                  Try again
                </button>
              </p>
            )}
            {state.phase === 'ready' && !sale && (
              <p>
                {state.answer.loadedAt === null
                  ? 'No sale notices have been loaded yet.'
                  : 'No coming sale is loaded. New sales show here after the next load.'}
              </p>
            )}
            {state.phase === 'ready' && sale && (
              <>
                <Sales
                  sales={sales}
                  chosen={sale.day}
                  region={region}
                  today={today}
                  onChoose={(day) => {
                    goTo({ sale: day, region });
                  }}
                />
                {state.answer.truncated && <p>Not every parcel is shown.</p>}
              </>
            )}
          </section>
        )}
        {sale && open !== 'rankings' && (
          <div className={open === null ? 'home-halves' : 'home-halves home-halves-one'}>
            {open === null && reading && parcel && (
              <ParcelFacts
                key={parcel.id}
                parcel={parcel}
                sale={sale}
                onClose={() => {
                  setReading(false);
                }}
              />
            )}
            {(open === 'changes' || (open === null && !(reading && parcel))) && (
              <Changes
                key="changes"
                phase={near.phase}
                changes={changes}
                since={since}
                regions={regions}
                region={region}
                open={open === 'changes'}
                onOpen={toggle('changes')}
                onRetry={retryNear}
                onPick={(id) => {
                  setOpen(null);
                  openAndShow(id);
                }}
              />
            )}
            {open !== 'changes' && (
              <SaleMap
                key="map"
                token={mapboxToken}
                sale={sale}
                shown={list}
                regions={regions}
                region={region}
                picked={parcel}
                zoomTo={zoomTo}
                open={open === 'map'}
                onOpen={toggle('map')}
                onPick={pickOnMap}
              />
            )}
          </div>
        )}
        {sale && (open === null || open === 'rankings') && (
          <Rankings
            phase={near.phase}
            list={ranked}
            cut={near.phase === 'ready' && near.cut}
            regions={regions}
            region={region}
            picked={parcel?.id ?? null}
            open={open === 'rankings'}
            onOpen={toggle('rankings')}
            onRegion={chooseRegion}
            onRetry={retryNear}
            onPick={(id) => {
              setOpen(null);
              openAndShow(id);
            }}
          />
        )}
        {dates && (
          <div className={closed ? 'home-foot home-foot-shown' : 'home-foot'}>
            <DataDates {...dates} />
          </div>
        )}
      </main>
      <p className="home-note" role="status" hidden={note === null}>
        {note}
      </p>
    </div>
  );
}
