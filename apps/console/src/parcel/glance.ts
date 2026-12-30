// What the Overview says (F-557), worked out from what the parcel's other parts hold: each line is an
// answer and, under it, what explains it. A line not known opens with a dash and says why; it is never
// a zero, and never taken for "nobody" or "none".

import type { Condition } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import { count } from '../home/model';
import { companyName } from '../home/names';
import { median, NEAR_KM, PAST_YEARS, perHectare } from '../home/nearby';
import type { Surroundings } from '../home/useNearby';
import { TYPE_NAMES } from './around';
import { conditionRows, coverText, type ConditionRow } from './conditions';
import { hectareText, mostText, type Worked } from './figures';
import type { Holding, Rights } from './ground';
import { middleRate, missingOf, pricesOf, rateText, type SoldNear } from './sources';
import type { SitesState, WellsState } from './useAround';

/** Words, or a tag with its colour's meaning. */
export type Piece = string | { tag: 'stop' | 'limits' | 'oil' | 'gas'; text: string };
export interface Said {
  answer: readonly Piece[];
  /** Under it; empty for nothing to add. */
  detail: readonly Piece[];
}
/** A figure, and up to two lines that explain it. */
export interface Figure {
  answer: string;
  detail: readonly string[];
}

export const WAITING = '…';
const FAILED = '– could not be loaded';
const NO_SHAPE = '– the parcel has no shape to look around';
const say = (answer: string, detail = ''): Said => ({
  answer: [answer],
  detail: detail === '' ? [] : [detail],
});
/** Nothing is known of it, or not yet: said quietly. */
export const isUnknown = (answer: string) => /^[–…]/.test(answer);
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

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
  const each = hectareText(middle);
  const notes = [
    ...(each === '–' ? [] : [`${each}/ha`]),
    ...(own ? ['with your figures'] : []),
    ...(partly ? ['not every nearby well loaded'] : []),
  ].join(', ');
  return {
    answer: mostText(middle),
    detail: [
      low && high
        ? `Low ${lowerNothing(mostText(low))}, high ${lowerNothing(mostText(high))}`
        : 'The middle case',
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
  const size = Number(parcel.hectares ?? 0);
  // To the nearest ten dollars, as the most to pay for each hectare is.
  const whole = Math.round((middle * size) / 10) * 10;
  return {
    answer: perHectare(middle),
    detail: [
      prices.length === 1 ? among : `Middle of ${among}`,
      ...(whole > 0 ? [`C$${whole.toLocaleString('en-CA')} for this parcel`] : []),
    ],
  };
}

/** The conditions that say the same of the surface, and how much of the parcel they cover together. */
function surfaceLine(
  parcel: SaleParcel,
  conditions: readonly Condition[],
  rows: readonly ConditionRow[],
  surface: 'closed' | 'limited' | 'undecided',
): Piece[] | null {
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
  if (surface === 'undecided') return [`${first.means}${on}`];
  return [{ tag: surface === 'closed' ? 'stop' : 'limits', text: first.means }, on];
}

/** What the notice's restrictions come to, the hardest first. */
export function surfaceSaid(
  parcel: SaleParcel,
  /** What they mean; null when that is not known. */
  conditions: readonly Condition[] | null,
  loading: boolean,
): Said {
  if (parcel.restrictions === null) return say('No condition listed', 'In the sale’s notice');
  if (loading) return say(WAITING);
  const rows = conditions && conditionRows(parcel, conditions);
  if (!conditions || !rows || rows.length === 0)
    return say(parcel.restrictions, 'The notice’s codes: what they mean is not loaded');
  const lines = (['closed', 'limited', 'undecided'] as const).flatMap((surface) => {
    const line = surfaceLine(parcel, conditions, rows, surface);
    return line ? [line] : [];
  });
  const [first, ...rest] = lines;
  const all = `${count(rows.length, 'condition')} in the sale’s notice`;
  if (!first) return say(rows.length === 1 && rows[0] ? rows[0].means : all);
  return {
    answer: first,
    detail:
      rest.length === 0 ? [all] : rest.flatMap((line, i) => (i === 0 ? line : [', ', ...line])),
  };
}

const placedOr = (placed: boolean, said: () => Said) => (placed ? said() : say(NO_SHAPE));
/** "Sample Energy", or "2 companies". */
const who = (names: readonly string[]) =>
  names.length === 1 ? (names[0] ?? '') : `${String(names.length)} companies`;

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
    const names = [...new Set(holdings.map((h) => h.company))];
    if (names.length === 0) return say('Nobody listed', 'No agreement in force lies over it');
    const over = `${count(holdings.length, 'agreement')} over it`;
    const offered =
      rights === null || rights.unread.length > 0 ? [] : offeredRows(rights).map((r) => r.holders);
    if (offered.length === 0 || offered.includes(null)) return say(over, `Held by ${who(names)}`);
    const inOffered = [...new Set(offered.flatMap((h) => h ?? []).map((h) => h.name))];
    if (inOffered.length === 0)
      return say(
        'Nobody listed in the zones offered',
        `${who(names)} ${names.length === 1 ? 'holds' : 'hold'} other depths`,
      );
    return say(`${who(inOffered)} listed in the zones offered`, over);
  });
}

const offeredRows = ({ rows }: Rights) =>
  rows.filter((r) => r.offered !== null && r.offered !== 'none');
/** The most zones named before the rest are only counted. */
const NAMED = 4;

export function zonesSaid(
  placed: boolean,
  phase: 'loading' | 'failed' | 'ready',
  rights: Rights | null,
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
    const names = offered
      .slice(0, NAMED)
      .map((r) => (r.offered === 'part' ? `${r.name} in part` : r.name));
    const more = offered.length - names.length;
    return say(
      `${String(offered.length)} of ${String(rights.rows.length)} zones offered`,
      `${names.join(', ')}${more > 0 ? ` and ${String(more)} more` : ''}`,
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
    const kinds = (['oil', 'gas'] as const).flatMap((type): Piece[] => {
      const n = wells.filter((w) => w.type === type).length;
      return n === 0 ? [] : [{ tag: type, text: `${String(n)} ${type}` }];
    });
    const middle = middleRate(state);
    const words = [
      ...(middle
        ? [
            `The middle ${TYPE_NAMES[middle.type].toLowerCase()} well makes ${rateText(middle.middle, middle.type)}`,
          ]
        : []),
      ...(missing === null ? [] : [middle ? missing : upper(missing)]),
    ].join('; ');
    return {
      answer: [`${String(wells.length)} producing ${near}`],
      detail: words === '' ? kinds : [...kinds, words],
    };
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
