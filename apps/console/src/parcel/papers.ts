// What stands behind a parcel's page (F-552-9; the board "7. Documents"): the documents it reads, each
// opening the words or figures used, and the lists and models, which have no page to read. Only what
// backs up this parcel is listed. A date not known says why, and is never made up: when a notice came
// out, and the pages of it that were used, are not kept by the load, so the sale's day stands there.

import type { OilPrices } from '../api/prices';
import type { DailyLists } from '../api/lists';
import type { OnGround } from '../api/onGround';
import type { NearPipes } from '../api/pipelines';
import type { GroundLayers, HeldLand, LandMap, RockSamples } from '../api/ground';
import type { SaleParcel } from '../api/landSales';
import { albertaDay, count, fullDay, hectares, isSold, named } from '../home/model';
import { NEAR_KM, perHectare } from '../home/nearby';
import type { Surroundings } from '../home/useNearby';
import { isDuvernay, newestPrice } from './figures';
import { monthName } from './months';
import { BESIDE, DUVERNAY_FIGURES } from './slides';
import type { SoldNear, Source, SourceId } from './sources';
import type { SitesState, WellsState } from './useAround';
import type { Asked } from './useGround';

const WAITING = '…';
const FAILED = '– could not be loaded';
const NONE = '– none loaded';
const UNDATED = '– undated';

export interface Paper {
  kind: 'notice' | 'results' | 'price' | 'slides';
  name: string;
  /** The sale's day, the document's own, or the month it is for. */
  date: string;
  from: 'Province' | 'Company';
  /** Null when they are not kept. */
  pages: string | null;
  backs: string;
  /** What a press opens; null while there is nothing to open. */
  source: SourceId | null;
}
export interface Records {
  /** Some of it could not be loaded, though it has a date. */
  partly?: boolean;
  name: string;
  /** The regulator's own word for it. */
  preliminary?: true;
  from: 'Province' | 'Regulator' | 'Survey' | 'Satellite';
  upTo: string;
  backs: string;
}

/** The parcels whose results were used, sale by sale, the newest first; this parcel's own among them. */
export function resultsUsed(parcel: SaleParcel, sold: SoldNear) {
  const sales = new Map<string, SaleParcel[]>();
  for (const p of [...(parcel.status === null ? [] : [parcel]), ...sold.map((s) => s.sold)])
    sales.set(p.saleDate, [...(sales.get(p.saleDate) ?? []), p]);
  return [...sales].sort(([a], [b]) => b.localeCompare(a));
}

/** What one sale's results say of the parcels used from it. */
export function resultsSource(
  day: string,
  used: readonly SaleParcel[],
  own: SaleParcel,
  href: string | null,
): Source {
  const near = used.filter((p) => p.id !== own.id).length;
  return {
    kind: 'notice',
    title: `Sale results, ${fullDay(day)}`,
    under: 'The results as loaded',
    href,
    lines: used.map((p) => ({
      name: p.contractNo,
      words: [
        !isSold(p) && p.status !== null
          ? named(p.status)
          : p.dollarsPerHectare === null
            ? '– no price given'
            : perHectare(Number(p.dollarsPerHectare)),
        ...(p.buyers === null ? [] : [p.buyers]),
        ...(p.hectares === null ? [] : [`${hectares(p.hectares)} ha`]),
      ],
      marked: false,
    })),
    took: [
      ...(near < used.length ? [{ name: 'This parcel', value: 'Its result' }] : []),
      ...(near === 0
        ? []
        : [{ name: `Sold within ${String(NEAR_KM)} km`, value: count(near, 'parcel') }]),
    ],
  };
}

/** The slides' day as every other is written: `January 5, 2026` as `Jan 5, 2026`. */
const deckDay = (deck: string) => deck.replace(/^Slides of ([A-Z][a-z]{2})[a-z]*/, '$1');

export function papersOf({
  parcel,
  others,
  near,
  placed,
  sold,
  prices,
}: {
  parcel: SaleParcel;
  /** The others on offer on the same land. */
  others: readonly SaleParcel[];
  near: Surroundings;
  placed: boolean;
  sold: SoldNear;
  prices: Asked<OilPrices | 'none'>;
}): Paper[] {
  const notice = (day: string, backs: string, source: SourceId): Paper => ({
    ...{ kind: 'notice', name: 'Sale notice', date: fullDay(day), from: 'Province', pages: null },
    ...{ backs, source },
  });
  const elsewhere = new Map(
    others.filter((p) => p.saleDate !== parcel.saleDate).map((p) => [p.saleDate, p.id]),
  );
  const results = (date: string, backs: string, source: SourceId | null): Paper => ({
    ...{ kind: 'results', name: 'Sale results', date, from: 'Province', pages: null },
    ...{ backs, source },
  });
  const nearby = 'Sold nearby, past price';
  const oil = prices.phase === 'ready' && prices.answer !== 'none' ? prices.answer : null;
  const newest = newestPrice(oil);
  const { well, running, land } = DUVERNAY_FIGURES;
  const pages = [...new Set([well, running, land].map((f) => f.slide.page))].sort((a, b) => a - b);
  return [
    notice(
      parcel.saleDate,
      elsewhere.size < others.length ? 'Rights, restrictions, same land' : 'Rights, restrictions',
      'notice',
    ),
    ...[...elsewhere].map(([day, id]) => notice(day, 'Same land', `notice:${id}`)),
    ...(near.phase === 'ready'
      ? resultsUsed(parcel, sold).map(([day, used]) => {
          const own = used.some((p) => p.id === parcel.id);
          return results(
            fullDay(day),
            !own
              ? nearby
              : used.length > 1
                ? `Its own result, ${nearby.toLowerCase()}`
                : 'Its own result',
            `results:${day}`,
          );
        })
      : placed || parcel.status !== null
        ? [results(near.phase === 'loading' ? WAITING : FAILED, nearby, null)]
        : []),
    {
      kind: 'price',
      name: 'Oil par price',
      from: 'Province',
      date: newest
        ? `${monthName(newest.month)}${newest.keptFrom ? `, read ${fullDay(newest.keptFrom)}` : ''}`
        : prices.phase === 'loading'
          ? WAITING
          : prices.phase === 'failed'
            ? FAILED
            : NONE,
      pages: null,
      backs: 'Oil price, royalty',
      source: newest ? 'oilprice' : null,
    },
    ...(isDuvernay(parcel)
      ? ([
          {
            kind: 'slides',
            name: 'Teine slides',
            from: 'Company',
            date: deckDay(well.slide.deck),
            pages: pages.join(', '),
            backs: 'Costs, wells that fit',
            source: 'slides',
          },
          {
            kind: 'slides',
            name: `${BESIDE.company} slides`,
            from: 'Company',
            date: deckDay(BESIDE.slide.deck),
            pages: String(BESIDE.slide.page),
            backs: 'Set beside the value',
            source: 'beside',
          },
        ] satisfies Paper[])
      : []),
  ];
}

/** What a date reads while its answer is asked for, or when it did not come. */
function dated<T>(asked: Asked<T>, day: (answer: T) => string): string {
  if (asked.phase === 'ready') return day(asked.answer);
  return asked.phase === 'loading' ? WAITING : FAILED;
}
const dayOr = (day: string | null, none = UNDATED) => (day === null ? none : fullDay(day));
const loaded = (at: string | null) => (at === null ? NONE : `Loaded ${fullDay(albertaDay(at))}`);

export interface RecordsRead {
  ground: Asked<OnGround | 'none'>;
  /** The days of the pictures the parcel lies in, as the page says them; null when there is none. */
  seen: string | null;
  wells: WellsState;
  sites: SitesState;
  lists: Asked<DailyLists>;
  held: Asked<HeldLand>;
  land: Asked<LandMap>;
  pipes: Asked<NearPipes | 'none'>;
  layers: Asked<GroundLayers>;
  /** The Survey's model has the land under this parcel. */
  modelled: boolean;
  samples: Asked<RockSamples>;
  /** A rock sample near enough to say something of it. */
  sampled: boolean;
}

export function recordsOf(read: RecordsRead): Records[] {
  const { wells, sites } = read;
  const wellDays = wells.phase === 'ready' ? [...new Set(wells.answer.dates.values())] : [];
  const months =
    wells.phase === 'ready' && wells.production
      ? [...wells.production.values()].flatMap((a) => a.source.lastMonth ?? []).sort()
      : [];
  const lastMonth = months.at(-1);
  return [
    {
      name: 'Well list',
      from: 'Regulator',
      upTo:
        wells.phase !== 'ready'
          ? wells.phase === 'loading'
            ? WAITING
            : FAILED
          : wellDays.length === 0
            ? NONE
            : wellDays.map((d) => dayOr(d)).join(', '),
      backs: 'Wells nearby, wellheads',
    },
    // With no producing well near, none was read.
    ...(wells.phase === 'ready' && wells.wells.length === 0
      ? []
      : [
          {
            name: 'Monthly production',
            from: 'Regulator',
            upTo:
              lastMonth !== undefined
                ? `${monthName(lastMonth)}${wells.phase === 'ready' && wells.failed > 0 ? ', not of every well' : ''}`
                : wells.phase === 'loading' || (wells.phase === 'ready' && !wells.production)
                  ? WAITING
                  : wells.phase === 'failed' || wells.failed > 0
                    ? FAILED
                    : NONE,
            // A month read from some of the wells is not all of them.
            partly: wells.phase === 'ready' && wells.failed > 0,
            backs: 'Rates, first-year oil',
          } as const,
        ]),
    {
      name: 'New licences',
      preliminary: true,
      from: 'Regulator',
      upTo: dated(read.lists, (a) => dayOr(a.licencesTo, NONE)),
      backs: 'Wells on the way',
    },
    {
      name: 'Drilling list',
      preliminary: true,
      from: 'Regulator',
      upTo: dated(read.lists, (a) => dayOr(a.rigsTo, NONE)),
      backs: 'Rigs',
    },
    {
      name: 'Crown agreements',
      from: 'Province',
      upTo: dated(read.held, (a) => loaded(a.loadedAt)),
      backs: 'Who holds the land',
    },
    {
      name: 'Private land',
      from: 'Province',
      upTo: dated(read.land, (a) => loaded(a.notCrownAt)),
      backs: 'The map on Land',
    },
    {
      name: 'Pipelines',
      from: 'Regulator',
      upTo: dated(read.pipes, (a) => (a === 'none' ? NONE : dayOr(a.fileDate))),
      backs: 'Nearest pipelines',
    },
    {
      name: 'Oil and gas sites',
      from: 'Regulator',
      upTo:
        sites.phase !== 'ready'
          ? sites.phase === 'loading'
            ? WAITING
            : FAILED
          : sites.found === null
            ? NONE
            : dayOr(sites.fileDate),
      backs: 'Producing sites nearby',
    },
    {
      name: 'Zone model',
      from: 'Survey',
      upTo: dated(read.layers, (a) => (read.modelled ? dayOr(a.date) : '– not modelled here')),
      backs: 'Zones and depths',
    },
    ...(read.samples.phase === 'ready' && !read.sampled
      ? []
      : [
          {
            name: 'Rock samples',
            from: 'Survey',
            upTo: dated(read.samples, (a) => dayOr(a.date)),
            backs: 'Duvernay rock',
          } as const,
        ]),
    {
      name: 'Picture of the ground',
      from: 'Satellite',
      upTo: dated(read.ground, (a) => (a === 'none' ? NONE : (read.seen ?? '– none clear here'))),
      backs: 'Cleared sites, new roads',
    },
    {
      name: 'Alberta’s roads and reserves',
      from: 'Province',
      upTo: dated(read.ground, (a) => (a === 'none' ? NONE : loaded(a.loadedAt))),
      backs: 'Roads, First Nations reserves',
    },
    {
      name: 'Close-up picture',
      from: 'Satellite',
      upTo: '– date not given',
      backs: 'The map on Access',
    },
  ];
}

/** Something listed could not be loaded, and can be asked for again. */
export const anyFailed = (papers: readonly Paper[], records: readonly Records[]) =>
  papers.some((p) => p.date === FAILED) || records.some((r) => r.upTo === FAILED || r.partly);
