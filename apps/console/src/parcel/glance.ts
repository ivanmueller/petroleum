// What the Overview says (F-557), worked out from what the parcel's other parts hold: each line is an
// answer and, under it, what explains it. A line not known opens with a dash and says why; it is never
// a zero, and never taken for "nobody" or "none".

import type { Condition } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import { count, daysUntil, fullDay, isSold, named, type Day } from '../home/model';
import { companyName } from '../home/names';
import { dollars, median, NEAR_KM, PAST_YEARS, perHectare } from '../home/nearby';
import type { Surroundings } from '../home/useNearby';
import { TYPE_NAMES } from './around';
import { closedQuarters, conditionRows, coverText, type ConditionRow } from './conditions';
import { mostText, type Worked } from './figures';
import { DUVERNAY } from './firstYear';
import { companiesOf, type Holding, type Rights, type ZoneRow } from './ground';
import { middleRate, missingOf, pricesOf, rateText, type SoldNear } from './sources';
import type { SitesState, WellsState } from './useAround';
import { depthsNamed, FEW } from './zoneList';

/** An answer, and under it what explains it; empty for nothing to add. */
export interface Said {
  answer: string;
  detail: string;
  /** Beside what could stop a bid: it can, nothing here does, or neither is known. */
  mark?: 'bad' | 'good' | 'flat';
}
/** A figure, and the lines that explain it. */
export interface Figure {
  answer: string;
  detail: readonly string[];
}

export const WAITING = '…';
export const FAILED = '– could not be loaded';
export const NO_SHAPE = '– the parcel has no shape to look around';
const say = (answer: string, detail = '', mark: Said['mark'] = 'flat'): Said => ({
  ...{ answer, detail, mark },
});
/** "a", "a and b", "a, b and c". */
export const listed = (words: readonly string[]) =>
  words.length < 2
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
/** Nothing is known of it, or not yet: said quietly. */
export const isUnknown = (answer: string) => /^[–…]/.test(answer);
export const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function worthFigure({
  worked,
  waits,
  own,
  partly,
}: {
  worked: Pick<Worked, 'low' | 'middle' | 'high'>;
  waits: boolean;
  /** With figures typed under Value. */
  own: boolean;
  /** Not every nearby well's production was loaded. */
  partly: boolean;
}): Figure {
  const { low, middle, high } = worked;
  if (middle === null)
    return { answer: waits ? WAITING : '– needs figures typed under Value', detail: [] };
  const notes = [
    ...(own ? ['with your figures'] : []),
    ...(partly ? ['not every nearby well loaded'] : []),
  ].join(', ');
  return {
    answer: mostText(middle),
    detail: [
      `Calculator estimate. ${
        low && high
          ? `Low ${lowerNothing(mostText(low))}, high ${lowerNothing(mostText(high))}`
          : 'The nearby wells give no low or high'
      }`,
      ...(notes === '' ? [] : [upper(notes)]),
    ],
  };
}
const lowerNothing = (text: string) => (text === 'Nothing' ? 'nothing' : text);

export function priceFigure(parcel: SaleParcel, near: Surroundings, sold: SoldNear): Figure {
  if (near.phase !== 'ready')
    return { answer: near.phase === 'loading' ? WAITING : FAILED, detail: [] };
  const cut = near.cut ? ', of a list cut short' : '';
  const where = `within ${String(NEAR_KM)} km in ${String(PAST_YEARS)} years${cut}`;
  if (sold.length === 0) return { answer: 'No parcel sold', detail: [upper(where)] };
  const prices = pricesOf(sold);
  const middle = median(prices);
  if (middle === null)
    return { answer: '– no price given', detail: [`${count(sold.length, 'sale')} ${where}`] };
  const without = sold.length - prices.length;
  const among = `${count(prices.length, 'sale')} in ${String(PAST_YEARS)} years${
    without > 0 ? `, ${String(without)} more with no price` : ''
  }${cut}`;
  const from = prices.length === 1 ? `from ${among}` : `the middle of ${among}`;
  if (parcel.hectares === null)
    return { answer: perHectare(middle), detail: [upper(from), 'This parcel’s size is not given'] };
  const whole = landTotal(
    sold.flatMap((s) => s.sold.dollarsPerHectare ?? []),
    parcel.hectares,
  );
  return {
    answer: whole > 0n ? `C$${whole.toLocaleString('en-CA')}` : 'Under C$10',
    detail: [`${perHectare(middle)}, ${from}`],
  };
}

const PLACES = 6;
/** Decimal text as a whole number of its millionths: nothing is lost to a binary fraction. */
function millionths(text: string): bigint {
  const [whole = '', part = ''] = text.split('.');
  return BigInt(whole + part.slice(0, PLACES).padEnd(PLACES, '0'));
}
/**
 * The middle price times the hectares, to the nearest ten dollars, half up. Rounded once, from the exact
 * product: of two middle prices it keeps the sum, not a rounded half.
 */
export function landTotal(prices: readonly string[], size: string): bigint {
  const sorted = prices.map(millionths).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const half = Math.floor(sorted.length / 2);
  const last = sorted[half] ?? 0n;
  const twice = sorted.length % 2 ? last * 2n : (sorted[half - 1] ?? 0n) + last;
  // Twice the product, in the millionths of both.
  const ten = 20n * 10n ** BigInt(2 * PLACES);
  return ((twice * millionths(size) + ten / 2n) / ten) * 10n;
}

/** The day bids close; once it is over, how it ended (the owner, 2026-12-31). */
export function bidsFigure(parcel: SaleParcel, today: Day): Figure & { name: string } {
  const day = { answer: fullDay(parcel.saleDate) };
  const left = daysUntil(parcel.saleDate, today);
  if (parcel.status === null && left >= 0)
    return {
      ...day,
      name: 'Bids close',
      detail: [left === 0 ? 'Today' : `In ${count(left, 'day')}`],
    };
  // Withdrawn before its day: nothing has closed yet.
  const name = left > 0 ? 'Sale day' : 'Bids closed';
  if (parcel.status === null) return { ...day, name, detail: ['No result yet'] };
  if (!isSold(parcel)) return { ...day, name, detail: [named(parcel.status)] };
  const { bonus, dollarsPerHectare: each, buyers } = parcel;
  return {
    ...day,
    name,
    detail: [
      `${bonus === null ? 'Sold, total not given' : `Sold for C$${dollars(Number(bonus))}`}, ${
        each === null ? 'price per hectare not given' : perHectare(Number(each))
      }`,
      buyers === null ? 'Buyer not given' : `Buyer: ${companyName(buyers)}`,
    ],
  };
}

/** The conditions that say the same of the surface, and how much of the parcel they cover together. */
function surfaceLine(
  parcel: SaleParcel,
  conditions: readonly Condition[],
  rows: readonly ConditionRow[],
  surface: 'closed' | 'limited' | 'undecided',
): string | null {
  const of = rows.filter((r) => r.surface === surface);
  const [first] = of;
  if (!first) return null;
  const codes = new Set(of.flatMap((r) => r.codes));
  const own = conditions.filter((c) => codes.has(c.code));
  const covers = own.some((c) => c.all)
    ? 'All of it'
    : coverText(
        parcel,
        own.flatMap((c) => c.land),
        own.flatMap((c) => c.part),
      );
  const on = ` on ${covers === '– not given' ? 'some of it' : lower(covers)}`;
  return `${first.means}${on}`;
}

const NUMBERS = ['no', 'one', 'two', 'three'];
/** What the notice's restrictions come to, the hardest first. */
export function surfaceSaid(
  parcel: SaleParcel,
  /** What they mean; null when that is not known. */
  conditions: readonly Condition[] | null,
  loading: boolean,
): Said {
  if (parcel.restrictions === null)
    return say('No surface condition is listed', 'In the sale’s notice', 'good');
  if (loading) return say(WAITING);
  const rows = conditions && conditionRows(parcel, conditions);
  if (!conditions || !rows || rows.length === 0)
    return say(parcel.restrictions, 'The notice’s codes: what they mean is not loaded');
  const lines = (['closed', 'limited', 'undecided'] as const).flatMap(
    (surface) => surfaceLine(parcel, conditions, rows, surface) ?? [],
  );
  const [first, ...rest] = lines;
  const all = `${count(rows.length, 'condition')} in the sale’s notice`;
  if (first === undefined) return say(rows.length === 1 && rows[0] ? rows[0].means : all);
  // One whose words are not known may be the hardest of them: it is never passed over.
  const odd = rows.filter((r) => r.surface === null).length;
  const also = [
    ...rest,
    ...(odd > 0 ? [`${count(odd, 'condition')} whose effect on the surface is not known`] : []),
  ];
  const detail = also.length === 0 ? all : upper(also.map(lower).join(', '));
  if (rows[0]?.surface !== 'closed') return say(first, detail);
  const quarters = closedQuarters(parcel, conditions);
  const left = quarters ? quarters.of - quarters.closed : 0;
  if (!quarters || left === 0) return say(first, detail, 'bad');
  return say(
    `No surface access on ${String(quarters.closed)} of ${String(quarters.of)} quarters`,
    quarters.limited
      ? `The other ${NUMBERS[left] ?? String(left)} can be used, with limits`
      : detail,
    'bad',
  );
}

const placedOr = (placed: boolean, said: () => Said) => (placed ? said() : say(NO_SHAPE));
/** "Sample Energy", or "2 companies". */
export const who = (names: readonly string[]) =>
  names.length === 1 ? (names[0] ?? '') : `${String(names.length)} companies`;

const heldBy = (names: readonly string[], notGiven: number) =>
  [
    ...(names.length === 0 ? [] : [`Held by ${who(names)}`]),
    ...(notGiven === 0
      ? []
      : [`${count(notGiven, 'agreement')} ${notGiven === 1 ? 'has' : 'have'} no holder given`]),
  ].join('. ');

/** Who holds the zones offered; only when every one of them is settled is nobody said. */
export function heldSaid(
  placed: boolean,
  phase: 'loading' | 'failed' | 'ready',
  holdings: readonly Holding[] | null,
  rights: Rights | null,
): Said {
  return placedOr(placed, () => {
    if (phase !== 'ready') return say(phase === 'loading' ? WAITING : FAILED);
    if (holdings === null) return say('– the land held is not loaded whole here');
    const { names, notGiven } = companiesOf(holdings);
    if (holdings.length === 0)
      return say(
        'Nobody is listed as holding this land',
        'No agreement in force lies over it, at any depth',
        'good',
      );
    const over = `${count(holdings.length, 'agreement')} over this land`;
    const offered =
      rights === null || rights.unread.length > 0 ? [] : offeredRows(rights).map((r) => r.holders);
    if (offered.length === 0 || offered.includes(null))
      return say(
        over,
        `${heldBy(names, notGiven)}. Whether they reach the zones offered is not settled`,
      );
    const zones = rights === null ? [] : offeredRows(rights).map((r) => r.zone);
    const inOffered = holdings.filter(({ reach }) =>
      zones.some((zone) => (reach?.get(zone) ?? 'none') !== 'none'),
    );
    if (inOffered.length === 0)
      return say(
        'Nobody is listed as holding the zones offered',
        notGiven > 0
          ? `Other depths on this land are held. ${heldBy(names, notGiven)}`
          : `${who(names)} ${names.length === 1 ? 'holds' : 'hold'} other depths on this land`,
        'good',
      );
    const there = companiesOf(inOffered);
    if (there.names.length === 0)
      return say(
        `${count(there.notGiven, 'agreement')} ${there.notGiven === 1 ? 'reaches' : 'reach'} into the zones offered`,
        'No holder given',
        'bad',
      );
    return say(
      `${who(there.names)} ${there.names.length === 1 ? 'is' : 'are'} listed in the zones offered`,
      there.notGiven === 0 ? over : `${over}. ${heldBy([], there.notGiven)}`,
      'bad',
    );
  });
}

export const offeredRows = ({ rows }: Rights) =>
  rows.filter((r) => r.offered !== null && r.offered !== 'none');
/** The one of them most wells nearby produce from: only when every well in each of them is counted. */
function leading(offered: readonly ZoneRow[]): ZoneRow | null {
  if (offered.length === 1) return offered[0] ?? null;
  if (!offered.every((r) => r.counted)) return null;
  const [first, second] = [...offered].sort((a, b) => (b.wells ?? 0) - (a.wells ?? 0));
  return first && (first.wells ?? 0) > (second?.wells ?? 0) ? first : null;
}
/** As everyone calls it: the Survey's zone is the Duvernay with the Muskwa beside it. */
export const commonName = (r: ZoneRow) => (r.zone === DUVERNAY ? 'Duvernay' : r.name);
const calledIn = (r: ZoneRow) => `${r.offered === 'part' ? 'part of ' : ''}the ${commonName(r)}`;
/** The most zones named before the rest are only counted. */
export const NAMED = 4;

/** "Viking, Spirit River and part of the Nikanassin", and how many more. */
export function zoneNames(rows: readonly ZoneRow[]): string {
  const names = rows.slice(0, NAMED).map((r) => (r.offered === 'part' ? calledIn(r) : r.name));
  const more = rows.length - names.length;
  return upper(listed([...names, ...(more > 0 ? [`${String(more)} more`] : [])]));
}

export function zonesSaid(
  placed: boolean,
  phase: 'loading' | 'failed' | 'ready',
  rights: Rights | null,
  /** The notice's own, one statement a tract. */
  words: readonly string[] = [],
): Said {
  return placedOr(placed, () => {
    if (rights === null)
      return phase === 'loading'
        ? say(WAITING)
        : phase === 'failed'
          ? say(FAILED)
          : say('– not known', 'The survey’s model of the ground is not loaded for this land');
    if (rights.unread.length > 0)
      return say('– not settled', 'The notice’s words could not be set against the zones here');
    const offered = offeredRows(rights);
    if (offered.length === 0) return say('No zone here is offered');
    const lead = leading(offered);
    // Of many, the depths the notice names say more than a list of names (F-566).
    const depths =
      offered.length > FEW && offered.every((r) => r.offered === 'all') ? depthsNamed(words) : null;
    const others = offered.filter((r) => r !== lead);
    return say(
      `${String(offered.length)} of ${String(rights.rows.length)} zones${
        lead === null
          ? ' offered'
          : `, ${calledIn(lead)}${offered.length === 1 ? '' : ' among them'}`
      }`,
      depths ?? zoneNames(others) + (lead !== null && others.length > 0 ? ' too' : ''),
    );
  });
}

export function wellsSaid(placed: boolean, state: WellsState): Said {
  return placedOr(placed, () => {
    if (state.phase !== 'ready') return say(state.phase === 'loading' ? WAITING : FAILED);
    const near = `within ${String(NEAR_KM)} km`;
    const { wells } = state;
    const missing = missingOf(state);
    if (wells.length === 0)
      return state.answer.dates.size === 0
        ? say('– no wells have been loaded yet')
        : say(`No producing well loaded ${near}`, missing === null ? '' : upper(missing));
    const kinds = (['oil', 'gas', null] as const).flatMap((type) => {
      const n = wells.filter((w) => w.type === type).length;
      return n === 0 ? [] : [`${String(n)} ${type ?? 'of another kind'}`];
    });
    const middle = middleRate(state);
    return say(
      `${count(wells.length, 'producing well')} ${near}`,
      [
        listed(kinds),
        ...(middle
          ? [
              `The middle ${TYPE_NAMES[middle.type].toLowerCase()} well makes ${rateText(middle.middle, middle.type)}`,
            ]
          : []),
        ...(missing === null ? [] : [upper(missing)]),
      ].join('. '),
    );
  });
}

const SITE_NAMES = {
  oil: 'an oil battery',
  bitumen: 'a bitumen battery',
  gas: 'a gas battery',
  plant: 'a gas plant',
} as const;

export function siteSaid(placed: boolean, sites: SitesState): Said {
  return placedOr(placed, () => {
    if (sites.phase !== 'ready') return say(sites.phase === 'loading' ? WAITING : FAILED);
    if (sites.found === null) return say('– no list of sites has been loaded');
    const { near, whole } = sites.found;
    const [nearest] = near;
    if (!nearest)
      return whole
        ? say(`No producing site within ${String(NEAR_KM)} km`, 'In the list loaded')
        : say('– the list of sites loaded does not reach all of the land around');
    const { name, operator, gathers } = nearest.site;
    const named = [name, operator].flatMap((n) => (n === null ? [] : [companyName(n)]));
    return say(
      `${nearest.km.toFixed(1)} km to ${SITE_NAMES[gathers]}`,
      upper([...named, ...(whole ? [] : ['the nearest in the part loaded'])].join(', ')),
    );
  });
}
