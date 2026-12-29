import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { AskActivity } from '../api/activity';
import type { AskLandSales, SaleParcel } from '../api/landSales';
import type { Me } from '../api/me';
import type { AskSites } from '../api/sites';
import { Icon } from '../frame/icons';
import { mapToken } from '../map/baseMap';
import type { MenuTheme } from '../styles/tokens';
import { Changes } from './Changes';
import { DataDates } from './DataDates';
import { HomeMenu, sameView } from './HomeMenu';
import { HOME_PATHS } from './icons';
import { ALL_SALES, regionOf, regionsIn, type Region, type Sale, type View } from './model';
import { changesNear, daysBefore, rankParcels, type Ranked } from './nearby';
import { Rankings } from './Rankings';
import { ParcelFacts, pointsOf, SaleMap, Sales } from './sections';
import { TopRow } from './TopRow';
import { useComingSales } from './useComingSales';
import { useNearby } from './useNearby';

/** How many parcels Recent keeps. */
const RECENT = 3;
/** How far back What changed goes: the lists' 30 days. */
const CHANGED_DAYS = 30;
const NOTE_MS = 4_000;
const TOKEN = mapToken(import.meta.env.VITE_MAPBOX_TOKEN);
const NO_SALES: readonly Sale[] = [];
const NO_RANKS: readonly Ranked[] = [];

/**
 * The home page (F-539) on real records (F-540), laid out after Stripe's dashboard (F-541): the
 * coming Crown land sales, the chosen sale's map beside what changed near its parcels (or the parcel
 * opened), and its parcels ranked. The sale, the region and the parcel chosen are one state, so every
 * section answers a choice made in any of them. It keeps nothing but the open page's memory (the
 * console's rule, F-456-4).
 */
export function Home({
  me,
  shown,
  askSales,
  askActivity,
  askSites,
  onSignOut,
  mapboxToken = TOKEN,
}: {
  me: Me;
  /** False while another page of the console is in front: its shortcuts sleep. */
  shown: boolean;
  askSales: AskLandSales;
  askActivity: AskActivity;
  askSites: AskSites;
  onSignOut: () => void;
  mapboxToken?: string | null;
}) {
  const { state, today, retry } = useComingSales(askSales);
  const sales = state.phase === 'ready' ? state.sales : NO_SALES;
  const regions = useMemo(() => regionsIn(sales), [sales]);
  const { state: near, retry: retryNear } = useNearby(askSales, askActivity, askSites, today);
  const coming = useMemo(() => sales.flatMap((s) => s.parcels), [sales]);
  const ranks = useMemo(
    () =>
      near.phase === 'ready' ? rankParcels(coming, near.past, near.activity, near.sites) : NO_RANKS,
    [coming, near],
  );

  const [saleDay, setSaleDay] = useState<string | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** The picked parcel's notice stands in front of What changed. */
  const [reading, setReading] = useState(false);
  const [zoomTo, setZoomTo] = useState<{ parcel: SaleParcel } | null>(null);
  /** All that changed, over the page. */
  const [allChanges, setAllChanges] = useState(false);
  /** The map fills the page under the search; the menu stays. */
  const [mapFull, setMapFull] = useState(false);
  /** The menu opened on a phone. */
  const [menuOpen, setMenuOpen] = useState(false);
  const [views, setViews] = useState<readonly View[]>([]);
  const [recent, setRecent] = useState<readonly string[]>([]);
  const [theme, setTheme] = useState<MenuTheme>('white');
  const [closed, setClosed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const main = useRef<HTMLElement>(null);
  /** How far down the page was before the map filled it. */
  const scrolled = useRef(0);

  /** The browser grows the map from its place, or puts it back; at once where motion is unwanted. */
  const fillWithMap = useCallback((full: boolean) => {
    const change = () => {
      const page = main.current?.closest('.page');
      if (full) scrolled.current = page?.scrollTop ?? 0;
      flushSync(() => {
        setMapFull(full);
      });
      if (page) page.scrollTop = full ? 0 : scrolled.current;
    };
    if (
      'startViewTransition' in document &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      document.startViewTransition(change);
    else change();
  }, []);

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
      if (event.key === 'Escape') {
        setMenuOpen(false);
        if (mapFull) fillWithMap(false);
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'b' || event.target instanceof HTMLInputElement) return;
      event.preventDefault();
      setClosed((c) => !c);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [shown, mapFull, fillWithMap]);

  const since = daysBefore(today, CHANGED_DAYS);
  // The next sale until another is chosen, or all of them; the best parcel in view until one is
  // picked (the largest while there are no points).
  const sale =
    saleDay === ALL_SALES && sales.length > 0
      ? ALL_SALES
      : ((sales.find((s) => s.day === saleDay) ?? sales[0])?.day ?? null);
  const inSale = useMemo(
    () => (sale === ALL_SALES ? coming : (sales.find((s) => s.day === sale)?.parcels ?? [])),
    [coming, sales, sale],
  );
  const inView = useCallback(
    (p: SaleParcel) => region === null || regionOf(p) === region,
    [region],
  );
  const list = useMemo(() => inSale.filter(inView), [inSale, inView]);
  const ranked = useMemo(
    () => ranks.filter(({ parcel: p }) => (sale === ALL_SALES || p.saleDate === sale) && inView(p)),
    [ranks, sale, inView],
  );
  const parcel = list.find((p) => p.id === picked) ?? ranked[0]?.parcel ?? list[0] ?? null;
  // Every coming parcel counts, whichever sale is chosen; a region chosen keeps its own.
  const changes = useMemo(
    () =>
      near.phase === 'ready'
        ? changesNear(coming, near.past, near.activity, since).filter((c) => inView(c.parcel))
        : [],
    [coming, near, since, inView],
  );

  /** Makes a parcel the one picked, in its own sale. */
  const pick = useCallback(
    (id: string) => {
      const found = coming.find((p) => p.id === id);
      if (!found) return null;
      setPicked(id);
      setSaleDay((day) => (day === ALL_SALES ? day : found.saleDate));
      setRegion((r) => (r === null || r === regionOf(found) ? r : null));
      setMenuOpen(false);
      setAllChanges(false);
      return found;
    },
    [coming],
  );
  const openParcel = useCallback(
    (id: string) => {
      const found = pick(id);
      if (!found) return null;
      setReading(true);
      setRecent((before) => [id, ...before.filter((r) => r !== id)].slice(0, RECENT));
      return found;
    },
    [pick],
  );
  const pickOnMap = useCallback((id: string) => void openParcel(id), [openParcel]);
  /** Chosen in a list: the map goes to it. */
  const goToParcel = (found: SaleParcel | null) => {
    if (found) setZoomTo({ parcel: found });
  };
  const openAndShow = (id: string) => {
    goToParcel(openParcel(id));
  };
  const goTo = (view: View) => {
    setZoomTo(null);
    setReading(false);
    setMenuOpen(false);
    setAllChanges(false);
    setSaleDay(view.sale);
    setRegion(view.region);
  };
  const chooseRegion = (next: Region | null) => {
    setZoomTo(null);
    setReading(false);
    setMenuOpen(false);
    setRegion(next);
  };
  const view: View | null = sale === null ? null : { sale, region };
  const dates =
    state.phase === 'ready'
      ? {
          lastSale: state.answer.lastSale,
          loadedAt: state.answer.loadedAt,
          activity: near.phase === 'ready' ? near.activity.latest : null,
          sites: near.phase === 'ready' ? (near.sites?.fileDate ?? null) : null,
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
        view={view}
        views={views}
        recent={recent}
        closed={closed}
        open={menuOpen}
        theme={theme}
        onClosed={setClosed}
        onRegion={chooseRegion}
        onView={goTo}
        onViews={setViews}
        onOpenParcel={openAndShow}
        onClearRecent={() => {
          setRecent([]);
        }}
        onNotBuilt={setNote}
      />
      <main
        ref={main}
        tabIndex={-1}
        className={mapFull && sale !== null ? 'home-page home-page-map' : 'home-page'}
      >
        <TopRow
          me={me}
          theme={theme}
          menuOpen={menuOpen}
          canSave={view !== null}
          onMenu={() => {
            // On a phone the menu is always whole.
            setClosed(false);
            setMenuOpen((o) => !o);
          }}
          onTheme={setTheme}
          onSave={() => {
            if (!view) return;
            const had = views.some((v) => sameView(v, view));
            if (!had) setViews([...views, view]);
            setNote(had ? 'This view is already saved.' : 'Saved to the menu, until you reload.');
          }}
          onNotBuilt={setNote}
          onSignOut={onSignOut}
        />
        <section aria-label="Coming land sales">
          <div className="home-first">
            <h1 className="home-title">Coming land sales</h1>
            <a className="home-button" href="#map">
              <Icon d={HOME_PATHS.map} size={14} />
              Open the map
            </a>
          </div>
          {state.phase === 'loading' && <p role="status">Loading the coming sales…</p>}
          {state.phase === 'no-access' && (
            <p role="alert">Your account cannot see the land sales.</p>
          )}
          {state.phase === 'second-factor' && (
            <p role="alert">
              Your sign-in needs its second step again.{' '}
              <a className="home-link" href="/">
                Go to sign-in
              </a>
            </p>
          )}
          {state.phase === 'failed' && (
            <p role="alert">
              The land sales could not be loaded.{' '}
              <button type="button" className="home-link" onClick={retry}>
                Try again
              </button>
            </p>
          )}
          {state.phase === 'ready' && sale === null && (
            <p>
              {state.answer.loadedAt === null
                ? 'No sale notices have been loaded yet.'
                : 'No coming sale is loaded. New sales show here after the next load.'}
            </p>
          )}
          {state.phase === 'ready' && sale !== null && (
            <>
              <Sales
                sales={sales}
                chosen={sale}
                today={today}
                onChoose={(day) => {
                  goTo({ sale: day, region });
                }}
              />
              {state.answer.truncated && <p className="home-warning">Not every parcel is shown.</p>}
            </>
          )}
        </section>
        {sale !== null && (
          <div className="home-pair">
            <SaleMap
              token={mapboxToken}
              sale={sale}
              parcels={inSale}
              shown={list}
              region={region}
              picked={parcel}
              points={pointsOf(ranks, parcel?.id)}
              zoomTo={zoomTo}
              full={mapFull}
              onFull={fillWithMap}
              onPick={pickOnMap}
            />
            {reading && parcel && !allChanges ? (
              <ParcelFacts
                key={parcel.id}
                parcel={parcel}
                notice={sales.find((s) => s.day === parcel.saleDate)?.notice ?? null}
                onClose={() => {
                  setReading(false);
                }}
              />
            ) : (
              <Changes
                phase={near.phase}
                changes={changes}
                cut={near.phase === 'ready' && near.cut}
                since={since}
                open={allChanges}
                onOpen={setAllChanges}
                onRetry={retryNear}
                onPick={openAndShow}
              />
            )}
          </div>
        )}
        {sale !== null && (
          <Rankings
            phase={near.phase}
            list={ranked}
            cut={near.phase === 'ready' && near.cut}
            regions={regions}
            region={region}
            picked={parcel?.id ?? null}
            onRegion={chooseRegion}
            onRetry={retryNear}
            onOpen={openAndShow}
            onShow={(id) => {
              setReading(false);
              goToParcel(pick(id));
            }}
            onNotBuilt={setNote}
            note={note}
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
