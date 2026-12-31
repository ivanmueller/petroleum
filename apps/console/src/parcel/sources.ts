// Where each thing said on a parcel's page comes from (F-552), as the source opened at the left shows
// it. Two kinds: the sale's notice, in its words as loaded, the ones used marked; and a figure worked
// out, with its steps and the rows behind it. Nothing here is a record of its own, and nothing is said
// to be on a page of the notice: the loader does not keep the page.

import type { Condition } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import type { OnGround } from '../api/onGround';
import { GROUND_KM } from '@grain/domain';
import { albertaDay, count, fullDay, hectares, named, shortDay } from '../home/model';
import { areaText, companyName, zoneText } from '../home/names';
import { dollars, median, NEAR_KM, PAST_YEARS, perHectare } from '../home/nearby';
import { latestRate, MIDDLE_OF, PRODUCTS, shortUwi, SITE_KINDS, TYPE_NAMES } from './around';
import type { NearWell, soldNear, WellType } from './around';
import { monthName } from './months';
import { landText } from './conditions';
import {
  companiesOf,
  SAMPLES_KM,
  type Holding,
  type RockMeasure,
  type Rights,
  type Spread,
} from './ground';
import { LAND_KM, runsOut, TOUCHING_KM, type LandAround } from './holders';
import { MAP_KM } from './landView';
import { lineAway, type LinesNear } from './lines';
import { seenText, type GroundNear } from './onGround';
import type { SitesState, WellsState } from './useAround';
import type { DailyLists } from '../api/lists';
import { STAGES, type WayWell } from './way';
import { WELLS_ASKED } from './useAround';

export type SourceId =
  | 'notice'
  | 'restrictions'
  | 'rate'
  | 'price'
  | 'site'
  | 'offered'
  | 'depth'
  | 'held'
  | 'rock'
  | 'way'
  | 'around'
  | 'took'
  | 'lines'
  | 'ground'
  /** What the value is worked out from (valueSources.ts). */
  | 'value'
  | 'first'
  | 'oilprice'
  | 'royalty'
  | 'spacing'
  | 'wellcost'
  | 'running'
  | 'beside'
  /** Every page used of the company's slides the value starts from. */
  | 'slides'
  /** One past sale's results, by its day (papers.ts). */
  | `results:${string}`
  /** Another parcel's own words in its notice. */
  | `notice:${string}`;

export type Source =
  | {
      kind: 'notice';
      title: string;
      /** What stands under the title when it is not a sale's notice. */
      under?: string;
      /** The notice itself, on the department's site. */
      href: string | null;
      /** What the notice prints of the parcel, in its order; the marked ones are what was used. */
      lines: { name: string; words: readonly string[]; marked: boolean }[];
      took: { name: string; value: string }[];
      /** What to bear in mind of it. */
      note?: string;
    }
  | {
      kind: 'worked';
      title: string;
      /** The document the figure is printed in. */
      href?: string;
      steps: { name: string; how?: string; value: string }[];
      rows: { of: number; head: readonly string[]; list: string[][] } | null;
      how: string;
    };

const ROWS = 5;
const RIGHTS = 'PETROLEUM AND NATURAL GAS ';

/** The rights and depths of a parcel in a few words. */
export function rightsOf(parcel: SaleParcel): { rights: string; depths: string | null } {
  const { zone } = parcel;
  if (zone === null)
    return { rights: parcel.tractRights?.length ? 'By tract' : '– not given', depths: null };
  const depths = zoneText(zone);
  return zone.trim().startsWith(RIGHTS) && depths !== 'Varies'
    ? { rights: 'Petroleum and natural gas', depths }
    : { rights: depths, depths: null };
}

export function noticeSource(
  parcel: SaleParcel,
  href: string | null,
  marked: 'Rights' | 'Restrictions',
  /** What its restrictions mean; null while it is not known. */
  conditions: readonly Condition[] | null = null,
): Source {
  const words = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const { rights, depths } = rightsOf(parcel);
  const line = (name: string, text: readonly string[]) => ({
    name,
    words: text,
    marked: name === marked,
  });
  return {
    kind: 'notice',
    title: `Sale notice, ${fullDay(parcel.saleDate)}`,
    href,
    lines: [
      line('Parcel', [parcel.contractNo]),
      ...(parcel.hectares === null ? [] : [line('Hectares', [parcel.hectares])]),
      line('Land', [parcel.land]),
      line('Rights', words),
      ...(parcel.reversionZones === null ? [] : [line('Reversion', [parcel.reversionZones])]),
      ...(conditions && conditions.length > 0
        ? conditions.map((c) => ({
            name: c.code,
            words: [c.says, c.access].filter((w) => w !== null),
            marked: marked === 'Restrictions',
          }))
        : [line('Restrictions', parcel.restrictions === null ? [] : [parcel.restrictions])]),
    ],
    took:
      marked === 'Restrictions'
        ? conditions && conditions.length > 0
          ? conditions.map((c) => ({ name: c.code, value: landText(c) }))
          : [{ name: 'Restrictions', value: parcel.restrictions ?? 'None listed' }]
        : [
            { name: 'Rights', value: rights },
            ...(depths === null ? [] : [{ name: 'Depths', value: depths }]),
            {
              name: 'Size',
              value: parcel.hectares === null ? '– not given' : `${hectares(parcel.hectares)} ha`,
            },
            { name: 'Land', value: areaText(parcel.land) ?? parcel.land },
          ],
  };
}

export const rateText = (rate: number, type: WellType) =>
  `${rate.toLocaleString('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${PRODUCTS[type].unit}`;

type ReadyWells = Extract<WellsState, { phase: 'ready' }>;

/**
 * The middle rate of the nearby wells of one kind, the kind more of them are: of the closest asked for,
 * those whose newest month is the last one loaded. Null under MIDDLE_OF of them, or while asked for.
 */
export function middleRate({ wells, production }: ReadyWells) {
  if (production === null) return null;
  const rated = wells.slice(0, WELLS_ASKED).flatMap((well) => {
    const months = production.get(well.uwi);
    const latest = months && well.type !== null ? latestRate(months, well.type) : null;
    return latest?.current && well.type !== null
      ? [{ well, type: well.type, month: latest.month, rate: latest.rate }]
      : [];
  });
  const of = (type: WellType) => rated.filter((r) => r.type === type);
  const [oil, gas] = [of('oil'), of('gas')];
  const [type, list] = gas.length > oil.length ? (['gas', gas] as const) : (['oil', oil] as const);
  const middle = list.length < MIDDLE_OF ? null : median(list.map((r) => r.rate));
  const month = list[0]?.month;
  return middle === null || month === undefined ? null : { type, middle, month, list };
}

export function rateSource(state: WellsState): Source | null {
  const middle = state.phase === 'ready' ? middleRate(state) : null;
  if (state.phase !== 'ready' || !middle) return null;
  const { type, month, list } = middle;
  const kind = TYPE_NAMES[type].toLowerCase();
  const asked = Math.min(state.wells.length, WELLS_ASKED);
  const missing = missingOf(state);
  return {
    kind: 'worked',
    title: `${TYPE_NAMES[type]} from nearby wells`,
    steps: [
      { name: `Producing wells within ${String(NEAR_KM)} km`, value: String(state.wells.length) },
      ...(missing === null ? [] : [{ name: 'Not complete', how: missing, value: '–' }]),
      ...(asked < state.wells.length
        ? [{ name: 'Whose production was read', how: 'The closest', value: String(asked) }]
        : []),
      {
        name: `${TYPE_NAMES[type]} wells with a figure for ${monthName(month)}`,
        how: 'The last month loaded',
        value: String(list.length),
      },
      {
        name: `Middle ${kind} well`,
        how: 'Half make more, half make less',
        value: rateText(middle.middle, type),
      },
    ],
    rows: {
      of: list.length,
      head: ['Well', 'Company', 'Rate'],
      list: list
        .slice(0, ROWS)
        .map(({ well, rate }: { well: NearWell; rate: number }) => [
          shortUwi(well.uwi),
          well.company ?? '– not given',
          rateText(rate, type),
        ]),
    },
    how: 'A well’s volume in the month, divided by the days in the month. A well with no figure for that month is left out, never counted as zero.',
  };
}

export type SoldNear = ReturnType<typeof soldNear>;

export const pricesOf = (sold: SoldNear) =>
  sold.flatMap(({ sold: p }) =>
    p.dollarsPerHectare === null ? [] : [Number(p.dollarsPerHectare)],
  );

export function priceSource(sold: SoldNear): Source | null {
  const priced = sold.filter((s) => s.sold.dollarsPerHectare !== null);
  const middle = median(pricesOf(sold));
  if (middle === null) return null;
  return {
    kind: 'worked',
    title: 'Past price nearby',
    steps: [
      {
        name: 'Parcels sold',
        how: `Last ${String(PAST_YEARS)} years, within ${String(NEAR_KM)} km`,
        value: String(sold.length),
      },
      ...(priced.length < sold.length
        ? [{ name: 'With a price in the results', value: String(priced.length) }]
        : []),
      priced.length === 1
        ? { name: 'Its price', value: perHectare(middle) }
        : {
            name: 'Middle price',
            how: 'Half sold for more, half for less',
            value: perHectare(middle),
          },
    ],
    rows: {
      of: priced.length,
      head: ['Parcel', 'Sold', 'C$/ha'],
      list: priced
        .slice(0, ROWS)
        .map(({ sold: p }) => [
          p.contractNo,
          fullDay(p.saleDate),
          dollars(Number(p.dollarsPerHectare)),
        ]),
    },
    how: 'From the department’s sale results. A price covers every depth sold in that parcel, which may not be the depths offered here.',
  };
}

export const SITES_ABOUT =
  'A straight line from the parcel’s middle to the site, not the way by road. Only sites the regulator lists as active, and no test battery.';

export function siteSource(state: SitesState): Source | null {
  const found = state.phase === 'ready' ? state.found : null;
  const nearest = found?.near[0];
  if (state.phase !== 'ready' || !found || found.all.length === 0) return null;
  return {
    kind: 'worked',
    title: 'Plants and batteries nearby',
    steps: [
      {
        name: `Batteries within ${String(NEAR_KM)} km`,
        how: 'Where wells’ production is gathered',
        value: String(found.near.length),
      },
      ...(nearest ? [{ name: 'The nearest of them', value: `${nearest.km.toFixed(1)} km` }] : []),
      { name: 'Gas plants', value: String(found.all.length - found.near.length) },
    ],
    rows: {
      of: found.all.length,
      head: ['Site', 'What it is', 'Away'],
      list: found.all
        .slice(0, ROWS)
        .map(({ site, km }) => [
          site.name === null ? '– not given' : companyName(site.name),
          SITE_KINDS[site.gathers],
          `${km.toFixed(1)} km`,
        ]),
    },
    how: `${SITES_ABOUT} ${
      state.fileDate === null
        ? 'The regulator’s list came undated.'
        : `From the regulator’s list of ${fullDay(state.fileDate)}.`
    }`,
  };
}

export function linesSource(lines: LinesNear): Source {
  const found = lines.rows.flatMap(({ name, nearest }) => (nearest ? [{ name, ...nearest }] : []));
  return {
    kind: 'worked',
    title: 'The nearest pipelines',
    steps: lines.rows.map(({ name, inUse }) => ({
      name: `${name}s in use`,
      how: `Within ${String(MAP_KM)} km of the parcel’s edge`,
      value: inUse === 0 && !lines.whole ? '– not known' : String(inUse),
    })),
    rows:
      found.length === 0
        ? null
        : {
            of: found.length,
            head: ['Nearest', 'Licence', 'Away'],
            list: found.map(({ name, pipe, km }) => [name, pipe.line, lineAway(km)]),
          },
    how: `A straight line from the parcel’s edge to the pipeline’s nearest place. In use is the regulator’s “operating”: a line permitted, shut in or abandoned is left out, and so is one that brings fuel gas to a site. An oil-well line carries what comes out of the wells, not yet separated. Many routes were drawn from maps, so they can be tens of metres out. ${
      lines.fileDate === null
        ? 'The regulator’s file came undated.'
        : `From the regulator’s file of ${fullDay(lines.fileDate)}.`
    }`,
  };
}

export function groundSource(near: GroundNear, { loadedAt, wellsDate }: OnGround): Source {
  const { sites, seen, here, around, whole } = near;
  const every = [...sites.unlisted, ...sites.listed].sort((a, b) => a.km - b.km);
  const share = (of: number) => `${String(Math.round(of * 100))}%`;
  return {
    kind: 'worked',
    title: 'Roads and cleared sites',
    steps: [
      {
        name: 'The picture',
        how: 'The latest clear day of the summer, from a satellite that sees 10 m of ground a dot',
        value: seen === null ? 'None clear' : seenText(seen),
      },
      { name: 'Read on this land', how: 'Of the squares the parcel lies in', value: share(here) },
      {
        name: 'Read around it',
        how: `Within ${String(GROUND_KM)} km of the parcel`,
        value: `${share(around)}${whole ? '' : ', not all loaded'}`,
      },
      {
        name: 'Cleared sites with wells',
        how: `Wells of the regulator’s list${wellsDate === null ? '' : ` of ${fullDay(wellsDate)}`}`,
        value: String(sites.listed.length),
      },
      {
        name: 'Cleared sites with none',
        how: 'No well of that list within about 120 m of the site’s middle, or more on a large one',
        value: String(sites.unlisted.length),
      },
    ],
    rows:
      every.length === 0
        ? null
        : {
            of: every.length,
            head: ['Cleared site', 'Seen', 'Wells', 'Away'],
            list: every
              .slice(0, ROWS)
              .map((s) => [
                `${s.hectares.toFixed(1)} ha`,
                fullDay(s.seen),
                String(s.wells),
                lineAway(s.km),
              ]),
          },
    how: `Our reading of the picture, not a survey. A cleared site is bare ground with neat edges in forest, reached by a road; a road is a thin bare line that leads to such a site. One is called “picture only” when no road of Alberta’s map lies along it. Farmland is not read, since a ploughed field is bare ground too, nor is land under cloud or its shadow. Alberta’s roads were loaded ${fullDay(albertaDay(loadedAt))}.`,
  };
}

/** "Nov 9, 2026 to Dec 28, 2026"; what is not known of it is said. */
const daysText = (from: string | null | undefined, to: string | null) =>
  to === null ? 'None held' : from ? `${fullDay(from)} to ${fullDay(to)}` : `To ${fullDay(to)}`;

export function waySource(
  way: readonly WayWell[] | null,
  lists: DailyLists | null,
  state: WellsState,
): Source | null {
  if (!way || !lists || state.phase !== 'ready') return null;
  const { plays, rectangle, dates } = state.answer;
  const covers = [...plays.values(), ...(rectangle ? ['one more area'] : [])].join(', ');
  const file = [...new Set(dates.values())].map((d) => (d === null ? 'undated' : fullDay(d)));
  const many = (where: keyof WayWell['found']) => String(way.filter((w) => w.found[where]).length);
  return {
    kind: 'worked',
    title: 'Wells on the way',
    steps: [
      {
        name: 'On the daily lists of new licences',
        how: daysText(lists.licencesFrom, lists.licencesTo),
        value: many('licences'),
      },
      {
        name: 'On the daily drilling lists',
        how: daysText(lists.rigDays[0], lists.rigsTo),
        value: many('rigs'),
      },
      {
        name: 'In the wells’ file',
        how:
          file.length === 0
            ? 'None loaded'
            : `${file.join(', ')}. It holds ${covers === '' ? 'no play' : covers} only`,
        value: many('file'),
      },
      {
        name: `Wells within ${String(NEAR_KM)} km`,
        how: 'Each licence counted once',
        value: String(way.length),
      },
      ...(lists.unplaced > 0
        ? [
            {
              name: 'Rows with no place known',
              how: 'Anywhere in the province: one of them may be here',
              value: String(lists.unplaced),
            },
          ]
        : []),
    ],
    rows:
      way.length === 0
        ? null
        : {
            of: way.length,
            head: ['Licence', 'Stage', 'Updated'],
            list: way
              .slice(0, ROWS)
              .map((w) => [
                w.licence,
                STAGES[w.stage],
                w.news ? `${w.news.what}, ${shortDay(w.news.day)}` : '– not dated',
              ]),
          },
    how: 'Licensed: no rig has been listed at it. Drilling started: a rig was listed at it, or the file has the day it was spudded; the rig may have left since. Drilled: the file has it drilled and waiting to produce. Left out: a well the file has as producing or closed, a licence more than a year old with no rig listed, and a well licensed to inject, dispose, observe or test oil sands. A rig’s well whose licence is older than the lists may still be one of those.',
  };
}

/** What of the wells or their production is missing, said wherever they are counted; null for none. */
export function missingOf({ answer, failed }: ReadyWells): string | null {
  const missing = [
    ...(answer.truncated ? ['not every well could be listed'] : []),
    ...(failed > 0 ? [`the production of ${count(failed, 'well')} could not be loaded`] : []),
  ];
  return missing.length === 0 ? null : missing.join('; ');
}

/** Whole metres without their unit, for a column whose heading says it. */
export const wholeMetres = (n: number) => Math.round(n).toLocaleString('en-CA');
export const metres = (n: number) => `${wholeMetres(n)} m`;
/** "1,410 to 1,432 m", or one figure where the two are the same. */
export const spreadText = ({ low, high }: Spread) =>
  Math.round(low) === Math.round(high)
    ? metres(low)
    : `${Math.round(low).toLocaleString('en-CA')} to ${metres(high)}`;

export const REACH = { all: 'Yes', part: 'In part', none: 'No' } as const;

/** Our reading of the notice's words against the Survey's zones. */
export function offeredSource(parcel: SaleParcel, { rows, unread }: Rights): Source {
  const words = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const zones = (reach: 'all' | 'part') => rows.filter((r) => r.offered === reach).length;
  return {
    kind: 'worked',
    title: 'Which zones the notice offers',
    steps: [
      ...words.map((text, i) => ({
        name:
          words.length > 1
            ? `Tract ${String(i + 1)}, as the notice writes it`
            : 'As the notice writes it',
        how: text,
        value: '',
      })),
      { name: 'Zones under the parcel', value: String(rows.length) },
      ...(unread.length > 0
        ? [{ name: 'Not settled', how: unread.join('; '), value: 'No zone read' }]
        : [
            { name: 'Offered whole', value: String(zones('all')) },
            { name: 'Offered in part', value: String(zones('part')) },
          ]),
    ],
    rows:
      unread.length > 0
        ? null
        : {
            of: rows.length,
            head: ['Zone', 'Offered'],
            list: rows.map((r) => [
              r.name,
              r.offered === null ? '– not settled' : REACH[r.offered],
            ]),
          },
    how: 'Our reading, not the publisher’s: each formation the notice names is set against the survey’s zones. In part: the limit falls inside the zone, only oil or only gas is offered, some is excepted, or only some tracts have it.',
  };
}

export function depthSource({ column }: Rights, date: string | null): Source {
  return {
    kind: 'worked',
    title: 'Depth and thickness',
    steps: [
      {
        name: 'Points of the model on the parcel',
        ...(column.onParcel ? {} : { how: 'The nearest one beside it was read' }),
        value: column.onParcel ? String(column.points) : '0',
      },
      {
        name: 'Depth to a zone’s top',
        how: 'The model’s ground less the zone’s top, at each point',
        value: 'Middle point',
      },
      { name: 'Thickness', how: 'Its top less its base', value: 'Middle point' },
    ],
    rows: {
      of: column.zones.length,
      head: ['Zone', 'Depth to top', 'Thickness'],
      list: column.zones.map((z) => [z.name, spreadText(z.depth), spreadText(z.thickness)]),
    },
    how: `The survey’s model of the province, drawn between wells and read about every kilometre: not measured on this land. The rows give the least and the most of the points. ${
      date === null ? 'It came undated.' : `Its date is ${fullDay(date)}.`
    }`,
  };
}

export const shareText = (share: number) =>
  share >= 0.98
    ? 'All'
    : share < 0.05
      ? 'Under 5%'
      : `About ${String(Math.round(share * 20) * 5)}%`;
/** An agreement's rights in a few words, without the province's own codes ("(D3)"). */
export const agreementRights = (zone: string | null) =>
  zone === null ? '– not given' : zoneText(zone.replace(/\s*\([A-Z]+\s?\d+\)/g, ''));
/** An agreement's last day; where there is none, what the province writes in its place. */
export const endsText = (ends: string | null) =>
  ends === null
    ? '– not given'
    : /^\d/.test(ends)
      ? fullDay(ends)
      : ends === 'INDEFINITE'
        ? 'No end date'
        : ends === 'MULTIPLE'
          ? 'Several dates'
          : named(ends);

export function heldSource(holdings: readonly Holding[], loadedAt: string | null): Source {
  const { names, notGiven } = companiesOf(holdings);
  return {
    kind: 'worked',
    title: 'Rights held now',
    steps: [
      { name: 'Agreements over the parcel', value: String(holdings.length) },
      {
        name: 'Companies',
        value: String(names.length),
      },
      ...(notGiven > 0 ? [{ name: 'With no holder given', value: String(notGiven) }] : []),
    ],
    rows:
      holdings.length === 0
        ? null
        : {
            of: holdings.length,
            head: ['Agreement', 'Rights', 'Company', 'Of parcel'],
            list: holdings.map((h) => [
              h.agreement.number,
              agreementRights(h.agreement.zone),
              h.company,
              shareText(h.share),
            ]),
          },
    how: `The Crown’s petroleum and natural gas agreements in force whose land lies over the parcel, their rights read against the survey’s zones as the notice’s are. One that only touches its edge is left out. Land whose rights are not the Crown’s is not in it.${
      loadedAt === null ? '' : ` Loaded ${fullDay(albertaDay(loadedAt))}.`
    }`,
  };
}

export function aroundSource(around: LandAround, loadedAt: string | null, today: string): Source {
  const { holdings, otherZones, read } = around;
  const unsettled = read ? holdings.filter((h) => !h.settled).length : 0;
  return {
    kind: 'worked',
    title: 'Who holds the land around it',
    steps: [
      {
        name: `Agreements within ${String(LAND_KM)} km`,
        how: 'In force, beside the parcel',
        value: String(holdings.length + otherZones),
      },
      ...(read
        ? [{ name: 'In none of the zones offered', how: 'Left out', value: String(otherZones) }]
        : []),
      ...(unsettled > 0
        ? [{ name: 'Not settled', how: 'Listed all the same', value: String(unsettled) }]
        : []),
      { name: 'Companies', value: String(new Set(holdings.map((h) => h.company)).size) },
      {
        name: 'Running out within a year',
        value: String(holdings.filter((h) => runsOut(h.agreement.ends, today)?.soon).length),
      },
    ],
    rows:
      holdings.length === 0
        ? null
        : {
            of: holdings.length,
            head: ['Agreement', 'Company', 'Runs out'],
            list: holdings
              .slice(0, ROWS)
              .map((h) => [h.agreement.number, h.company, endsText(h.agreement.ends)]),
          },
    how: `The Crown’s petroleum and natural gas agreements in force. Away is from the parcel’s edge to theirs; under ${String(TOUCHING_KM * 1000)} m is touching, as a road may lie between. Which zones each is in is our reading of its rights and the notice’s. “No end date” is where the province writes “indefinite”. Land whose rights are not the Crown’s is not in it.${
      loadedAt === null ? '' : ` Loaded ${fullDay(albertaDay(loadedAt))}.`
    }`,
  };
}

export const TOOK = { all: 'Included', part: 'In part', none: 'Not included' } as const;
export type Took = keyof typeof TOOK | null;
export const tookText = (took: Took) => (took === null ? '– not settled' : TOOK[took]);

export function tookSource(sold: SoldNear, took: readonly Took[]): Source | null {
  if (sold.length === 0) return null;
  const many = (what: Took) => took.filter((t) => t === what).length;
  return {
    kind: 'worked',
    title: 'Which zones a price took in',
    steps: ([...['all', 'part', 'none'], null] as Took[])
      .filter((t) => t !== null || many(t) > 0)
      .map((t) => ({ name: tookText(t).replace('– not', 'Not'), value: String(many(t)) })),
    rows: {
      of: sold.length,
      head: ['Parcel', 'Its rights', 'Same zones'],
      list: sold
        .slice(0, ROWS)
        .map(({ sold: p }, i) => [
          p.contractNo,
          agreementRights(p.zone),
          tookText(took[i] ?? null),
        ]),
    },
    how: 'Our reading of each parcel’s rights as its notice wrote them, against the rights offered here. Included: it had every zone offered here, whole. In part: some of them, or a part of one. A price covers every depth sold in the parcel, whichever these are.',
  };
}

const figure = (n: number) =>
  n.toLocaleString('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const rockText = (n: number, unit: string) =>
  `${figure(n)}${unit.startsWith('%') ? '' : ' '}${unit}`;
export const rockRange = (low: number, high: number) => `${figure(low)} to ${figure(high)}`;

export function rockSource(measures: readonly RockMeasure[], date: string | null): Source | null {
  if (measures.length === 0) return null;
  return {
    kind: 'worked',
    title: 'Rock samples nearby',
    steps: measures.map((m) => ({
      name: `${m.name}, middle sample`,
      how: `${count(m.samples, 'sample')} from ${count(m.from, 'place')} within ${String(SAMPLES_KM)} km`,
      value: rockText(m.here.middle, m.unit),
    })),
    rows: {
      of: measures.length,
      head: ['Measure', 'Nearby', 'Middle half of all'],
      list: measures.map((m) => [
        m.name,
        `${rockRange(m.here.low, m.here.high)}${m.unit}`,
        `${rockRange(m.all.quarter, m.all.threeQuarters)}${m.unit}`,
      ]),
    },
    how: `Measured on cores and cuttings in a laboratory, none on this land. A sample whose maturity reading is not reliable is left out of it. ${
      date === null ? 'The list came undated.' : `The list’s date is ${fullDay(date)}.`
    }`,
  };
}
