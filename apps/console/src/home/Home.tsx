import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { AskActivity } from '../api/activity';
import type { AskLandSales, SaleParcel } from '../api/landSales';
import type { Me } from '../api/me';
import type { AskSites } from '../api/sites';
import { mapToken } from '../map/baseMap';
import type { MenuTheme } from '../styles/tokens';
import { Changes } from './Changes';
import { HomeMenu } from './HomeMenu';
import {
  ALL_SALES,
  boundsOf,
  boxOf,
  count,
  LAST_SALE,
  outlineOf,
  regionOf,
  regionsIn,
  type Bounds,
  type Region,
  type Sale,
  type View,
} from './model';
import {
  changesNear,
  daysBefore,
  perHectare,
  rankParcels,
  type ChangeKind,
  type Ranked,
} from './nearby';
import { Rankings } from './Rankings';
import { Results } from './Results';
import { Sales } from './Sales';
import { addView, hasView, NOTHING_SAVED, type Saved } from './saved';
import { ParcelFacts, pointsOf, SaleMap } from './sections';
import { TopRow } from './TopRow';
import { useComingSales } from './useComingSales';
import { useNearby } from './useNearby';
import type { Whole } from './Whole';

/** How many parcels Recent keeps. */
const RECENT = 3;
/** How far back What changed goes: the lists' 30 days. */
const CHANGED_DAYS = 30;
const NOTE_MS = 4_000;
const TOKEN = mapToken(import.meta.env.VITE_MAPBOX_TOKEN);
const NO_SALES: readonly Sale[] = [];
const NO_RANKS: readonly Ranked[] = [];
const NO_PARCELS: readonly SaleParcel[] = [];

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
  const last = state.phase === 'ready' ? state.last : null;
  const regions = useMemo(() => regionsIn(last ? [...sales, last] : sales), [sales, last]);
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
  /** The parcel that leads its table: one picked outside it. */
  const [lead, setLead] = useState<string | null>(null);
  /** The press being answered picked something, so it does not let go of it too. */
  const justPicked = useRef(false);
  /** The picked parcel's notice stands in front of What changed. */
  const [reading, setReading] = useState(false);
  const [zoomTo, setZoomTo] = useState<{ box: Bounds | null } | null>(null);
  /** What fills the page under the search; the menu stays. */
  const [whole, setWhole] = useState<Whole | null>(null);
  /** The one kind of change on show, when What changed fills the page. */
  const [only, setOnly] = useState<ChangeKind | null>(null);
  /** The change picked there, in the list or on the map. */
  const [marked, setMarked] = useState<string | null>(null);
  /** The menu opened on a phone. */
  const [menuOpen, setMenuOpen] = useState(false);
  const [saved, setSaved] = useState<Saved>(NOTHING_SAVED);
  const [recent, setRecent] = useState<readonly string[]>([]);
  const [theme, setTheme] = useState<MenuTheme>('white');
  const [closed, setClosed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const main = useRef<HTMLElement>(null);
  /** How far down the page was before something filled it. */
  const scrolled = useRef(0);

  /** The browser grows it from its place, or puts it back; at once where motion is unwanted. */
  const fill = useCallback(
    (next: Whole | null) => {
      const change = () => {
        const page = main.current?.closest('.page');
        if (next !== null) scrolled.current = page?.scrollTop ?? 0;
        flushSync(() => {
          setWhole(next);
          setMarked(null);
        });
        if (page) page.scrollTop = next !== null ? 0 : scrolled.current;
      };
      // Only what moves is moved by the browser: a part that leaves would lie over it until it is done.
      if (main.current) main.current.dataset.growing = next ?? whole ?? '';
      if (
        'startViewTransition' in document &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        document.startViewTransition(change);
      else change();
    },
    [whole],
  );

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
        // A small list open in it shuts first.
        if (whole !== null && !event.defaultPrevented) fill(null);
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'b' || event.target instanceof HTMLInputElement) return;
      event.preventDefault();
      setClosed((c) => !c);
    };
    // After the document's own listeners, which shut what is open in the page.
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [shown, whole, fill]);

  const since = daysBefore(today, CHANGED_DAYS);
  // The next sale until another is chosen, or all of them. No parcel is picked until a person picks one.
  // With no sale coming, the last one held stays open to look at.
  const sale =
    last && (saleDay === LAST_SALE || sales.length === 0)
      ? LAST_SALE
      : saleDay === ALL_SALES && sales.length > 0
        ? ALL_SALES
        : ((sales.find((s) => s.day === saleDay) ?? sales[0])?.day ?? null);
  const held = sale === LAST_SALE ? last : null;
  const inSale = useMemo(
    () =>
      sale === ALL_SALES
        ? coming
        : ((held ?? sales.find((s) => s.day === sale))?.parcels ?? NO_PARCELS),
    [coming, sales, sale, held],
  );
  const inView = useCallback(
    (p: SaleParcel) => region === null || regionOf(p) === region,
    [region],
  );
  const comingInView = useMemo(() => coming.filter(inView), [coming, inView]);
  const list = useMemo(() => inSale.filter(inView), [inSale, inView]);
  const ranked = useMemo(
    () => ranks.filter(({ parcel: p }) => (sale === ALL_SALES || p.saleDate === sale) && inView(p)),
    [ranks, sale, inView],
  );
  const parcel = list.find((p) => p.id === picked) ?? null;
  // Every coming parcel counts, whichever sale is chosen; a region chosen keeps its own.
  const changes = useMemo(
    () =>
      near.phase === 'ready'
        ? changesNear(coming, near.past, near.activity, since).filter((c) => inView(c.parcel))
        : [],
    [coming, near, since, inView],
  );

  const kind = changes.some((c) => c.kind === only) ? only : null;
  const onMap = useMemo(
    () => (whole === 'changes' ? changes.filter((c) => kind === null || c.kind === kind) : null),
    [whole, changes, kind],
  );
  /** Marks a change on the map and in the list, and goes to it with its parcel. */
  const mark = useCallback(
    (id: string) => {
      const found = changes.find((c) => c.id === id);
      if (!found) return;
      setMarked(id);
      setZoomTo({ box: boxOf([...found.places, ...outlineOf(found.parcel)]) });
    },
    [changes],
  );

  /** Makes a parcel the one picked, in its own sale. */
  const pick = useCallback(
    (id: string) => {
      const past = last?.parcels.find((p) => p.id === id);
      const found = past ?? coming.find((p) => p.id === id);
      if (!found) return null;
      justPicked.current = true;
      setPicked(id);
      setLead(id);
      setSaleDay((day) => (past ? LAST_SALE : day === ALL_SALES ? day : found.saleDate));
      setRegion((r) => (r === null || r === regionOf(found) ? r : null));
      setMenuOpen(false);
      return found;
    },
    [coming, last],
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
  const letGo = useCallback(() => {
    setPicked(null);
    setReading(false);
    setMarked(null);
  }, []);
  useEffect(() => {
    if (!shown) return;
    // After the page's own answer to the press: a parcel picked is let go by a press anywhere else.
    const onPress = (event: MouseEvent) => {
      const kept = justPicked.current;
      justPicked.current = false;
      // The map says itself when nothing was under a press: here a drag cannot be told from one.
      const { target } = event;
      const own = '.home-sale-map, .home-notice, .home-picked';
      if (kept || !(target instanceof Element) || target.closest(own)) return;
      setPicked(null);
      setReading(false);
    };
    window.addEventListener('click', onPress);
    return () => {
      window.removeEventListener('click', onPress);
    };
  }, [shown]);
  const pickOnMap = useCallback((id: string) => void openParcel(id), [openParcel]);
  /** Chosen in a list: the map goes to it. */
  const goToParcel = (found: SaleParcel | null) => {
    if (!found) return;
    setZoomTo({ box: boundsOf([found]) });
    if (whole !== 'table') return;
    // The map is at the top of the page.
    scrolled.current = 0;
    fill(null);
  };
  const openAndShow = (id: string) => {
    goToParcel(openParcel(id));
  };
  /** Chosen in the table itself: its row stays where it is, unless the table is about to shrink. */
  const fromTable = (id: string, found: SaleParcel | null) => {
    setLead(whole === 'table' || (parcel?.id === id && lead === id) ? id : null);
    goToParcel(found);
  };
  const openFromTable = (id: string) => {
    fromTable(id, openParcel(id));
  };
  const goTo = (view: View) => {
    setZoomTo(null);
    setReading(false);
    setPicked(null);
    setMenuOpen(false);
    setMarked(null);
    setSaleDay(view.sale);
    setRegion(view.region);
  };
  const chooseRegion = (next: Region | null) => {
    setZoomTo(null);
    setReading(false);
    setPicked(null);
    setMenuOpen(false);
    setRegion(next);
  };
  /** Every parcel the page can open. */
  const known = last ? [...coming, ...last.parcels] : coming;
  const points = pointsOf(ranks, parcel?.id);
  const detail =
    parcel?.dollarsPerHectare != null
      ? `sold at ${perHectare(Number(parcel.dollarsPerHectare))}`
      : points === null
        ? null
        : count(points, 'point');
  const inRegion = useMemo(() => {
    if (state.phase !== 'ready' || state.answer.truncated) return null;
    const found = new Map<Region, number>();
    for (const p of coming) found.set(regionOf(p), (found.get(regionOf(p)) ?? 0) + 1);
    return found;
  }, [state, coming]);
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
        parcels={known}
        regions={regions}
        dates={dates}
        view={view}
        saved={saved}
        inRegion={inRegion}
        recent={recent}
        closed={closed}
        open={menuOpen}
        theme={theme}
        onClosed={setClosed}
        onRegion={chooseRegion}
        onView={goTo}
        onSaved={setSaved}
        onSave={() => {
          if (!view) return;
          setSaved(addView(saved, view));
          setNote(
            hasView(saved, view)
              ? 'This view is already saved.'
              : 'Saved to the menu, until you reload.',
          );
        }}
        onOpenParcel={openAndShow}
        onClearRecent={() => {
          setRecent([]);
        }}
        onHome={() => {
          if (whole !== null) fill(null);
        }}
        onNotBuilt={setNote}
      />
      <main
        ref={main}
        tabIndex={-1}
        className={
          whole && sale !== null ? `home-page home-page-whole home-page-${whole}` : 'home-page'
        }
      >
        <TopRow
          me={me}
          theme={theme}
          menuOpen={menuOpen}
          onMenu={() => {
            // On a phone the menu is always whole.
            setClosed(false);
            setMenuOpen((o) => !o);
          }}
          onTheme={setTheme}
          onNotBuilt={setNote}
          onSignOut={onSignOut}
        />
        <section className="home-sales" aria-label="Coming land sales">
          <h1 className="home-hidden">Coming land sales</h1>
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
          {state.phase === 'ready' && sales.length === 0 && (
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
                last={last}
                past={near.phase === 'ready' ? near.past : NO_PARCELS}
                ranks={ranks}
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
              held={held?.day ?? null}
              parcels={onMap ? coming : inSale}
              shown={onMap ? comingInView : list}
              region={region}
              picked={parcel}
              detail={detail}
              zoomTo={zoomTo}
              full={whole === 'map'}
              onFull={(full) => {
                fill(full ? 'map' : null);
              }}
              changes={onMap}
              marked={onMap?.find((c) => c.id === marked) ?? null}
              onMark={mark}
              onPick={pickOnMap}
              onNothing={letGo}
            />
            {reading && parcel ? (
              <ParcelFacts
                key={parcel.id}
                parcel={parcel}
                notice={(held ?? sales.find((s) => s.day === parcel.saleDate))?.notice ?? null}
                onClose={() => {
                  setReading(false);
                  setPicked(null);
                }}
              />
            ) : (
              <Changes
                phase={near.phase}
                changes={changes}
                cut={near.phase === 'ready' && near.cut}
                since={since}
                until={near.phase === 'ready' ? near.activity.latest : null}
                whole={whole === 'changes'}
                onWhole={(all) => {
                  fill(all ? 'changes' : null);
                }}
                kind={kind}
                onKind={(next) => {
                  setMarked(null);
                  setOnly(next);
                }}
                marked={marked}
                onMark={mark}
                onRetry={retryNear}
                onPick={openAndShow}
              />
            )}
          </div>
        )}
        {held && (
          <Results
            sale={held}
            list={list}
            picked={parcel?.id ?? null}
            lead={parcel ? lead : null}
            onOpen={openFromTable}
            whole={whole === 'table'}
            onWhole={(all) => {
              fill(all ? 'table' : null);
            }}
          />
        )}
        {sale !== null && !held && (
          <Rankings
            phase={near.phase}
            list={ranked}
            cut={near.phase === 'ready' && near.cut}
            regions={regions}
            region={region}
            picked={parcel?.id ?? null}
            lead={parcel ? lead : null}
            onRegion={chooseRegion}
            onRetry={retryNear}
            onOpen={openFromTable}
            onShow={(id) => {
              setReading(false);
              fromTable(id, pick(id));
            }}
            onNotBuilt={setNote}
            whole={whole === 'table'}
            onWhole={(all) => {
              fill(all ? 'table' : null);
            }}
          />
        )}
      </main>
      <p className="home-note" role="status" hidden={note === null}>
        {note}
      </p>
    </div>
  );
}
