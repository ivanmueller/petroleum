// What stands behind a parcel's page (F-552-9; the board "7. Documents"): the documents it reads, each
// opening the words or figures used, and the lists and models, which have no page to read, by the part
// they are used on and with their age (F-557-8). Only what backs up this parcel is listed. A date not known says why, and is never made up: when a notice came
// out, and the pages of it that were used, are not kept by the load, so the sale's day stands there.

import type { OilPrices } from '../api/prices';
import type { DailyLists } from '../api/lists';
import type { OnGround } from '../api/onGround';
import type { NearPipes } from '../api/pipelines';
import type { GroundLayers, HeldLand, LandMap, RockSamples } from '../api/ground';
import type { SaleParcel } from '../api/landSales';
import { albertaDay, count, daysUntil, fullDay, hectares, isSold, named } from '../home/model';
import { NEAR_KM, perHectare } from '../home/nearby';
import type { Surroundings } from '../home/useNearby';
import { isDuvernay, newestPrice } from './figures';
import { monthName } from './months';
import { seenText } from './onGround';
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
  /** This parcel's own notice: what the bid is made on. */
  own?: true;
  /** The sale's day, said to be that; the document's own; or the month it is for. */
  date: string;
  from: 'Province' | 'Company';
  /** What is used of it, with its pages where they are known. */
  used: string;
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
  /** The part of the page it is used on. */
  on: (typeof PARTS)[number];
  upTo: string;
  /** The day its age counts from: the oldest, where it has several; null when none is known. */
  day: string | null;
}
/** The parts that records are used on, in the order of the page's tabs. */
export const PARTS = ['Rights and geology', 'Wells', 'Land', 'Access'] as const;

/** How long ago a day was, as a person would say it. */
export function ageText(day: string, today: string): string {
  const days = daysUntil(today, day);
  if (days <= 0) return 'Today';
  if (days <= 60) return count(days, 'day');
  if (days <= 730) return count(Math.floor(days / 30.44), 'month');
  return count(Math.floor(days / 365.25), 'year');
}
/** The last day of '2026-10'. */
const monthEnd = (month: string) => {
  const [year = 0, of = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, of, 0)).toISOString().slice(0, 10);
};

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
  const notice = (day: string, used: string, source: SourceId): Paper => ({
    ...{ kind: 'notice', name: 'Sale notice', date: `Sale ${fullDay(day)}`, from: 'Province' },
    ...{ used, source },
  });
  const elsewhere = new Map(
    others.filter((p) => p.saleDate !== parcel.saleDate).map((p) => [p.saleDate, p.id]),
  );
  const results = (date: string, used: string, source: SourceId | null): Paper => ({
    ...{ kind: 'results', name: 'Sale results', date, from: 'Province', used, source },
  });
  const oil = prices.phase === 'ready' && prices.answer !== 'none' ? prices.answer : null;
  const newest = newestPrice(oil);
  const { well, running, land } = DUVERNAY_FIGURES;
  const pages = [...new Set([well, running, land].map((f) => f.slide.page))].sort((a, b) => a - b);
  return [
    {
      ...notice(
        parcel.saleDate,
        elsewhere.size < others.length
          ? 'Its zones, limits, and others on the same land'
          : 'Its zones, depths and limits',
        'notice',
      ),
      own: true,
    },
    ...[...elsewhere].map(([day, id]) =>
      notice(day, 'Other parcels on the same land', `notice:${id}`),
    ),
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
      used: 'The oil price and the royalty',
      source: newest ? 'oilprice' : null,
    },
    ...(isDuvernay(parcel)
      ? ([
          {
            kind: 'slides',
            name: 'Teine slides',
            from: 'Company',
            date: deckDay(well.slide.deck),
            used: `Costs and land for each well, pages ${pages.join(' and ')}`,
            source: 'slides',
          },
          {
            kind: 'slides',
            name: `${BESIDE.company} slides`,
            from: 'Company',
            date: deckDay(BESIDE.slide.deck),
            used: `Set beside the value, page ${String(BESIDE.slide.page)}`,
            source: 'beside',
          },
        ] satisfies Paper[])
      : []),
    ...(near.phase === 'ready'
      ? resultsUsed(parcel, sold).map(([day, used]) => {
          const beside = used.filter((p) => p.id !== parcel.id).length;
          const nearby = `${count(beside, 'parcel')} sold nearby`;
          return results(
            `Sale ${fullDay(day)}`,
            beside === used.length
              ? nearby
              : beside === 0
                ? 'Its own result'
                : `Its own result, and ${nearby}`,
            `results:${day}`,
          );
        })
      : placed || parcel.status !== null
        ? [results(near.phase === 'loading' ? WAITING : FAILED, 'Past prices nearby', null)]
        : []),
  ];
}

/** What a date reads while its answer is asked for, or when it did not come. */
function dated<T>(asked: Asked<T>, day: (answer: T) => string): string {
  if (asked.phase === 'ready') return day(asked.answer);
  return asked.phase === 'loading' ? WAITING : FAILED;
}
/** The day in an answer, once there is one. */
const dayIn = <T>(asked: Asked<T>, day: (answer: T) => string | null) =>
  asked.phase === 'ready' ? day(asked.answer) : null;
const loadedDay = (at: string | null) => (at === null ? null : albertaDay(at));
const dayOr = (day: string | null, none = UNDATED) => (day === null ? none : fullDay(day));
const loaded = (at: string | null) => (at === null ? NONE : `Loaded ${fullDay(albertaDay(at))}`);

export interface RecordsRead {
  ground: Asked<OnGround | 'none'>;
  /** The days of the pictures the parcel lies in; null when there is none. */
  seen: { from: string; to: string } | null;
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
  // The last month of each well's production: they can differ, and one can be unknown.
  const ends =
    wells.phase === 'ready' && wells.production
      ? [...wells.production.values()].map((a) => a.source.lastMonth)
      : [];
  const months = ends.flatMap((m) => m ?? []).sort();
  const [firstEnd] = months;
  const lastEnd = months.at(-1);
  const allKnown = months.length === ends.length;
  return [
    {
      name: 'Zone model',
      from: 'Survey',
      on: 'Rights and geology',
      upTo: dated(read.layers, (a) => (read.modelled ? dayOr(a.date) : '– not modelled here')),
      day: dayIn(read.layers, (a) => (read.modelled ? a.date : null)),
    },
    ...(read.samples.phase === 'ready' && !read.sampled
      ? []
      : [
          {
            name: 'Rock samples',
            from: 'Survey',
            on: 'Rights and geology',
            upTo: dated(read.samples, (a) => dayOr(a.date)),
            day: dayIn(read.samples, (a) => a.date),
          } as const,
        ]),
    {
      name: 'Well list',
      from: 'Regulator',
      on: 'Wells',
      upTo:
        wells.phase !== 'ready'
          ? wells.phase === 'loading'
            ? WAITING
            : FAILED
          : wellDays.length === 0
            ? NONE
            : wellDays.map((d) => dayOr(d)).join(', '),
      day: wellDays.includes(null) ? null : ([...wellDays].sort()[0] ?? null),
    },
    // With no producing well near, none was read.
    ...(wells.phase === 'ready' && wells.wells.length === 0
      ? []
      : [
          {
            name: 'Monthly production',
            from: 'Regulator',
            on: 'Wells',
            upTo:
              firstEnd !== undefined && lastEnd !== undefined
                ? `${firstEnd === lastEnd ? '' : `${monthName(firstEnd)} to `}${monthName(lastEnd)}${
                    wells.phase === 'ready' && wells.failed > 0
                      ? ', not of every well'
                      : allKnown
                        ? ''
                        : ', some undated'
                  }`
                : wells.phase === 'loading' || (wells.phase === 'ready' && !wells.production)
                  ? WAITING
                  : wells.phase === 'failed' || wells.failed > 0
                    ? FAILED
                    : NONE,
            day: firstEnd === undefined || !allKnown ? null : monthEnd(firstEnd),
            // A month read from some of the wells is not all of them.
            partly: wells.phase === 'ready' && wells.failed > 0,
          } as const,
        ]),
    {
      name: 'New licences',
      preliminary: true,
      from: 'Regulator',
      on: 'Wells',
      upTo: dated(read.lists, (a) => dayOr(a.licencesTo, NONE)),
      day: dayIn(read.lists, (a) => a.licencesTo),
    },
    {
      name: 'Drilling list',
      preliminary: true,
      from: 'Regulator',
      on: 'Wells',
      upTo: dated(read.lists, (a) => dayOr(a.rigsTo, NONE)),
      day: dayIn(read.lists, (a) => a.rigsTo),
    },
    {
      name: 'Crown agreements',
      from: 'Province',
      on: 'Land',
      upTo: dated(read.held, (a) => loaded(a.loadedAt)),
      day: dayIn(read.held, (a) => loadedDay(a.loadedAt)),
    },
    {
      name: 'Private land',
      from: 'Province',
      on: 'Land',
      upTo: dated(read.land, (a) => loaded(a.notCrownAt)),
      day: dayIn(read.land, (a) => loadedDay(a.notCrownAt)),
    },
    {
      name: 'Pipelines',
      from: 'Regulator',
      on: 'Access',
      upTo: dated(read.pipes, (a) => (a === 'none' ? NONE : dayOr(a.fileDate))),
      day: dayIn(read.pipes, (a) => (a === 'none' ? null : a.fileDate)),
    },
    {
      name: 'Oil and gas sites',
      from: 'Regulator',
      on: 'Access',
      upTo:
        sites.phase !== 'ready'
          ? sites.phase === 'loading'
            ? WAITING
            : FAILED
          : sites.found === null
            ? NONE
            : dayOr(sites.fileDate),
      day: sites.phase === 'ready' && sites.found !== null ? sites.fileDate : null,
    },
    {
      name: 'Picture of the ground',
      from: 'Satellite',
      on: 'Access',
      upTo: dated(read.ground, (a) =>
        a === 'none' ? NONE : read.seen ? seenText(read.seen) : '– none clear here',
      ),
      day: dayIn(read.ground, (a) => (a === 'none' ? null : (read.seen?.from ?? null))),
    },
    {
      name: 'Alberta’s roads and reserves',
      from: 'Province',
      on: 'Access',
      upTo: dated(read.ground, (a) => (a === 'none' ? NONE : loaded(a.loadedAt))),
      day: dayIn(read.ground, (a) => (a === 'none' ? null : loadedDay(a.loadedAt))),
    },
    {
      name: 'Close-up picture',
      from: 'Satellite',
      on: 'Access',
      upTo: '– date not given',
      day: null,
    },
  ];
}

/** Something listed could not be loaded, and can be asked for again. */
export const anyFailed = (papers: readonly Paper[], records: readonly Records[]) =>
  papers.some((p) => p.date === FAILED) || records.some((r) => r.upTo === FAILED || r.partly);
