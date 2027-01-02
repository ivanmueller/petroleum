// What a parcel's Wells page sets side by side (F-558-9): of the zones the notice offers, those with a
// producing well loaded nearby; one zone's wells by month on production; and what is said where nothing
// can be compared. Every count says "At least" where a well may be missing from it, never a zero.

import {
  MIDDLE_OF,
  placeOfWell,
  zoneOfWellPool,
  type CommingledZones,
  type WellType,
} from '@grain/domain';

import type { AroundWells, PlayLine } from '../api/around';
import { count } from '../home/model';
import { kilometres, NEAR_KM, type Point } from '../home/nearby';
import {
  allLoaded,
  latestRate,
  linesOf,
  newestMonth,
  TYPE_NAMES,
  type Line,
  type NearWell,
} from './around';
import { WELLS_ASKED } from './chosen';
import { quantile } from './firstYear';
import type { ProductionAnswer } from '../wells/production';
import { FAILED, listed, offeredRows, upper, WAITING, type Figure } from './glance';
import { playZones, type Rights, type ZoneRow } from './ground';
import { monthInFull, monthName } from './months';
import {
  AWAY,
  byZone,
  MAY_BE_MORE,
  number,
  ofDays,
  shortName,
  words as column,
  type RowsBox,
} from './overviewBoxes';
import { unknown } from './rightsFacts';
import { rateText } from './sources';
import type { WellsState } from './useAround';
import type { Asked } from './useGround';

const WITHIN = `within ${String(NEAR_KM)} km`;
const said = (answer: string, ...detail: string[]): Figure => ({ answer, detail });
const atLeast = (n: number, whole: boolean) =>
  `${whole ? '' : 'At least '}${n.toLocaleString('en-CA')}`;

/** A zone offered here that has producing wells nearby. */
export interface ZoneWells {
  zone: number;
  name: string;
  /** The closest first. */
  wells: NearWell[];
  /** "At least 8", or "8" when every one is counted. */
  count: string;
  /** Every one of its wells nearby is counted. */
  whole: boolean;
  /** The play loaded whole that is this zone. */
  play: string | null;
}
/** The producing wells the table lists, the closest first: the zone's compared, else those found. */
export interface Nearest {
  /** Null where they are not all known to be of one zone. */
  name: string | null;
  /** Each well's settled zone, by its identifier, where they are not of one. */
  zones: ReadonlyMap<string, string>;
  wells: NearWell[];
  whole: boolean;
  /** Producing wells nearby whose zone is not settled, when they are left out. */
  unsettled: number;
  /** Why they are no guide to this land; null for a zone offered here. */
  note: string | null;
  /** They are those of the other zones, each settled in one. */
  others: boolean;
}
/** A well that makes from several zones in one volume, and the zones in words. */
export interface MixedWell {
  well: NearWell;
  zones: string;
}
const NO_ZONES: ReadonlyMap<string, string> = new Map();
/** What a mark of the key is: a well of the zone chosen, or one left grey. */
export interface KeyLine {
  mark: WellType | 'other' | 'left' | 'mixed' | null;
  name: string;
  count: string;
  /** All of them together, under the rest. */
  total?: true;
}
export type WellsPage = {
  /** The closest first; none while the zones of the ground are not known. */
  mixed: MixedWell[];
  /** Those whose zone is not settled, the closest first, where they have a table of their own (F-576). */
  loose: NearWell[];
} & (
  | {
      kind: 'zones';
      zones: ZoneWells[];
      /** Producing wells nearby whose zone is not settled. */
      unsettled: number;
      keyOf: (zone: ZoneWells) => KeyLine[];
    }
  | {
      kind: 'none';
      /** What is asked of the land, and why it is not known. */
      name: string;
      figure: Figure;
      /** The wells nearby all the same; null when none is loaded or they are not known. */
      near: (Figure & { name?: string }) | null;
      key: KeyLine[];
      nearest: Nearest | null;
      /** What could not be loaded, for Try again. */
      failed: boolean;
    }
);

/** "Only the Duvernay’s wells are loaded so far."; empty where wells of any zone are, or `every` one near. */
export function loadedText(answer: AroundWells | null, every = false): string {
  if (!answer || answer.rectangle || every) return '';
  const names = [...answer.plays].flatMap(([key, name]) => (answer.dates.has(key) ? [name] : []));
  if (names.length === 0) return '';
  return names.length === 1
    ? `Only the ${names.join('')}’s wells are loaded so far.`
    : `Only the wells of the ${listed(names)} are loaded so far.`;
}

const ANY = 'What a middle well makes here';
const LEFT = { mark: 'left' } as const;
const OFFERED = 'not offered here';
const MAY_BE_MIXED =
  'There may be more: a well that mixes zones, or whose zone is not settled, may make from this one too';
/** So many other zones have a grey row of their own. */
const NAMED_GREY = 2;
const totalOf = (n: number): KeyLine => ({
  ...{ mark: null, name: `All producing wells ${WITHIN}`, total: true },
  count: n.toLocaleString('en-CA'),
});
/** Its pools, by the zones under the parcel; those of no such zone are counted, never guessed. */
function mixedZones(
  well: NearWell,
  place: CommingledZones,
  shortOf: ReadonlyMap<number, string>,
): string {
  if (!well.pools?.length) return '– not known';
  const present = new Set(shortOf.keys());
  const left = well.pools.filter(
    (poolName) => zoneOfWellPool({ poolCode: null, poolName }, present) === null,
  ).length;
  const names = place.zones.flatMap((z) => shortOf.get(z) ?? []);
  // Several pools can be of one zone: nothing says it makes from another.
  if (names.length === 1 && left === 0)
    return `${names.join('')}, ${String(well.pools.length)} pools`;
  return [
    ...names,
    ...(left === 0 ? [] : [`${left === 1 ? 'one' : String(left)} not settled`]),
  ].join(', ');
}

const REST: KeyLine = { mark: null, name: 'Wells in other zones', count: 'Not known' };

export function wellsPage({
  placed,
  layers,
  state,
  rights,
  words,
  every = false,
}: {
  /** The parcel has a shape to look around. */
  placed: boolean;
  layers: 'loading' | 'failed' | 'ready';
  state: WellsState;
  rights: Rights | null;
  /** The notice's own, one statement a tract. */
  words: readonly string[];
  /** Every producing well nearby is loaded, whatever its zone (`allLoaded`). */
  every?: boolean;
}): WellsPage {
  const mixed: MixedWell[] = [];
  const loose: NearWell[] = [];
  const none = (
    name: string,
    figure: Figure,
    near: (Figure & { name?: string }) | null = null,
    key: KeyLine[] = [],
    nearest: Nearest | null = null,
  ): WellsPage => ({
    ...{ kind: 'none', name, figure, near, key, nearest, mixed, loose },
    failed: figure.answer === FAILED,
  });
  if (!placed) return none(ANY, unknown(placed, layers, rights) ?? said(FAILED));
  if (state.phase !== 'ready') return none(ANY, said(state.phase === 'loading' ? WAITING : FAILED));

  const { answer, wells } = state;
  const rows = rights?.rows ?? [];
  const all = rights !== null && rows.every((r) => r.counted);
  const present = new Set(rows.map((r) => r.zone));
  const inZone = new Map(rows.map((r) => [r.zone, [] as NearWell[]]));
  const shortOf = new Map(rows.map((r) => [r.zone, shortName(r)]));
  let unsettled = 0;
  // Known to be unsettled, and not for want of the zones; loaded whatever their zone.
  const apart = rights !== null && answer.near !== null;
  const places = wells.map((well) => ({ well, place: placeOfWell(well, present) }));
  for (const { well, place } of places) {
    if (place.kind === 'zone') inZone.get(place.zone)?.push(well);
    else if (place.kind === 'mixed' && rights !== null) {
      mixed.push({ well, zones: mixedZones(well, place, shortOf) });
    } else {
      unsettled += 1;
      if (apart) loose.push(well);
    }
  }
  const wellsOf = (r: ZoneRow) => inZone.get(r.zone) ?? [];
  const found = rows.filter((r) => wellsOf(r).length > 0);

  /** The grey wells: those of some zones, those of none, and what is not loaded. */
  const grey = (others: readonly ZoneRow[], why: string): KeyLine[] => {
    const [one] = others;
    const n = others.reduce((sum, r) => sum + wellsOf(r).length, 0);
    // Each by its name where nothing else is grey and they are few: none is then in doubt.
    const each = every && mixed.length === 0 && unsettled === 0 && others.length <= NAMED_GREY;
    return [
      ...(mixed.length === 0
        ? []
        : [
            {
              mark: 'mixed' as const,
              name: `Well that mixes zones${why === OFFERED ? '' : `, ${why}`}`,
              count: String(mixed.length),
            },
          ]),
      ...(each || (others.length === 1 && one)
        ? [...others]
            .sort((a, b) => wellsOf(b).length - wellsOf(a).length)
            .map((r) => ({
              ...LEFT,
              name: `${shortName(r)} well, ${why}`,
              count: atLeast(wellsOf(r).length, r.counted),
            }))
        : n > 0
          ? [{ ...LEFT, name: `Well in another zone, ${why}`, count: atLeast(n, all || every) }]
          : []),
      ...(unsettled > 0
        ? [{ ...LEFT, name: 'Well whose zone is not settled', count: String(unsettled) }]
        : []),
      ...(every ? [totalOf(wells.length)] : all || others.length > 1 ? [] : [REST]),
    ];
  };

  const not = unknown(placed, layers, rights, words);
  const offered = rights === null || not ? [] : offeredRows(rights);
  const plays = playZones(answer);
  const zones = offered
    .filter((r) => wellsOf(r).length > 0)
    .map((r) => ({
      zone: r.zone,
      name: shortName(r),
      wells: wellsOf(r),
      count: atLeast(wellsOf(r).length, r.counted),
      whole: r.counted,
      play: plays.get(r.zone) ?? null,
    }))
    // Those with the most wells found open first; no screen calls it a ranking.
    .sort((a, b) => b.wells.length - a.wells.length || a.zone - b.zone);
  if (zones.length > 0)
    return {
      kind: 'zones',
      zones,
      ...{ unsettled, mixed, loose },
      keyOf: (chosen) => {
        const of = (type: WellType | null) => chosen.wells.filter((w) => w.type === type).length;
        const kinds = [
          ['oil', 'Oil well', of('oil')],
          ['gas', 'Gas well', of('gas')],
          ['other', 'Other well', of(null)],
        ] as const;
        return [
          ...kinds.flatMap(([mark, name, n]) =>
            n === 0 ? [] : [{ mark, name, count: atLeast(n, chosen.whole) }],
          ),
          ...grey(
            found.filter((r) => r.zone !== chosen.zone),
            'not compared',
          ),
        ];
      },
    };

  // No settled well of a zone offered, and none that could be: that is known, and is not "not known".
  const noneThere = !not && offered.length > 0 && offered.every((r) => r.counted);
  const [one] = offered;
  const theZone = offered.length === 1 && one ? shortName(one) : null;
  const noneAt = (): [string, Figure] => [
    `Producing ${theZone === null ? 'wells of the zones offered' : `${theZone} wells`} ${WITHIN}`,
    said(
      'None',
      every
        ? 'Every producing well near here is counted'
        : `Every ${theZone === null ? 'well of those zones' : `${theZone} well`} near here is counted`,
    ),
  ];
  if (wells.length === 0 && noneThere)
    return none(...noneAt(), null, every ? [totalOf(0)] : [REST]);
  if (wells.length === 0) {
    const key = [
      ...[...answer.plays].flatMap(([key, name]) =>
        answer.dates.has(key) ? [{ mark: null, name: `${name} wells`, count: 'None loaded' }] : [],
      ),
      ...(every ? [totalOf(0)] : all ? [] : [REST]),
    ];
    return none(
      ANY,
      not ??
        said(
          'Not known',
          answer.dates.size === 0
            ? 'No wells have been loaded yet'
            : `No producing well is ${every ? '' : 'loaded '}${WITHIN}`,
        ),
      null,
      key,
    );
  }

  const name = theZone === null ? ANY : `What a middle ${theZone} well makes here`;
  const makesFrom = places.flatMap(({ place }) =>
    place.kind === 'mixed' && offered.some((r) => place.zones.includes(r.zone)) ? [place] : [],
  );
  const inMixed = makesFrom.length;
  /** Said of zones only where each is known to make from two. */
  const others = makesFrom.every((p) => p.zones.length > 1) ? 'other zones' : 'other pools';
  const why = () => {
    if (!one) return 'No zone here is offered';
    if (inMixed > 0) {
      const from = theZone === null ? 'the zones offered' : 'it';
      return inMixed === 1
        ? `1 well nearby makes from ${from}, mixed with ${others}`
        : `${String(inMixed)} wells nearby make from ${from}, each mixed with ${others}`;
    }
    if ((every || offered.some((r) => plays.has(r.zone))) && unsettled > 0)
      return `${count(unsettled, 'well')} nearby ${unsettled === 1 ? 'has a zone' : 'have zones'} we can’t settle`;
    // Loaded, and some may be of it all the same: a mixed well whose zones are not all known.
    const open = places.filter(({ place }) => place.kind === 'mixed' && !place.whole).length;
    if (open > 0 && (every || offered.some((r) => plays.has(r.zone))))
      return `${count(open, 'well')} nearby ${open === 1 ? 'mixes' : 'mix'} zones we can’t all settle`;
    return offered.length === 1 && !answer.rectangle && !plays.has(one.zone)
      ? `No ${shortName(one)} wells are loaded yet`
      : `No well of the zones offered is loaded ${WITHIN}`;
  };
  const [only] = found;
  const foundNearby = (): Nearest | null => {
    const guide = 'so these wells are not a guide to what this land could make.';
    const zonesOf = new Map(
      found.flatMap((r) => wellsOf(r).map((w) => [w.uwi, shortName(r)] as const)),
    );
    const settled = wells.filter((w) => zonesOf.has(w.uwi));
    // The mixed have a table of their own, and so have the unsettled, or they are in the key.
    // With the zones not read, no table has them: they are listed here (F-576-R1-01).
    if ((mixed.length > 0 || apart || (every && rights !== null)) && !(only && found.length === 1))
      return settled.length === 0
        ? null
        : {
            ...{ name: null, wells: settled, whole: all || every, unsettled, zones: zonesOf },
            others: !not,
            note: not
              ? `Which zones are offered here is not settled, ${guide}`
              : `None is in a zone offered here, ${guide}`,
          };
    return only && found.length === 1 && (unsettled === 0 || apart || every || mixed.length > 0)
      ? {
          others: false,
          ...{ name: shortName(only), wells: wellsOf(only), whole: only.counted },
          ...{ zones: NO_ZONES, unsettled },
          note: not
            ? `Which zones are offered here is not settled, ${guide}`
            : `The ${shortName(only)} is not offered here, ${guide}`,
        }
      : {
          ...{ name: null, wells, whole: all, unsettled: 0, zones: zonesOf, others: false },
          note: `None is known to be in a zone offered here, ${guide}`,
        };
  };
  const rest = [
    ...(mixed.length === 0 ? [] : [`mixed ${String(mixed.length)}`]),
    ...(unsettled === 0 ? [] : [`not settled ${String(unsettled)}`]),
  ];
  const where =
    mixed.length > 0
      ? upper([...(found.length === 0 ? [] : [byZone(found)]), ...rest].join(', '))
      : found.length === 1 && only && unsettled === 0
        ? `All in the ${shortName(only)}${not ? '' : ', which is not offered here'}`
        : [
            ...(found.length === 0 ? [] : [`${byZone(found)}${not ? '' : ', none offered here'}`]),
            ...(unsettled === 0 ? [] : [`${String(unsettled)} whose zone is not settled`]),
          ].join('. ');
  const [title, figure] = noneThere ? noneAt() : [name, not ?? said('Not known', why())];
  const elsewhere =
    noneThere && found.length > 1 && mixed.length === 0
      ? `${byZone(found)}. ${found.length === 2 ? 'Neither' : 'None'} is offered here`
      : where;
  return none(
    title,
    figure,
    {
      ...said(atLeast(wells.length, all || every), ...(rights === null ? [] : [elsewhere])),
      ...(noneThere && { name: 'Producing in other zones' }),
    },
    rights === null
      ? [{ ...LEFT, name: 'Producing well', count: atLeast(wells.length, every) }]
      : grey(found, not ? 'not compared' : OFFERED),
    // Not while the zones are still asked for: it would change under the reader.
    not?.answer === WAITING ? null : foundNearby(),
  );
}

/** The wells the table lists: of the zone compared, else what was found. */
export const nearestOf = (page: WellsPage, zone: ZoneWells | null): Nearest | null =>
  page.kind === 'none'
    ? page.nearest
    : zone && {
        ...{ name: zone.name, wells: zone.wells, whole: zone.whole },
        ...{ zones: NO_ZONES, unsettled: page.unsettled, note: null, others: false },
      };

/** Of the wells listed, those settled in one zone: no other is set beside another (`near`, F-569-5b). */
export const settledOf = ({ name, wells, zones }: Nearest): NearWell[] =>
  name === null ? wells.filter((w) => zones.has(w.uwi)) : wells;

/** From this many wells on, the high and the low case are P10 and P90. */
export const SPREAD_OF = 10;
/** One month on production, of the wells known in it. */
export interface MonthHere {
  wells: number;
  /** Null under MIDDLE_OF wells. */
  middle: number | null;
  /** P10 and P90 from SPREAD_OF wells on, else the best and the weakest; null with no well. */
  high: number | null;
  low: number | null;
}

/** Each month by itself and in its place: one with too few wells is a gap, never an end (F-558-9-D1-01). */
export function monthsOf(lines: readonly Line[]): MonthHere[] {
  const last = lines.reduce((most, l) => Math.max(most, l.rates.length), 0);
  return Array.from({ length: last }, (_, i) => {
    const known = lines.flatMap((l) => l.rates[i] ?? []);
    const [top, foot] = known.length >= SPREAD_OF ? [0.9, 0.1] : [1, 0];
    return {
      wells: known.length,
      middle: known.length < MIDDLE_OF ? null : quantile(known, 0.5),
      high: quantile(known, top),
      low: quantile(known, foot),
    };
  });
}

/** The highest rate drawn; 0 with none. One at a time: there may be more than a call takes as arguments. */
export const highestOf = (all: readonly (readonly (number | null)[])[]) =>
  all.reduce((most, rates) => rates.reduce<number>((m, r) => Math.max(m, r ?? 0), most), 0);

export interface Decline {
  type: WellType;
  lines: Line[];
  months: MonthHere[];
  /** The play's line, when it is known. */
  play: PlayLine | null;
  /** Wells of the kind that are not drawn. */
  left: number;
  /** Wells of the kind further away than those read (`chosen.ts`). */
  further: number;
  /** The months its figures are of, in their order; empty with no middle. */
  marks: { peak: number; last: number } | null;
}

export function declineOf(
  wells: readonly NearWell[],
  production: ReadonlyMap<string, ProductionAnswer>,
  type: WellType,
  play: PlayLine | null,
  further = 0,
): Decline {
  const lines = linesOf(wells, production, type);
  const months = monthsOf(lines);
  let marks: Decline['marks'] = null;
  months.forEach(({ middle }, i) => {
    if (middle === null) return;
    const most = marks === null ? null : (months[marks.peak - 1]?.middle ?? null);
    marks = {
      peak: marks !== null && most !== null && most >= middle ? marks.peak : i + 1,
      last: i + 1,
    };
  });
  const left = wells.filter((w) => w.type === type).length - lines.length;
  return { type, lines, months, play, left, further, marks };
}

const furtherText = (n: number) =>
  `${String(n)} more ${n === 1 ? 'is' : 'are'} not read: only the closest ${String(WELLS_ASKED)} that started in the months loaded are.`;

/** Why none of them is drawn. */
export const noneDrawn = ({ type, left, further }: Decline): string =>
  [
    ...(left === 0
      ? []
      : [
          `None of the ${String(left)} ${type} ${left === 1 ? 'well' : 'wells'} here can be drawn: when they started, or what they made, is not in the months loaded.`,
        ]),
    ...(further === 0
      ? []
      : [
          left === 0
            ? `The ${type} wells here are not read: only the closest ${String(WELLS_ASKED)} wells of the zone that started in the months loaded are.`
            : furtherText(further),
        ]),
  ].join(' ');

const ORDINALS =
  'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ');
/** Under each share of the peak, its words: the approved board's, and what lies between them. */
const SHARES: readonly [number, string][] = [
  [0.1, 'Less than a tenth of'],
  [0.15, 'About an eighth of'],
  [0.18, 'About a sixth of'],
  [0.22, 'About a fifth of'],
  [0.29, 'About a quarter of'],
  [0.36, 'About a third of'],
  [0.45, 'About two fifths of'],
  [0.55, 'About half'],
  [0.63, 'About three fifths of'],
  [0.71, 'About two thirds of'],
  [0.775, 'About three quarters of'],
  [0.85, 'About four fifths of'],
  [0.95, 'About nine tenths of'],
];
export const shareOfPeak = (share: number) =>
  `${SHARES.find(([under]) => share < under)?.[1] ?? 'About the same as'} its peak`;

export const rate = (value: number) =>
  value.toLocaleString('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export interface MiddleFigure extends Figure {
  name: string;
  /** Null when it is not known: `answer` says so. */
  value: number | null;
}
const YEAR = 12;

/** The middle well at its peak, after a year and at the last month enough wells are known in. */
export function middleFigures(zone: string, decline: Decline): MiddleFigure[] {
  const { type, lines, months, play, marks } = decline;
  const name = `What a middle ${zone} ${type} well makes at its peak`;
  const known = (title: string, value: number, detail: string): MiddleFigure => ({
    ...{ name: title, value, answer: rate(value), detail: [detail] },
  });
  const few = (title: string, detail: string): MiddleFigure => ({
    ...{ name: title, value: null, answer: 'Not known', detail: [detail] },
  });
  const at = (month: number) => months[month - 1]?.middle ?? null;
  const peak = marks && at(marks.peak);
  if (!marks || peak === null)
    return [
      few(
        name,
        lines.length < MIDDLE_OF
          ? `Fewer than ${String(MIDDLE_OF)} such wells are known from their start`
          : `Fewer than ${String(MIDDLE_OF)} wells are known in any month`,
      ),
    ];
  const month = ORDINALS[marks.peak - 1];
  const across = play?.months[marks.peak - 1];
  const here = count(months[marks.peak - 1]?.wells ?? 0, 'well');
  const when = `In ${month === undefined ? `month ${String(marks.peak)}` : `its ${month} month`}, from ${here} nearby.`;
  const part = (title: string, value: number) =>
    known(title, value, peak > 0 ? shareOfPeak(value / peak) : 'None made');
  const year = at(YEAR);
  const end = at(marks.last);
  const whole = marks.last % YEAR <= 1 ? Math.floor(marks.last / YEAR) : 0;
  return [
    known(
      name,
      peak,
      across ? `${when} Across all the ${zone}, ${rate(across.middle)}` : when.slice(0, -1),
    ),
    ...(marks.peak === YEAR
      ? []
      : [
          year === null
            ? few(
                'After a year',
                `Fewer than ${String(MIDDLE_OF)} wells are known in month ${String(YEAR)}`,
              )
            : part('After a year', year),
        ]),
    // Month 13 says nothing more than a year that is known.
    ...(end === null ||
    [marks.peak, YEAR].includes(marks.last) ||
    (marks.last === YEAR + 1 && year !== null)
      ? []
      : [
          part(
            whole > 1 ? `After ${String(whole)} years` : `After ${String(marks.last)} months`,
            end,
          ),
        ]),
  ];
}

/** What the chart's "i" says: how many wells, what is not drawn, and what the dashed line is. */
export function declineAbout(
  zone: string,
  { lines, left, further, play, type }: Decline,
  production: ReadonlyMap<string, ProductionAnswer>,
  /** The first month of production loaded, `YYYY-MM`. */
  from: string | null = null,
): string {
  const of = (n: number) =>
    `${n.toLocaleString('en-CA')} ${zone} ${type} ${n === 1 ? 'well' : 'wells'}`;
  const last = lastMonth(production);
  return [
    lines.length < MIDDLE_OF
      ? `${of(lines.length)} here, too few for a middle.`
      : `The middle of the ${of(lines.length)} here (P50). P10 is the high case, P90 the low.`,
    ...(left === 0
      ? []
      : [
          `${String(left)} more ${left === 1 ? 'is' : 'are'} not drawn: when ${left === 1 ? 'it' : 'they'} started, or what ${left === 1 ? 'it' : 'they'} made, is not in the months loaded.`,
        ]),
    ...(further === 0
      ? []
      : [
          from === null
            ? furtherText(further)
            : `They are among the nearest ${String(WELLS_ASKED)} that can be compared: known to be in this one zone, and started since ${monthInFull(from)}, when the production loaded begins.`,
        ]),
    ...(!play || play.months.length === 0
      ? []
      : [
          `The dashed line is the middle of the ${of(play.wells)} in Alberta that produce now and whose start is in the months loaded; ${play.left.toLocaleString('en-CA')} more are left out.`,
        ]),
    'The late months are of wells that still produce.',
    ...(last === null ? [] : [`Production to ${monthName(last)}.`]),
  ].join(' ');
}

/** The newest month loaded for any of some wells. */
export const lastMonth = (production: ReadonlyMap<string, ProductionAnswer>) =>
  newestMonth([...production.values()]);

type Months = Asked<ReadonlyMap<string, ProductionAnswer>> | null;

/**
 * What a well last made, or why that is not said. `last` is the newest month loaded for any of the wells
 * compared: a well whose own months end before it is dated, never shown as if it were of that month.
 */
export function latestOf(
  { uwi, type }: NearWell,
  production: Months,
  last: string | null,
  /** The wells whose production is asked for; null where that is not known. */
  asked: ReadonlySet<string> | null = null,
): { known: boolean; text: string } {
  const not = (text: string) => ({ known: false, text });
  if (type === null) return not('– not known');
  if (asked && !asked.has(uwi)) return not('– not read');
  if (production?.phase === 'loading') return not(WAITING);
  const months = production?.phase === 'ready' ? production.answer.get(uwi) : undefined;
  if (!months) return not('– not loaded');
  const latest = latestRate(months, type);
  // No load looked for it: no month is known of, and none to be missing (F-575).
  if (!latest)
    return not(
      months.source.lastMonth === null && months.months.length === 0
        ? '– not loaded'
        : '– not known',
    );
  return latest.month === last
    ? { known: true, text: rateText(latest.rate, type) }
    : not(`– last ${monthName(latest.month)}`);
}

/** Every well of the zone compared, and how they were counted. */
export function nearestBox(
  at: Point,
  state: WellsState,
  { name, zones, wells, whole, unsettled, others }: Nearest,
  /** Of every well asked for, and how many of them are compared. */
  production: Months,
  asked: ReadonlySet<string> | null = null,
  comparing: number | null = null,
): RowsBox | null {
  if (state.phase !== 'ready') return null;
  const { answer } = state;
  const last = production?.phase === 'ready' ? lastMonth(production.answer) : null;
  const said = `Counted from the well list${ofDays([...answer.dates.values()])}${
    last === null ? '' : ` and production to ${monthName(last)}`
  }`;
  const loaded = answer.wells.filter((w) => kilometres(at, w.surface) <= NEAR_KM).length;
  const digits = (n: number) => n.toLocaleString('en-CA');
  const near = answer.near !== null;
  const every = allLoaded(at, answer);
  const zoned = near || name === null;
  return {
    ...{
      title: `Producing ${name === null ? '' : `${name} `}wells ${others ? 'in other zones ' : ''}${WITHIN}`,
      under: said,
      how: said,
      rounded: null,
    },
    steps: near
      ? [
          { name: `Producing wells ${WITHIN}`, value: atLeast(state.wells.length, every) },
          ...(name === null && !others
            ? []
            : [
                {
                  name: others ? 'Of them in one other zone' : `Of them in the ${name ?? ''}`,
                  value: atLeast(wells.length, whole),
                },
              ]),
          ...(comparing === null || name === null
            ? []
            : [{ name: 'The nearest that can be compared', value: digits(comparing) }]),
        ]
      : [
          { name: `Wells loaded ${WITHIN}`, value: digits(loaded) },
          { name: 'Of them listed as producing', value: digits(state.wells.length) },
          ...(unsettled === 0
            ? []
            : [{ name: 'Their zone not settled, left out', value: digits(unsettled) }]),
          ...(name === null
            ? []
            : [{ name: `Of those in the ${name}`, value: digits(wells.length) }]),
        ],
    note: whole ? null : every ? MAY_BE_MIXED : MAY_BE_MORE,
    of: digits(wells.length),
    about: `Producing in the regulator’s list, whatever month it last made something. ${AWAY} Its zone is our reading of the pool it is listed in. A rate is the volume of a month divided by its days.`,
    head: [
      ...[column('Well'), column('Company')],
      ...(zoned ? [column('Zone')] : []),
      ...[column('Makes'), number('Latest rate'), number('Away')],
    ],
    list: wells.map((w) => [
      // Whole: two holes at one place are told apart by its first and last parts.
      w.uwi,
      w.company ?? '– not given',
      ...(zoned ? [name ?? zones.get(w.uwi) ?? '– not settled'] : []),
      w.type === null ? 'Other' : TYPE_NAMES[w.type],
      latestOf(w, production, last, asked).text,
      `${w.km.toFixed(1)} km`,
    ]),
  };
}
