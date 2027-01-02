// What the Overview's pop-ups and boxes say (F-558-3), from what the page has already worked out: a
// figure's last step is the figure on the page, never a sum of its own. What the notice says is in its
// words as loaded.

import { placeOfWell, readRights } from '@grain/domain';

import type { AroundWells } from '../api/around';
import type { Condition } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import { albertaDay, count, fullDay, hectares } from '../home/model';
import { companyName } from '../home/names';
import { median, NEAR_KM, PAST_YEARS, perHectare } from '../home/nearby';
import { latestRate, SITE_KINDS, TYPE_NAMES } from './around';
import { closestRead, WELLS_ASKED } from './chosen';
import { conditionRows, landText } from './conditions';
import { millions, mostText, type Worked } from './figures';
import { commonName, NAMED, zoneNames, type Figure } from './glance';
import {
  companiesOf,
  SAMPLES_KM,
  type Holding,
  type Rights,
  type RockMeasure,
  type ZoneRow,
} from './ground';
import { wordsOf } from './holders';
import { monthName } from './months';
import {
  agreementRights,
  endsText,
  middleRate,
  missingOf,
  pricesOf,
  rateText,
  rockRange,
  rockText,
  shareText,
  SITES_ABOUT,
  spreadText,
  type ReadyWells,
  type SoldNear,
} from './sources';
import type { SitesState, WellsState } from './useAround';

export interface Step {
  name: string;
  value: string;
}
/** A figure's sum: in its pop-up, and over every row in its box. */
export interface RowsBox {
  title: string;
  /** Under the title in the pop-up, and in the box. */
  under: string;
  how: string;
  steps: Step[];
  /** How its figures are rounded; null when they are not. */
  rounded: string | null;
  /** What must be known of the rows before they are read. */
  note: string | null;
  /** How many rows there are. */
  of: string;
  /** What the figure leaves out. */
  about: string;
  head: { name: string; number: boolean }[];
  list: string[][];
}

export const words = (name: string) => ({ name, number: false });
export const number = (name: string) => ({ name, number: true });

export const AWAY = 'Away is a straight line from the parcel’s middle to where the well starts.';
const ROUNDED = 'Rounded here, worked out from exact figures';

export function payBox(
  worked: Worked,
  about: string,
  /** Not every nearby well's production was loaded. */
  partly = false,
): RowsBox | null {
  const { low, middle, high } = worked;
  if (!middle) return null;
  // Without it the steps would not come to the figure.
  const road = worked.road !== null && Number(worked.road) > 0 ? millions(worked.road) : null;
  const wells = Number(middle.wells).toFixed(2);
  const cases = [
    ['Weak', low],
    ['Middle', middle],
    ['Strong', high],
  ] as const;
  const list = cases.flatMap(([name, value]) =>
    value
      ? [
          [
            name,
            millions(value.oneWell),
            Number(value.wells).toFixed(2),
            ...(road === null ? [] : [road]),
            mostText(value),
          ],
        ]
      : [],
  );
  return {
    title: 'Most you could pay',
    under: 'Change the figures behind it under Value',
    how: 'A calculator, not an appraisal. Change its figures under Value',
    rounded: ROUNDED,
    steps: [
      { name: 'One middle well, after its cost', value: millions(middle.oneWell) },
      { name: 'Wells that fit on this land', value: wells },
      ...(road === null ? [] : [{ name: 'Less extra costs', value: road }]),
      { name: 'Most you could pay', value: mostText(middle) },
    ],
    note:
      [
        ...(partly ? ['Not every nearby well loaded'] : []),
        ...(list.length < 3 ? ['The nearby wells give no weak or strong case'] : []),
      ].join('. ') || null,
    of: count(list.length, 'case'),
    about,
    head: [
      { name: 'If the wells are', number: false },
      number('One well, after its cost'),
      number('Wells'),
      ...(road === null ? [] : [number('Extra costs')]),
      number('Most you could pay'),
    ],
    list,
  };
}

export function priceBox(
  parcel: SaleParcel,
  sold: SoldNear,
  /** The page's own figure. */
  figure: Figure,
  /** The list of sales loaded was cut short. */
  cut: boolean,
  about: string,
): RowsBox | null {
  const prices = pricesOf(sold);
  const middle = median(prices);
  if (middle === null) return null;
  const each = perHectare(middle);
  const priced = sold.filter((s) => s.sold.dollarsPerHectare !== null);
  const from = 'From the published sale results';
  // Without a size the figure is the price for each hectare itself.
  const whole = parcel.hectares !== null && figure.answer !== each;
  return {
    title: 'Land sold nearby',
    under: from,
    how: `${from}, within ${String(NEAR_KM)} km, last ${String(PAST_YEARS)} years`,
    rounded: whole ? 'To the nearest C$10' : null,
    steps: [
      {
        name: `Sales within ${String(NEAR_KM)} km, last ${String(PAST_YEARS)} years`,
        value: String(sold.length),
      },
      ...(priced.length < sold.length
        ? [{ name: 'Of them with a price', value: String(priced.length) }]
        : []),
      { name: priced.length === 1 ? 'Its price' : 'The middle one', value: each },
      ...(!whole || parcel.hectares === null
        ? []
        : [
            {
              name: `For this parcel, ${hectares(parcel.hectares)} ha`,
              value: figure.answer,
            },
          ]),
    ],
    note: cut ? 'The list of sales loaded was cut short: there may be more' : null,
    of: `${String(priced.length)} of ${String(sold.length)}`,
    about,
    head: [
      { name: 'Parcel', number: false },
      { name: 'Sold', number: false },
      { name: 'Size', number: true },
      { name: 'Price', number: true },
    ],
    list: priced.map(({ sold: p }) => [
      p.contractNo,
      fullDay(p.saleDate),
      p.hectares === null ? '– not given' : `${hectares(p.hectares)} ha`,
      perHectare(Number(p.dollarsPerHectare)),
    ]),
  };
}

/** " of Nov 4, 2026 and no given date": every day some lists are of. */
export const ofDays = (days: readonly (string | null)[]) =>
  days.length === 0
    ? ''
    : ` of ${[...new Set(days)].map((d) => (d === null ? 'no given date' : fullDay(d))).join(' and ')}`;
const from = (what: string, days: readonly (string | null)[]) => `From ${what}${ofDays(days)}`;

/** Every agreement over the parcel. */
export function heldBox(
  holdings: readonly Holding[],
  loadedAt: string | null,
  about: string,
): RowsBox {
  const said = `From the province’s list of agreements${
    loadedAt === null ? '' : `, loaded ${fullDay(albertaDay(loadedAt))}`
  }`;
  const { names, notGiven } = companiesOf(holdings);
  return {
    ...{ title: 'Agreements over this land', under: said, how: said, about },
    rounded: null,
    steps: [
      { name: 'Agreements in force over it', value: String(holdings.length) },
      {
        name: 'Companies holding them',
        value: String(names.length),
      },
      ...(notGiven > 0 ? [{ name: 'With no holder given', value: String(notGiven) }] : []),
    ],
    note: null,
    of: String(holdings.length),
    head: [
      ...[words('Agreement'), words('Company'), words('Rights'), words('Runs out')],
      number('Of the parcel'),
    ],
    list: holdings.map(({ agreement, company, share }) => [
      agreement.number,
      company,
      agreementRights(agreement.zone),
      endsText(agreement.ends),
      shareText(share),
    ]),
  };
}

/** Which wells' production is read, in words. */
const readAbout = ({ near }: AroundWells) =>
  `Production is read for the closest ${String(WELLS_ASKED)} wells${near === null ? '' : ' that make oil or gas from one zone we can settle'}.`;
/** What each well makes, in their order; only the closest are asked for. */
const ratesOf = ({ answer, wells, production }: ReadyWells) => {
  const read = closestRead(wells, answer);
  const asked = new Set(read.map((w) => w.uwi));
  const last = read.at(-1)?.km ?? 0;
  return wells.map(({ uwi, type, km }) => {
    const months = production?.get(uwi);
    if (!months && !asked.has(uwi)) return km < last ? '– not read' : '– not read, further away';
    if (production === null) return '– not loaded yet';
    if (!months) return '– could not be loaded';
    const latest = type === null ? null : latestRate(months, type);
    if (type === null || !latest) return '– not known';
    return `${rateText(latest.rate, type)}, ${monthName(latest.month)}`;
  });
};

/** Its short name where it stands beside a count: the Survey's zone is the Viking with the Bow Island. */
export const shortName = (r: ZoneRow) => (r.zone === VIKING ? 'Viking' : commonName(r));
const VIKING = 39;
/** "Duvernay 25, Viking 13": the most first; the rest are only counted. */
export function byZone(rows: readonly ZoneRow[]): string {
  const some = rows
    .filter((r) => (r.wells ?? 0) > 0)
    .sort((a, b) => (b.wells ?? 0) - (a.wells ?? 0));
  const [named, rest] = [some.slice(0, NAMED), some.slice(NAMED)];
  return [
    ...named.map((r) => `${shortName(r)} ${String(r.wells)}`),
    ...(rest.length === 0 ? [] : [`${count(rest.length, 'other zone')} ${String(wellsIn(rest))}`]),
  ].join(', ');
}
/** The wells found in some zones: every one of them only when each zone is `counted`. */
export const wellsIn = (rows: readonly ZoneRow[]) => rows.reduce((n, r) => n + (r.wells ?? 0), 0);

export const MAY_BE_MORE =
  'There may be more: not every well nearby is loaded with a zone we can settle';
/** The producing wells in some of the zones under the parcel; null when none is found in them. */
export function zoneWellsBox(
  state: WellsState,
  rights: Rights,
  zones: readonly ZoneRow[],
  /** All that are offered, not one zone's own. */
  together: boolean,
): RowsBox | null {
  const total = wellsIn(zones);
  const [only] = zones;
  if (state.phase !== 'ready' || total === 0 || !only) return null;
  const present = new Set(rights.rows.map((r) => r.zone));
  const inside = new Map(zones.map((r) => [r.zone, shortName(r)]));
  const rates = ratesOf(state);
  const placed = state.wells.map((well, i) => ({
    ...{ well, rate: rates[i] ?? '– not known' },
    place: placeOfWell(well, present),
  }));
  const [mixed, unsettled] = (['mixed', 'unsettled'] as const).map(
    (kind) => placed.filter((p) => p.place.kind === kind).length,
  ) as [number, number];
  const list = placed.flatMap(({ well, rate, place }) => {
    const name = place.kind === 'zone' ? inside.get(place.zone) : undefined;
    return name === undefined
      ? []
      : [
          [
            well.uwi,
            well.company ?? '– not given',
            name,
            well.type === null ? '– not given' : TYPE_NAMES[well.type],
            rate,
            `${well.km.toFixed(1)} km`,
          ],
        ];
  });
  const said = from('the regulator’s list of wells', [...state.answer.dates.values()]);
  return {
    title: together
      ? 'Wells in the zones offered'
      : zones.length === 1
        ? `${count(total, 'well')} in this zone`
        : `${zones.every((r) => r.counted) ? '' : 'At least '}${count(total, 'well')} in these ${String(zones.length)} zones`,
    under: said,
    how: `${said}. Volumes from the monthly production records`,
    rounded: null,
    steps: [
      { name: `Producing wells within ${String(NEAR_KM)} km`, value: String(state.wells.length) },
      ...(mixed === 0 ? [] : [{ name: 'Mix zones, left out', value: String(mixed) }]),
      ...(unsettled === 0
        ? []
        : [{ name: 'Their zone not settled, left out', value: String(unsettled) }]),
      {
        name: together || zones.length > 1 ? byZone(zones) : `In the ${commonName(only)}`,
        value: String(total),
      },
    ],
    note: zones.every((r) => r.counted) ? null : MAY_BE_MORE,
    of: String(list.length),
    about: `Producing in the regulator’s list, whatever month it last made something. ${AWAY} Its zone is our reading of the pool it is listed in. ${readAbout(state.answer)}`,
    head: [
      ...[words('Well'), words('Company'), words('Zone'), words('Makes')],
      ...[number('Latest rate'), number('Away')],
    ],
    list,
  };
}

const MODEL = 'Alberta Geological Survey’s model';
export function depthBox({ column }: Rights, date: string | null): RowsBox {
  const { points, onParcel, zones } = column;
  const said = `From the ${MODEL}, ${date === null ? 'undated' : fullDay(date)}`;
  return {
    ...{ title: 'Depth and thickness', under: said, how: said, rounded: null, note: null },
    steps: [
      { name: 'Points of the model on the parcel', value: onParcel ? String(points) : '0' },
      ...(onParcel ? [] : [{ name: 'Read beside it, the nearest', value: '1' }]),
      { name: 'Zones found there', value: String(zones.length) },
    ],
    of: String(zones.length),
    about:
      'A model drawn between wells and read about every kilometre, not a measurement on this land. Depth is the model’s ground less the zone’s top; thickness its top less its base. The rows give the least and the most of the points that have the zone, and how many do.',
    head: [words('Zone'), number('Depth to top'), number('Thickness'), number('Points')],
    list: zones.map((z) => [
      ...[z.name, spreadText(z.depth), spreadText(z.thickness)],
      String(z.points),
    ]),
  };
}

/** Where the samples lie, said once for every measure. */
export function samplesText(measures: readonly RockMeasure[]): string {
  const on = new Set(measures.flatMap((m) => m.onLand)).size;
  return `within ${String(SAMPLES_KM)} km, ${on === 0 ? 'none' : String(on)} on this land`;
}

export function rockBox(measures: readonly RockMeasure[], date: string | null): RowsBox | null {
  if (measures.length === 0) return null;
  const said = `From the list of rock samples, ${date === null ? 'undated' : fullDay(date)}`;
  return {
    ...{ title: 'Rock samples nearby', under: said, how: said, rounded: null, note: null },
    steps: measures.map((m) => ({
      name: `${m.name}, the middle of ${count(m.samples, 'sample')} from ${count(m.from, 'place')}`,
      value: rockText(m.here.middle, m.unit),
    })),
    of: count(measures.length, 'measure'),
    about: `Measured on cores and cuttings in a laboratory, ${samplesText(measures)}. A sample whose maturity reading is not reliable is left out of it.`,
    head: [words('Measure'), number('Nearby'), number('Middle half of all')],
    list: measures.map((m) => [
      m.name,
      `${rockRange(m.here.low, m.here.high)}${m.unit}`,
      `${rockRange(m.all.quarter, m.all.threeQuarters)}${m.unit}`,
    ]),
  };
}

/** Every producing well nearby, the closest first; null while they or their production are asked for. */
export function wellsBox(state: WellsState): RowsBox | null {
  if (state.phase !== 'ready' || state.production === null || state.answer.dates.size === 0)
    return null;
  const { wells, answer } = state;
  const middle = middleRate(state);
  const missing = missingOf(state);
  const of = (type: 'oil' | 'gas' | null) => wells.filter((w) => w.type === type).length;
  const said = from('the regulator’s list of wells', [...answer.dates.values()]);
  const rates = ratesOf(state);
  return {
    ...{ title: 'Producing wells nearby', under: said },
    how: `${said}. Volumes from the monthly production records`,
    rounded: null,
    steps: [
      { name: `Producing wells within ${String(NEAR_KM)} km`, value: String(wells.length) },
      ...(['oil', 'gas', null] as const).flatMap((type) =>
        of(type) === 0
          ? []
          : [
              {
                name: type === null ? 'Of another kind' : `${TYPE_NAMES[type]} wells`,
                value: String(of(type)),
              },
            ],
      ),
      ...(middle
        ? [
            {
              name: `The middle ${TYPE_NAMES[middle.type].toLowerCase()} well, ${monthName(middle.month)}`,
              value: rateText(middle.middle, middle.type),
            },
          ]
        : []),
    ],
    note: missing === null ? null : missing.charAt(0).toUpperCase() + missing.slice(1),
    of: String(wells.length),
    about: `${AWAY} A rate is the volume of a month divided by its days, the last month known. ${readAbout(answer)} A well with no figure for the last month loaded is left out of the middle, never counted as zero.`,
    head: [words('Well'), words('Company'), words('Makes'), number('Away'), number('A day')],
    list: wells.map((w, i) => [
      // Whole: two holes at one place are told apart by its first and last parts.
      w.uwi,
      w.company ?? '– not given',
      w.type === null ? '– not given' : TYPE_NAMES[w.type],
      `${w.km.toFixed(1)} km`,
      rates[i] ?? '– not known',
    ]),
  };
}

/** Every battery and gas plant nearby, the closest first. */
export function sitesBox(state: SitesState): RowsBox | null {
  if (state.phase !== 'ready' || state.found === null) return null;
  const { near, all, whole } = state.found;
  const [nearest] = near;
  const said = from('the regulator’s list of facilities', [state.fileDate]);
  return {
    ...{ title: 'Batteries and plants nearby', under: said, how: said, about: SITES_ABOUT },
    rounded: null,
    steps: [
      { name: `Batteries within ${String(NEAR_KM)} km`, value: String(near.length) },
      { name: 'Gas plants', value: String(all.length - near.length) },
      ...(nearest ? [{ name: 'The nearest battery', value: `${nearest.km.toFixed(1)} km` }] : []),
    ],
    note: whole ? null : 'The list loaded does not reach all of the land around',
    of: String(all.length),
    head: [words('Site'), words('Company'), words('What it is'), number('Away')],
    list: all.map(({ site, km }) => [
      site.name === null ? '– not given' : companyName(site.name),
      site.operator === null ? '– not given' : companyName(site.operator),
      SITE_KINDS[site.gathers],
      `${km.toFixed(1)} km`,
    ]),
  };
}

export interface NoticeEntry {
  id: string;
  /** Null for something the notice does not say: it stands only beside its words. */
  words: string | null;
  /** What we read there; null for words nothing is read from. */
  took: { name: string; value: string } | null;
}
export interface NoticePage {
  title: string;
  /** As a notice prints it. */
  day: string;
  contractNo: string;
  hectares: string | null;
  /** The notice itself, on the department's site. */
  href: string | null;
  entries: NoticeEntry[];
}
export interface NoticeWords {
  /** What was used is marked; nothing is, where the notice says nothing of it. */
  paper: { plain: string | null; marked: string | null }[];
  /** Wordings past those shown. */
  more: number;
  took: string;
  /** The entry of the notice's box it opens at. */
  entry: string;
}

/** What one wording offers of the zones here: each wording by itself, as they are loaded. */
function readHere(words: string, rights: Rights | null): { name: string; value: string } {
  const unsettled = { name: 'Rights offered', value: 'Not set against the zones here' };
  if (rights === null) return unsettled;
  const { zones, unread } = readRights([words], new Set(rights.rows.map((r) => r.zone)));
  if (unread.length > 0) return unsettled;
  const offered = rights.rows.flatMap((r) => {
    const reach = zones.get(r.zone) ?? 'none';
    return reach === 'none' ? [] : [{ ...r, offered: reach }];
  });
  if (offered.length === 0) return { name: 'Rights offered', value: 'In none of the zones here' };
  const [only] = offered;
  if (only && offered.length === 1)
    return {
      name: `The ${commonName(only)} offered`,
      value: only.offered === 'part' ? 'Some of the rights in it' : 'Every depth in it',
    };
  return { name: `${count(offered.length, 'zone')} offered`, value: zoneNames(offered) };
}

/** "2027 JANUARY 13". */
function printed(day: string): string {
  const month = new Date(`${day}T00:00:00Z`).toLocaleDateString('en-CA', {
    month: 'long',
    timeZone: 'UTC',
  });
  return `${day.slice(0, 4)} ${month.toUpperCase()} ${day.slice(8)}`;
}

export function noticePage(
  parcel: SaleParcel,
  href: string | null,
  /** What its restrictions mean; null while that is not known. */
  conditions: readonly Condition[] | null,
  rights: Rights | null,
): NoticePage {
  const plain = (id: string, words: string) => ({ id, words, took: null });
  const meant = conditions && conditions.length > 0 ? conditions : null;
  return {
    title: `Sale notice, ${fullDay(parcel.saleDate)}`,
    day: printed(parcel.saleDate),
    contractNo: parcel.contractNo,
    hectares: parcel.hectares === null ? null : `${hectares(parcel.hectares)} ha`,
    href,
    entries: [
      ...wordsOf(parcel).map((words, i) => ({
        ...{ id: `rights:${String(i)}`, words },
        took: readHere(words, rights),
      })),
      ...(parcel.reversionZones === null
        ? []
        : [plain('reversion', `REVERSION: ${parcel.reversionZones}`)]),
      ...(meant?.map((c) => ({
        id: `surface:${c.code}`,
        words: [c.code, c.says, c.access].filter((w) => w !== null).join(' '),
        took: { name: conditionRows(parcel, [c])[0]?.means ?? '– not given', value: landText(c) },
      })) ??
        (parcel.restrictions === null
          ? [
              {
                ...{ id: 'surface', words: null },
                took: { name: 'Surface conditions', value: 'None listed with this parcel' },
              },
            ]
          : [
              {
                ...{ id: 'surface', words: parcel.restrictions },
                took: { name: 'Restrictions', value: 'What these codes mean is not loaded' },
              },
            ])),
    ],
  };
}

/** The most wordings a pop-up shows. */
const SHOWN = 3;
const first = (all: NoticeWords['paper'], took: string, entry: string): NoticeWords | null =>
  all.length === 0
    ? null
    : { ...{ paper: all.slice(0, SHOWN), more: Math.max(0, all.length - SHOWN) }, took, entry };

export function rightsWords(parcel: SaleParcel, rights: Rights | null): NoticeWords | null {
  const offered = (rights?.rows ?? []).filter((r) => r.offered !== null && r.offered !== 'none');
  const parts = offered.filter((r) => r.offered === 'part').length;
  const some =
    parts === 0
      ? ''
      : parts === offered.length
        ? ', in part'
        : `, ${String(parts)} of them in part`;
  return first(
    wordsOf(parcel).map((marked) => ({ plain: null, marked })),
    rights === null || rights.unread.length > 0
      ? 'Not set against the zones here'
      : `${count(offered.length, 'zone')}${some}`,
    'rights:0',
  );
}

export function surfaceWords(
  parcel: SaleParcel,
  conditions: readonly Condition[] | null,
): NoticeWords | null {
  if (parcel.restrictions === null)
    return first(
      wordsOf(parcel).map((plain) => ({ plain, marked: null })),
      'No condition stands with these words',
      'surface',
    );
  if (!conditions || conditions.length === 0)
    return first(
      [{ plain: null, marked: parcel.restrictions }],
      'What these codes mean is not loaded',
      'surface',
    );
  // The hardest first, as the page's line has them.
  const rows = conditionRows(parcel, conditions);
  const order = rows.flatMap((r) => r.codes);
  const sorted = [...conditions].sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  return first(
    sorted.map((c) => ({
      plain: `${c.code}  ${landText(c)}`,
      marked: c.access ?? c.says ?? '– no words given',
    })),
    rows[0]?.means ?? '',
    `surface:${sorted[0]?.code ?? ''}`,
  );
}
