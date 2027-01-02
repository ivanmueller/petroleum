// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/macro/document-and-task-side-by-side.jpg

import { NoticeBox, RowsBox } from './Box';
import {
  heldBox,
  noticePage,
  payBox,
  priceBox,
  rightsWords,
  sitesBox,
  surfaceWords,
  wellsBox,
  depthBox,
  rockBox,
  zoneWellsBox,
  type RowsBox as BoxOfRows,
} from './overviewBoxes';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

import type { AskAround } from '../api/around';
import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import type { ParcelDates } from '../home/DataDates';
import { HOME_PATHS } from '../home/icons';
import { moving } from '../home/moving';
import type { MonthPrice } from '../api/prices';
import { albertaDay, fullDay, hectares, isSold, named, regionName, regionOf } from '../home/model';
import { areaText, companyName } from '../home/names';
import { dollars, middleOf, perHectare, type Point } from '../home/nearby';
import type { Surroundings } from '../home/useNearby';
import { allLoaded, soldNear } from './around';
import { Documents } from './Documents';
import { Folding } from './Folding';
import { boxOf, columnOf, holdingsOf, rightsOver, rockOf } from './ground';
import { HeldAround, SameLand } from './Land';
import { KEY_WIDE, MapKey, UnderKey, useKeyOpen } from './MapKey';
import { cornersOf, MAP_KM } from './landView';
import { landAround, offeredHere, onScale, takesIn, widened, wordsOf } from './holders';
import { monthName } from './months';
import { AlreadyThere, Conditions, OnTheGround, Reach, Reserves, Sites } from './Access';
import {
  bidsFigure,
  heldSaid,
  offeredRows,
  priceFigure,
  siteSaid,
  surfaceSaid,
  wellsSaid,
  worthFigure,
  zonesSaid,
} from './glance';
import { linesNear } from './lines';
import { Changed, Sold } from './Nearby';
import { Overview, OverviewFacts, ShortDetails, type Part, type RowsOf } from './Overview';
import { firstYearOf, zonesCounted } from './firstYear';
import { ParcelMap, viewOf } from './ParcelMap';
import { UnderMap } from './UnderMap';
import { Value } from './Value';
import { Waiting } from '../home/sections';
import { papersOf, recordsOf, resultsSource, resultsUsed } from './papers';
import { newestPrice, ownOf, startsOf, workOut, type Typed } from './figures';
import { FiguresForm } from './FiguresForm';
import { valueSources } from './valueSources';
import { heldFact, wellsFact, zonesFact } from './rightsFacts';
import { RightsFacts, RightsGeology } from './RightsGeology';
import type { Shown } from './shown';
import {
  aroundSource,
  heldSource,
  groundSource,
  linesSource,
  noticeSource,
  priceSource,
  rightsOf,
  siteSource,
  tookSource,
  type Source,
  type SourceId,
} from './sources';
import { SourceMark, SourceView } from './SourceView';
import type { WellType } from '@grain/domain';
import { drawnFrom } from './chosen';
import { useAround } from './useAround';
import { useAsked, useGround } from './useGround';
import { useZoneWells } from './useZoneWells';
import { useTabView } from './useTabView';
import { wellsOnTheWay } from './way';
import {
  declineOf,
  lastMonth,
  settledOf,
  loadedText,
  nearestBox,
  nearestOf,
  wellsPage,
  type ZoneWells,
} from './wellsPage';
import { MixedWells, LooseWells, NearestWells, OnTheWay } from './WellTables';
import { DeclineChart, WellsFacts, WellsKey } from './WellsPage';

const monthOf = (price: MonthPrice | null) =>
  price &&
  `${monthName(price.month)}${price.keptFrom ? `, last read ${fullDay(price.keptFrom)}` : ''}`;
/** The parts built so far, in the board's order (F-552). */
const TABS: readonly Part[] = [
  'Overview',
  'Rights and geology',
  'Wells',
  'Land',
  'Access',
  'Value',
  'Documents',
];

/** The product chosen where the zone has wells of it, else the one with the most; null with neither. */
function typeOf({ wells }: ZoneWells, chosen: WellType | null): WellType | null {
  const of = (type: WellType) => wells.filter((w) => w.type === type).length;
  if (chosen && of(chosen) > 0) return chosen;
  return of('oil') + of('gas') === 0 ? null : of('gas') > of('oil') ? 'gas' : 'oil';
}

function Property({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
  );
}

/** What the notice says of the parcel: Stripe's Details, which folds. */
function Details({
  parcel,
  open,
  onSource,
}: {
  parcel: SaleParcel;
  open: SourceId | null;
  onSource: (id: SourceId) => void;
}) {
  const { rights, depths } = rightsOf(parcel);
  const area = areaText(parcel.land);
  return (
    <Folding title="Details">
      <dl className="parcel-properties">
        <Property name="Sale">{fullDay(parcel.saleDate)}</Property>
        {parcel.status !== null && (
          <>
            <Property name="Price">
              {parcel.dollarsPerHectare === null
                ? '– no price'
                : perHectare(Number(parcel.dollarsPerHectare))}
            </Property>
            {parcel.bonus !== null && (
              <Property name="Paid">C${dollars(Number(parcel.bonus))}</Property>
            )}
            {parcel.buyers !== null && (
              <Property name="Buyer">{companyName(parcel.buyers)}</Property>
            )}
          </>
        )}
        <Property name="Size">
          {parcel.hectares === null ? '– not given' : `${hectares(parcel.hectares)} ha`}
        </Property>
        {parcel.contractType !== null && (
          <Property name="Type">{named(parcel.contractType)}</Property>
        )}
        <Property name="Region">{regionName(regionOf(parcel))}</Property>
        <Property name="Land">{area ?? parcel.land}</Property>
        <Property name="Rights">{rights}</Property>
        {depths !== null && <Property name="Depths">{depths}</Property>}
        {parcel.reversionZones !== null && (
          <Property name="Reversion">
            <span title="Deeper rights reversion">{parcel.reversionZones}</span>
          </Property>
        )}
        <Property name="Source">
          <SourceMark id="notice" kind="notice" open={open} onOpen={onSource} about="Details" />
        </Property>
      </dl>
    </Folding>
  );
}

/**
 * One parcel's own page (F-550; since F-552 in parts, after the board "All the parts"): at the left what
 * it is, its map alone and who is near; at the right one part at a time. The map shows the one thing
 * picked there. A source slides in from the right edge: the part moves to the left, and the map leaves
 * by the left edge, until it is closed (the owner, 2026-12-30). The three are one strip that moves, so
 * the map is never loaded again.
 */
export function ParcelPage({
  parcel,
  notice,
  coming,
  noticeOf,
  near,
  ask,
  today,
  inFront,
  token,
  saved,
  onSave,
  onDates,
  onRetry,
}: {
  parcel: SaleParcel;
  /** Its sale's notice on the department's site, or null. */
  notice: string | null;
  /** Every parcel on offer, for the others on the same land. */
  coming: readonly SaleParcel[];
  noticeOf: (parcel: SaleParcel) => string | null;
  near: Surroundings;
  ask: AskAround;
  today: string;
  /** The page is on show, not the map workspace over it. */
  inFront: boolean;
  token: string | null;
  /** It is on My list. */
  saved: boolean;
  onSave: () => void;
  /** The dates of what only this page reads, for the menu's Data dates; null once it is left. */
  onDates: (dates: ParcelDates | null) => void;
  onRetry: () => void;
}) {
  const middle = useMemo(() => middleOf(parcel), [parcel]);
  // By the notice's words alone: the sale read again is not another parcel.
  const words = JSON.stringify(wordsOf(parcel));
  const counted = useMemo(() => zonesCounted(JSON.parse(words) as string[]), [words]);
  const around = useAround(ask, middle?.[0] ?? null, middle?.[1] ?? null, counted);
  const [tab, setTab] = useState<Part>('Overview');
  const box = useMemo(() => boxOf(parcel), [parcel]);
  const [rock, setRock] = useState(false);
  if ((tab === 'Rights and geology' || tab === 'Documents') && !rock) setRock(true);
  const ground = useGround(ask, box, rock);
  // The daily lists are asked for once Wells, or Documents, which says their dates, is first opened, by
  // the rule of useGround.ts.
  const [listed, setListed] = useState(false);
  if ((tab === 'Wells' || tab === 'Documents') && !listed) setListed(true);
  const [listsTry, setListsTry] = useState(0);
  const askLists = useCallback((signal: AbortSignal) => ask.lists(signal), [ask]);
  const lists = useAsked(listed ? askLists : null, listsTry);
  // What the notice's restrictions mean (F-555), asked for with the page when it has any.
  const [conditionsTry, setConditionsTry] = useState(0);
  const { saleDate, contractNo } = parcel;
  const askConditions = useCallback(
    (signal: AbortSignal) => ask.conditions({ saleDate, contractNo }, signal),
    [ask, saleDate, contractNo],
  );
  const restricted = parcel.restrictions !== null;
  const conditions = useAsked(restricted ? askConditions : null, conditionsTry);
  const meanings = conditions.phase === 'ready' ? conditions.answer : null;
  const [pricesTry, setPricesTry] = useState(0);
  const askPrices = useCallback((signal: AbortSignal) => ask.prices(signal), [ask]);
  const prices = useAsked(askPrices, pricesTry);
  const oilPrices = prices.phase === 'ready' && prices.answer !== 'none' ? prices.answer : null;
  /** The person's own figures for the value, once saved: kept while this parcel's page is open, nowhere else. */
  const [typed, setTyped] = useState<Typed>({});
  /** What stands in the fields while they are open, saved or not; kept while a source is read. */
  const [draft, setDraft] = useState<Typed | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  /** What is open over the page: the rows of a figure, or the notice at one of its entries. */
  const [over, setOver] = useState<
    { kind: RowsOf } | { kind: 'notice'; entry: string | null } | null
  >(null);
  const [source, setSource] = useState<SourceId | 'figures' | null>(null);
  /** What is still seen of a source, or of the figures, while it slides out. */
  const [leaving, setLeaving] = useState<Source | 'figures' | null>(null);
  /** The mark a source was opened from, which takes the focus back. */
  const opener = useRef<Element | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  /** The map lies across the page, and what is known scrolls under it (the owner, 2026-12-30). */
  const [wide, setWide] = useState(false);
  const isWide = useRef(false);
  const page = useRef<HTMLElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const widen = useCallback((next: boolean) => {
    moving(() => {
      isWide.current = next;
      flushSync(() => {
        setWide(next);
      });
      const scroller = page.current?.closest('.page');
      if (scroller) scroller.scrollTop = 0;
      // The arrows are now in another place.
      arrow.current?.focus({ preventScroll: true });
    });
  }, []);
  useEffect(() => {
    if (!wide || !inFront) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) widen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [wide, inFront, widen]);
  /** Under a map that stays, a part chosen is read from its top. */
  const toTop = () => {
    const scroller = page.current?.closest('.page');
    if (!wide || !scroller || !page.current) return;
    const place = page.current.querySelector('.parcel-place');
    const main = page.current.querySelector('.parcel-main');
    if (!place || !main) return;
    // How far the part's top lies under the map; above it, once scrolled.
    const under = main.getBoundingClientRect().top - place.getBoundingClientRect().bottom;
    scroller.scrollTop = Math.min(scroller.scrollTop, scroller.scrollTop + under);
  };
  const openSource = (id: SourceId | 'figures') => {
    if (source === id) {
      closeSource();
      return;
    }
    if (source === null) opener.current = document.activeElement;
    setSource(id);
  };
  // In one column the map is above the tables, out of sight: it comes back to show what was picked.
  useEffect(() => {
    if (shown && !isWide.current) map.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  /**
   * Another part, another map: what was picked in the one before goes. A source goes too, with the
   * focus left where it is: on a narrow screen it lies over the part, which would stay hidden.
   */
  const toPart = (next: Part) => {
    if (next !== tab) setShown(null);
    if (source !== null) {
      opener.current = null;
      closeSource();
    }
    setTab(next);
  };
  /** Opens a tab from a link that goes with it: its own button takes the focus. */
  const openTab = (next: Part) => {
    toPart(next);
    toTop();
    tabs.current?.querySelectorAll('button')[TABS.indexOf(next)]?.focus();
  };

  const ready = around.wells.phase === 'ready' ? around.wells : null;
  const list = around.sites;
  const layers = ground.layers.phase === 'ready' ? ground.layers.answer : null;
  const land = ground.held.phase === 'ready' ? ground.held.answer : null;
  const samples = ground.samples.phase === 'ready' ? ground.samples.answer : null;
  const column = useMemo(() => layers && columnOf(parcel, layers), [parcel, layers]);
  const rights = useMemo(
    () => column && rightsOver(parcel, column, land, ready),
    [parcel, column, land, ready],
  );
  const holdings = useMemo(
    () => land && holdingsOf(parcel, land, new Set((column?.zones ?? []).map((z) => z.zone))),
    [parcel, land, column],
  );
  const [keyOpen, setKeyOpen] = useKeyOpen();
  const [seen, setSeen] = useState<Point[] | null>(null);
  /** What the map opens on, where it cannot say what is in view. */
  const opens = useMemo(() => {
    const around = viewOf(parcel, null);
    return around && cornersOf(around);
  }, [parcel]);
  // Wells sets one zone's wells side by side (F-558-9): the one chosen, else the first.
  const [zoneChosen, setZoneChosen] = useState<number | null>(null);
  const [typeChosen, setTypeChosen] = useState<WellType | null>(null);
  const [wellsOpened, setWellsOpened] = useState(false);
  if (tab === 'Wells' && !wellsOpened) setWellsOpened(true);
  const every = middle !== null && ready !== null && allLoaded(middle, ready.answer);
  const comparing = useMemo(
    () =>
      wellsPage({
        ...{ placed: middle !== null, layers: ground.layers.phase, rights },
        ...{ state: around.wells, words: wordsOf(parcel), every },
      }),
    [middle, ground.layers.phase, rights, around.wells, parcel, every],
  );
  const zones = comparing.kind === 'zones' ? comparing.zones : [];
  const zone = zones.find((z) => z.zone === zoneChosen) ?? zones[0] ?? null;
  const nearest = useMemo(() => nearestOf(comparing, zone), [comparing, zone]);
  const settledOnly = Boolean(ready?.answer.near);
  // The same object while they are: what is kept of them, and the page's dates, follow it (F-575-R1-01).
  const toRead = useMemo(
    () =>
      zone ?? (nearest && { wells: settledOnly ? settledOf(nearest) : nearest.wells, play: null }),
    [zone, nearest, settledOnly],
  );
  const compared = useZoneWells(ask, wellsOpened, ready?.answer ?? null, toRead, {
    production: ready?.production ?? null,
    retry: around.retry,
  });
  const { loose } = comparing;
  // By themselves (F-576): a zone chosen asks for none of them again, and they are in nothing compared.
  const looseRead = useMemo(
    () => (loose.length === 0 ? null : { wells: loose, play: null }),
    [loose],
  );
  const closestMonths = ready?.production ?? null;
  const unsettled = useZoneWells(ask, wellsOpened, ready?.answer ?? null, looseRead, {
    // Of one load with the other table's, were the closest wells' not read (F-576-D1-01).
    production: closestMonths?.size
      ? closestMonths
      : compared.listed?.phase === 'ready'
        ? compared.listed.answer
        : null,
    retry: around.retry,
  });
  const looseMonths = unsettled.listed?.phase === 'ready' ? unsettled.listed.answer : null;
  const type = zone && typeOf(zone, typeChosen);
  const zoneMonths = compared.production?.phase === 'ready' ? compared.production.answer : null;
  const listedMonths = compared.listed?.phase === 'ready' ? compared.listed.answer : null;
  const playMonths = compared.play?.phase === 'ready' ? compared.play.answer : null;
  const found = ready?.answer ?? null;
  const decline = useMemo(() => {
    if (!zone || !type || !zoneMonths || !found) return null;
    const from = drawnFrom(zone.wells, found);
    const of = (wells: typeof from) => wells.filter((w) => w.type === type).length;
    const play = playMonths?.[type] ?? null;
    return declineOf(from, zoneMonths, type, play, of(zone.wells) - of(from));
  }, [zone, type, zoneMonths, playMonths, found]);
  const mixing = useMemo(() => new Set(comparing.mixed.map((m) => m.well.uwi)), [comparing]);
  const ofZone = useMemo(() => zone && new Set(zone.wells.map((w) => w.uwi)), [zone]);
  const loaded = loadedText(ready?.answer ?? null, every);
  const view = useTabView({
    tab,
    parcel,
    box,
    middle,
    ask,
    rights,
    coming,
    around: around.wells,
    closed: meanings?.closed ?? null,
    seen: seen ?? opens,
    compared: ofZone,
    mixed: mixing,
  });
  // Rights and geology and Wells have their key under the map.
  const keyOver = view.picture === 'land' || view.picture === 'access';
  const mapped = view.data.land.phase === 'ready' ? view.data.land.answer : null;
  const mapWhole = useMemo(() => {
    if (!box || !mapped?.area || mapped.truncated) return false;
    const [stretch, area] = [widened(box, MAP_KM), mapped.area];
    return (
      stretch.west >= area.west &&
      stretch.east <= area.east &&
      stretch.south >= area.south &&
      stretch.north <= area.north
    );
  }, [box, mapped]);
  const daily = lists.phase === 'ready' ? lists.answer : null;
  const way = useMemo(
    () => (middle && ready && daily ? wellsOnTheWay(middle, ready.answer, daily, today) : null),
    [middle, ready, daily, today],
  );
  const firstYear = useMemo(() => firstYearOf(parcel, around.wells), [parcel, around.wells]);
  const starts = useMemo(
    () => startsOf(parcel, firstYear, oilPrices),
    [parcel, firstYear, oilPrices],
  );
  const worked = useMemo(
    () => workOut(parcel, firstYear, starts, typed),
    [parcel, firstYear, starts, typed],
  );
  const measures = useMemo(() => (samples ? rockOf(parcel, samples) : []), [parcel, samples]);
  useEffect(() => {
    const days = ready ? [...new Set(ready.answer.dates.values())] : [];
    // Of the closest wells, and of those compared or listed on Wells.
    const last = lastMonth(
      new Map([...(ready?.production ?? []), ...(listedMonths ?? []), ...(looseMonths ?? [])]),
    );
    onDates({
      wells: days.map((d) => (d === null ? 'undated' : fullDay(d))),
      production: last === null ? null : monthName(last),
      sites: list.phase === 'ready' && list.found ? { fileDate: list.fileDate } : null,
      zones: column && layers ? layers.date : null,
      held: land?.loadedAt ? albertaDay(land.loadedAt) : null,
      rock: samples?.date ?? null,
      // The day both lists reach, as the home page's.
      lists: daily && {
        latest:
          daily.licencesTo === null || daily.rigsTo === null
            ? null
            : daily.licencesTo < daily.rigsTo
              ? daily.licencesTo
              : daily.rigsTo,
      },
      price: monthOf(newestPrice(oilPrices)),
    });
  }, [
    ready,
    listedMonths,
    looseMonths,
    list,
    column,
    layers,
    land,
    samples,
    daily,
    oilPrices,
    onDates,
  ]);
  useEffect(
    () => () => {
      onDates(null);
    },
    [onDates],
  );

  const sold = isSold(parcel);
  const shownId = shown?.id ?? null;
  const nothingNear = (
    <p className="home-warning">This parcel has no shape, so nothing near it can be found.</p>
  );
  const soldHere = useMemo(
    () => (near.phase === 'ready' ? soldNear(parcel, near.past) : []),
    [parcel, near],
  );
  const others = useMemo(() => offeredHere(parcel, coming), [parcel, coming]);
  // Worked out once Land is on show: it reads the rights of everything around.
  const onLand = tab === 'Land' || source === 'around' || source === 'took';
  const landNear = useMemo(
    () => (onLand && land ? landAround(parcel, land) : null),
    [onLand, parcel, land],
  );
  const onTook = onLand || tab === 'Value';
  const took = useMemo(() => {
    const offered = onTook ? onScale(wordsOf(parcel)) : null;
    return onTook ? soldHere.map(({ sold: p }) => takesIn(offered, onScale(wordsOf(p)))) : [];
  }, [onTook, parcel, soldHere]);
  const piped = view.data.pipes;
  const lines = useMemo(
    () =>
      piped.phase === 'ready' && piped.answer !== 'none' ? linesNear(parcel, piped.answer) : null,
    [parcel, piped],
  );
  const asked = view.data.ground;
  const landed = asked.phase === 'ready' && asked.answer !== 'none' ? asked.answer : null;
  const groundDay = landed && fullDay(albertaDay(landed.loadedAt));
  const sources: Partial<Record<SourceId, Source | null>> = {
    notice: noticeSource(parcel, notice, 'Rights'),
    restrictions: noticeSource(parcel, notice, 'Restrictions', meanings?.conditions ?? null),
    price: priceSource(soldHere),
    site: siteSource(around.sites),
    held: holdings && heldSource(holdings, land?.loadedAt ?? null),
    around: landNear && aroundSource(landNear, land?.loadedAt ?? null, today),
    took: tookSource(soldHere, took),
    lines: lines && linesSource(lines),
    ground: view.ground && landed && groundSource(view.ground, landed),
    ...valueSources(parcel, firstYear, oilPrices, worked),
    ...Object.fromEntries(
      others.map((p) => [`notice:${p.id}`, noticeSource(p, noticeOf(p), 'Rights')]),
    ),
    ...(near.phase === 'ready' &&
      Object.fromEntries(
        resultsUsed(parcel, soldHere).map(([day, used]) => [
          `results:${day}`,
          resultsSource(day, used, parcel, near.results.get(day) ?? null),
        ]),
      )),
  };
  const valueWaits =
    prices.phase === 'loading' ||
    (middle !== null &&
      (around.wells.phase === 'loading' || (ready !== null && ready.production === null)));
  const opened = source === null || source === 'figures' ? source : (sources[source] ?? null);
  const openId = opened !== null && source !== 'figures' ? source : null;
  const closeSource = () => {
    setLeaving(opened);
    setSource(null);
  };
  const show = (thing: Shown) => {
    // The focus stays on the row picked.
    opener.current = null;
    if (source !== null) closeSource();
    setShown((before) => (before?.id === thing.id ? null : thing));
  };
  useEffect(() => {
    if (leaving === null || opened !== null) return;
    if (opener.current instanceof HTMLElement) opener.current.focus();
    opener.current = null;
    let current = true;
    // Taken away once it has slid out; at once where nothing moves (the reduced-motion setting).
    const moved = [strip.current, strip.current?.querySelector('.parcel-source')];
    void Promise.allSettled(
      moved.flatMap((e) => e?.getAnimations().map((a) => a.finished) ?? []),
    ).then(() => {
      if (current) setLeaving(null);
    });
    return () => {
      current = false;
    };
  }, [leaving, opened]);
  const inView = opened ?? leaving;
  const onOffer = parcel.status === null && parcel.saleDate >= today;
  const title = (
    <>
      <h1 className="home-title">Parcel {parcel.contractNo}</h1>
      <span className={`tag ${onOffer ? 'tag-good' : 'tag-stop'}`}>
        {onOffer
          ? 'On offer'
          : parcel.status === null
            ? 'No result yet'
            : sold
              ? 'Sold'
              : named(parcel.status)}
      </span>
    </>
  );
  /** Said here only while the menu, which says it, is not in sight. */
  const review = <span className="tag tag-review home-review">Under review</span>;
  const arrows = middle && (
    <button
      ref={arrow}
      type="button"
      className="ib parcel-arrows"
      aria-label={wide ? 'Make the map smaller' : 'Make the map larger'}
      title={wide ? 'Smaller' : 'Larger'}
      onClick={() => {
        widen(!wide);
      }}
    >
      <Icon d={wide ? HOME_PATHS.shrink : HOME_PATHS.enlarge} />
    </button>
  );
  const back = (
    <a className="link" href="#home">
      {parcel.status === null ? 'Rankings' : 'Results'}
    </a>
  );
  const actions = (
    <div className="parcel-actions">
      {notice !== null && (
        <button
          type="button"
          className="button"
          aria-haspopup="dialog"
          onClick={() => {
            setOver({ kind: 'notice', entry: null });
          }}
        >
          Sale notice
        </button>
      )}
      <button
        type="button"
        className="button"
        aria-pressed={saved}
        title={saved ? 'Take it off My list' : 'Kept in this browser'}
        onClick={onSave}
      >
        {saved ? 'On My list' : 'Save to My list'}
      </button>
      {wide && arrows}
    </div>
  );
  const parts = (
    <div className="parcel-tabs">
      <div ref={tabs} className="line-tabs" role="group" aria-label="What to show">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === tab}
            onClick={() => {
              toPart(name);
              toTop();
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
  const picking = { shown: shownId, onShow: show };
  const mixedTable = comparing.mixed.length > 0 && (
    <MixedWells mixed={comparing.mixed} {...picking} />
  );
  const price = middle
    ? priceFigure(parcel, near, soldHere)
    : { answer: '– no shape to look around', detail: [] };
  const rows = {
    pay:
      sources.value?.kind === 'worked'
        ? payBox(worked, sources.value.how, (firstYear?.failed ?? 0) > 0)
        : null,
    price:
      near.phase === 'ready' && sources.price?.kind === 'worked'
        ? priceBox(parcel, soldHere, price, near.cut, sources.price.how)
        : null,
    held:
      holdings && sources.held?.kind === 'worked'
        ? heldBox(holdings, land?.loadedAt ?? null, sources.held.how)
        : null,
    wells: middle && wellsBox(around.wells),
    sites: middle && sitesBox(around.sites),
  };
  const shutBox = () => {
    setOver(null);
  };
  const offered = rights && offeredRows(rights);
  /** The rows behind a figure or a line; null while they are not known. */
  const rowsOf = (box: RowsOf): BoxOfRows | null => {
    if (box === 'nearest')
      return middle && nearest
        ? nearestBox(
            ...([middle, around.wells, nearest] as const),
            ...([compared.listed, compared.asked, compared.comparing] as const),
          )
        : null;
    if (box === 'rock') return rockBox(measures, samples?.date ?? null);
    if (box === 'depth') return rights && depthBox(rights, layers?.date ?? null);
    if (box === 'offered')
      return rights && offered && zoneWellsBox(around.wells, rights, offered, true);
    if (box.startsWith('zone:')) {
      const row = rights?.rows.filter((r) => `zone:${String(r.zone)}` === box) ?? [];
      return rights && zoneWellsBox(around.wells, rights, row, false);
    }
    const fold = /^zones:(\d+)-(\d+)$/.exec(box);
    if (fold) {
      const inside = rights?.rows.filter(
        (r) => r.zone >= Number(fold[1]) && r.zone <= Number(fold[2]),
      );
      return rights && zoneWellsBox(around.wells, rights, inside ?? [], false);
    }
    return rows[box as keyof typeof rows];
  };
  const overRows = over !== null && over.kind !== 'notice' ? rowsOf(over.kind) : null;
  const surfaceSays = surfaceWords(parcel, meanings?.conditions ?? null);
  const paper = useMemo(
    () => noticePage(parcel, notice, meanings?.conditions ?? null, rights),
    [parcel, notice, meanings, rights],
  );
  const behind = {
    notice: {
      title: paper.title,
      contractNo: parcel.contractNo,
      surface: surfaceSays,
      rights: rightsWords(parcel, rights),
    },
    onNotice: (entry: string) => {
      setOver({ kind: 'notice', entry });
    },
    onBox: (kind: RowsOf) => {
      setOver({ kind });
    },
  };
  const overview = tab === 'Overview' && (
    <OverviewFacts
      worth={worthFigure({
        worked,
        waits: valueWaits,
        own: Object.keys(typed).length > 0,
        partly: (firstYear?.failed ?? 0) > 0,
      })}
      price={price}
      pay={rows.pay}
      sold={rows.price}
      onBox={(kind) => {
        setOver({ kind });
      }}
      bids={bidsFigure(parcel, today)}
    />
  );
  const facts =
    tab === 'Rights and geology' ? (
      <RightsFacts
        zones={zonesFact(middle !== null, ground.layers.phase, rights, wordsOf(parcel))}
        held={heldFact(
          middle !== null,
          { layers: ground.layers.phase, held: ground.held.phase },
          holdings,
          rights,
        )}
        wells={wellsFact(middle !== null, ground.layers.phase, around.wells, rights)}
        rowsOf={rowsOf}
        {...behind}
      />
    ) : tab === 'Wells' ? (
      <WellsFacts
        {...{ page: comparing, zone, decline, type, loaded }}
        waits={compared.production?.phase === 'loading'}
      />
    ) : (
      overview
    );
  return (
    <article
      ref={page}
      className={`parcel${wide ? ' parcel-wide' : ''}${facts ? ' parcel-overview' : ''}`}
      aria-label={`Parcel ${parcel.contractNo}`}
    >
      {wide ? (
        <nav className="parcel-crumb" aria-label="Breadcrumb">
          {back}
          <Icon d="M6 3.5 10.5 8 6 12.5" size={12} />
          {title}
          {review}
          {actions}
        </nav>
      ) : (
        <>
          <header className="parcel-head">
            <div>
              <nav className="parcel-back" aria-label="Breadcrumb">
                {back}
              </nav>
              <div className="parcel-name">
                {title}
                {review}
              </div>
              <p>{areaText(parcel.land) ?? parcel.land}</p>
            </div>
            {actions}
          </header>
          {parts}
          {facts}
        </>
      )}
      <div className="parcel-window">
        <div ref={strip} className={`parcel-columns${opened ? ' parcel-aside' : ''}`}>
          <div className="parcel-side">
            <div ref={map} className="parcel-place">
              {middle && (
                <ParcelMap
                  token={token}
                  parcel={parcel}
                  shown={shown}
                  wide={wide}
                  arrows={wide ? null : arrows}
                  view={view.view}
                  beside={keyOver && keyOpen ? KEY_WIDE : 0}
                  onSeen={setSeen}
                  mapKey={
                    <MapKey
                      tab={view}
                      whole={mapWhole}
                      wells={around.wells}
                      open={keyOpen}
                      onOpen={setKeyOpen}
                      onRetry={around.retry}
                    />
                  }
                  onPress={(id) => {
                    const thing = view.find(id);
                    if (thing) show({ ...thing, still: true });
                  }}
                  onClear={() => {
                    setShown(null);
                  }}
                />
              )}
            </div>
            <div className="parcel-rest">
              {tab === 'Overview' ? (
                <>
                  {middle && <UnderKey tab={view} wells={around.wells} onRetry={around.retry} />}
                  <ShortDetails parcel={parcel} />
                </>
              ) : tab === 'Rights and geology' ? (
                middle && (
                  <UnderMap
                    tab={view}
                    row={rights?.rows.find((r) => r.zone === view.zone)}
                    tabled={rights !== null}
                  />
                )
              ) : tab === 'Wells' ? (
                <WellsKey
                  {...{ page: comparing, zone, loaded, every }}
                  cut={ready?.answer.truncated ?? false}
                  onZone={(next) => {
                    setZoneChosen(next);
                    setTypeChosen(null);
                    // What was picked is of the zone before.
                    if (next !== zone?.zone) setShown(null);
                  }}
                />
              ) : (
                <>
                  <Details parcel={parcel} open={openId} onSource={openSource} />
                  <Changed {...{ parcel, near, today, onRetry }} {...picking} />
                </>
              )}
            </div>
          </div>
          <div className="parcel-main">
            {wide && parts}
            {wide && facts}
            {tab === 'Documents' && (
              <Documents
                papers={papersOf({
                  ...{ parcel, others, near, prices },
                  placed: middle !== null,
                  sold: soldHere,
                })}
                records={
                  middle &&
                  recordsOf({
                    wells: around.wells,
                    sites: around.sites,
                    lists,
                    held: ground.held,
                    land: view.data.land,
                    pipes: view.data.pipes,
                    ground: asked,
                    seen: view.ground?.seen ?? null,
                    layers: ground.layers,
                    modelled: column !== null,
                    samples: ground.samples,
                    sampled: measures.length > 0,
                  })
                }
                today={today}
                cut={near.phase === 'ready' && near.cut}
                pdfOf={(id) => sources[id]?.href ?? null}
                onPart={openTab}
                open={openId}
                onSource={openSource}
                onRetry={() => {
                  const failed = (...all: readonly { phase: string }[]) =>
                    all.some((a) => a.phase === 'failed');
                  if (failed(near)) onRetry();
                  if (failed(prices)) setPricesTry((n) => n + 1);
                  if (failed(lists)) setListsTry((n) => n + 1);
                  if (failed(around.wells, around.sites) || (ready !== null && ready.failed > 0))
                    around.retry();
                  if (failed(ground.held, ground.layers, ground.samples)) ground.retry();
                  if (failed(view.data.land, view.data.pipes, view.data.ground)) view.data.retry();
                }}
              />
            )}
            {tab === 'Overview' && (
              <Overview
                surface={surfaceSaid(
                  parcel,
                  meanings?.conditions ?? null,
                  restricted && conditions.phase === 'loading',
                )}
                held={heldSaid(middle !== null, ground.held.phase, holdings, rights)}
                zones={zonesSaid(middle !== null, ground.layers.phase, rights, wordsOf(parcel))}
                wells={wellsSaid(middle !== null, around.wells)}
                sites={siteSaid(middle !== null, around.sites)}
                rows={rows}
                onPart={openTab}
                {...behind}
              >
                <Changed brief {...{ parcel, near, today, onRetry }} {...picking} />
              </Overview>
            )}
            {tab === 'Rights and geology' && (
              <>
                {!middle && nothingNear}
                <RightsGeology
                  parcel={parcel}
                  ground={ground}
                  column={column}
                  rights={rights}
                  holdings={holdings}
                  measures={measures}
                  zone={view.zone}
                  onZone={view.setZone}
                  rowsOf={rowsOf}
                  onRetry={ground.retry}
                  {...behind}
                />
              </>
            )}
            {tab === 'Wells' && (
              <>
                {comparing.kind === 'none' && comparing.failed && (
                  <Waiting
                    phase="failed"
                    onRetry={() => {
                      if (around.wells.phase === 'failed') around.retry();
                      if (ground.layers.phase === 'failed') ground.retry();
                    }}
                  />
                )}
                {zone && type && (
                  <DeclineChart
                    {...{ zone, type, compared, decline }}
                    from={ready?.answer.productionFrom ?? null}
                    onType={setTypeChosen}
                  />
                )}
                {middle ? (
                  <>
                    {!zone && mixedTable}
                    {nearest && (
                      <NearestWells
                        nearest={nearest}
                        production={compared.listed}
                        asked={compared.asked}
                        // With a chart over it that failed too, Try again stands there.
                        onRetry={
                          zone && compared.production?.phase === 'failed' ? null : compared.retry
                        }
                        {...picking}
                        onAll={() => {
                          setOver({ kind: 'nearest' });
                        }}
                      />
                    )}
                    {zone && mixedTable}
                    {loose.length > 0 && (
                      <LooseWells
                        wells={loose}
                        whole={every}
                        production={unsettled.listed}
                        asked={unsettled.asked}
                        onRetry={unsettled.retry}
                        {...picking}
                      />
                    )}
                    <OnTheWay
                      wells={around.wells}
                      lists={lists}
                      way={way}
                      onRetry={() => {
                        if (around.wells.phase === 'failed') around.retry();
                        if (lists.phase === 'failed') setListsTry((n) => n + 1);
                      }}
                    />
                  </>
                ) : (
                  nothingNear
                )}
              </>
            )}
            {tab === 'Land' &&
              (middle ? (
                <>
                  <HeldAround
                    phase={ground.held.phase}
                    around={landNear}
                    named={view.named}
                    today={today}
                    source={
                      <SourceMark
                        id="around"
                        kind="worked"
                        open={openId}
                        onOpen={openSource}
                        about="Who holds the land around it"
                        name="How they are found"
                      />
                    }
                    {...picking}
                    onRetry={ground.retry}
                  />
                  <Sold
                    sold={soldHere}
                    today={today}
                    near={near}
                    took={took}
                    source={
                      <SourceMark
                        id="took"
                        kind="worked"
                        open={openId}
                        onOpen={openSource}
                        about="Same zones"
                        name="How the zones are read"
                      />
                    }
                    {...picking}
                    onRetry={onRetry}
                  />
                  <SameLand
                    parcel={parcel}
                    others={others}
                    named={view.named}
                    phase={ground.held.phase}
                    holdings={holdings}
                    today={today}
                    open={openId}
                    onSource={openSource}
                    {...picking}
                    onRetry={ground.retry}
                  />
                </>
              ) : (
                nothingNear
              ))}
            {tab === 'Access' && (
              <>
                <Reach
                  parcel={parcel}
                  conditions={conditions}
                  ground={{ phase: middle ? asked.phase : 'ready', near: view.ground }}
                  lines={{ phase: middle ? piped.phase : 'ready', near: lines }}
                />
                <Conditions
                  parcel={parcel}
                  state={conditions}
                  onRetry={() => {
                    setConditionsTry((n) => n + 1);
                  }}
                  source={
                    <SourceMark
                      id="restrictions"
                      kind="notice"
                      open={openId}
                      onOpen={openSource}
                      about="What the notice says about the surface"
                    />
                  }
                />
                {middle ? (
                  <>
                    <OnTheGround
                      phase={asked.phase}
                      near={view.ground}
                      loaded={groundDay}
                      source={
                        <SourceMark
                          id="ground"
                          kind="worked"
                          open={openId}
                          onOpen={openSource}
                          about="Roads and cleared sites"
                          name="How they are found"
                        />
                      }
                      {...picking}
                      onRetry={view.data.retry}
                    />
                    <Reserves
                      phase={asked.phase}
                      near={view.ground}
                      loaded={groundDay}
                      {...picking}
                      onRetry={view.data.retry}
                    />
                    <AlreadyThere
                      phase={piped.phase}
                      lines={lines}
                      source={
                        <SourceMark
                          id="lines"
                          kind="worked"
                          open={openId}
                          onOpen={openSource}
                          about="Nearest pipelines"
                          name="How they are found"
                        />
                      }
                      shown={shownId}
                      onShow={(line) => {
                        // The line itself is drawn with the others.
                        view.setPiped(true);
                        show(line);
                      }}
                      onRetry={view.data.retry}
                    />
                    <Sites
                      state={around.sites}
                      source={
                        <SourceMark
                          id="site"
                          kind="worked"
                          open={openId}
                          onOpen={openSource}
                          about="Plants and batteries nearby"
                          name="How it was counted"
                        />
                      }
                      {...picking}
                      onRetry={around.retry}
                    />
                  </>
                ) : (
                  nothingNear
                )}
              </>
            )}
            {tab === 'Value' && (
              <Value
                parcel={parcel}
                placed={middle !== null}
                waiting={valueWaits}
                worked={worked}
                typed={typed}
                editing={source === 'figures'}
                onEdit={() => {
                  if (source !== 'figures') setDraft((before) => before ?? typed);
                  openSource('figures');
                }}
                onPutBack={() => {
                  setTyped({});
                  setDraft((before) => before && {});
                }}
                wells={around.wells}
                first={firstYear}
                prices={prices}
                sold={soldHere}
                took={took}
                open={openId}
                sources={sources}
                onSource={openSource}
                onRetry={() => {
                  if (around.wells.phase === 'failed' || firstYear?.failed) around.retry();
                  if (prices.phase === 'failed') setPricesTry((n) => n + 1);
                }}
              />
            )}
          </div>
          {inView && (
            <div className="parcel-source">
              {inView === 'figures' ? (
                <FiguresForm
                  {...{ parcel, first: firstYear, starts, worked }}
                  draft={draft ?? typed}
                  onDraft={setDraft}
                  onSave={() => {
                    setTyped(ownOf(draft ?? typed, starts));
                    setDraft(null);
                    closeSource();
                  }}
                  onClose={() => {
                    setDraft(null);
                    closeSource();
                  }}
                />
              ) : (
                <SourceView source={inView} onClose={closeSource} />
              )}
            </div>
          )}
        </div>
      </div>
      {inFront && over?.kind === 'notice' && (
        <NoticeBox
          page={paper}
          start={
            over.entry?.startsWith('surface') ? (surfaceSays?.entry ?? over.entry) : over.entry
          }
          onClose={shutBox}
        />
      )}
      {inFront && overRows && <RowsBox rows={overRows} onClose={shutBox} />}
    </article>
  );
}
