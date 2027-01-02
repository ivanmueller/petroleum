// Which wells a parcel is compared with, and what one makes by month on production (F-558-8). One set
// of rules for the Worker and the browser, so a middle well near a parcel and the play's own are worked
// out alike. A month not known is null everywhere, never zero.

import { FORMATION_PLAY_ZONES } from './formationZones';
import { zoneOfPool, zonesOfPool } from './rightsDepths';
import { isCommingledPool, ST37_FORMATIONS, type St37Formation } from './st37';

export type WellType = 'oil' | 'gas';

/** "Crude oil" is oil; "Gas", "Shale gas only" and the other gases are gas; null for any other. */
export function wellTypeOf(fluid: string | null): WellType | null {
  if (fluid === 'Crude oil') return 'oil';
  return fluid !== null && /\bgas\b|\bmethane\b/i.test(fluid) ? 'gas' : null;
}

/** The play whose pools hold a pool code, or null. */
export const playOfPool = (code: number | null): St37Formation | null =>
  code === null
    ? null
    : (Object.values(ST37_FORMATIONS).find((f) => code >= f.poolFrom && code <= f.poolTo) ?? null);

/**
 * The zone a well makes from, of those present, by its own pool: the pool's code where a play has it,
 * else the pool's name. Never by the play the well was loaded for, which also takes wells whose licence
 * only aimed at it. Null when its pool does not settle it, as for a code the AER's list does not name
 * (what its codes ending in 98 mean is not published for a well's pool, F-569-2), and always for a
 * commingled pool: its volumes are several pools' together, so it is in no one zone's figures (the
 * owner, 2027-01-02, F-569).
 */
export function zoneOfWellPool(
  pool: { poolCode: number | null; poolName: string | null },
  present: ReadonlySet<number>,
): number | null {
  const there = zonesOfWellPool(pool).filter((zone) => present.has(zone));
  return there.length === 1 ? (there[0] ?? null) : null;
}

/**
 * Every zone `zoneOfWellPool` could settle a well's pool in, whatever zones are present. Wells with the
 * same ones are always settled alike, so the wells of a zone at any place are some of these groups whole
 * (F-569-6). None for a commingled pool, or one of no zone.
 */
export function zonesOfWellPool(pool: {
  poolCode: number | null;
  poolName: string | null;
}): number[] {
  if (isCommingledPool(pool.poolName)) return [];
  const play = playOfPool(pool.poolCode);
  if (play) {
    const zone = Object.hasOwn(FORMATION_PLAY_ZONES, play.key)
      ? FORMATION_PLAY_ZONES[play.key]
      : undefined;
    return zone === undefined ? [] : [zone];
  }
  return pool.poolName === null ? [] : zonesOfPool(pool.poolName);
}

/** The zones a commingled pool brings together, of those present. */
export interface CommingledZones {
  /** Those its pools are placed in, each once, the shallowest first. */
  zones: number[];
  /** Every pool it is known to bring together is placed: else it may be in any other zone too. */
  whole: boolean;
}

/** Null for a pool that is not commingled. `members` are the names the AER's list gives for it. */
export function commingledZones(
  poolName: string | null,
  members: readonly string[],
  present: ReadonlySet<number>,
): CommingledZones | null {
  if (!isCommingledPool(poolName)) return null;
  const placed = members.map((name) => zoneOfPool(name, present));
  const zones = [...new Set(placed.filter((zone) => zone !== null))].sort((a, b) => a - b);
  return { zones, whole: placed.length > 0 && !placed.includes(null) };
}

export const MADE_PRODUCTS = ['oil', 'gas', 'condensate'] as const;
export type MadeProduct = (typeof MADE_PRODUCTS)[number];

/** A well's months as the production answers give them. */
export interface WellMonths {
  /** `YYYY-MM`, the first month its history is known from; null when it is not. */
  source: { firstMonth: string | null };
  months: readonly ({ month: string } & Record<MadeProduct, number | null>)[];
  /** Months whose line could not be read. */
  notRead: readonly string[];
}

/** `YYYY-MM` plus `n` months (n may be negative). */
export function monthPlus(month: string, n: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  const index = Number(m[1]) * 12 + Number(m[2]) - 1 + n;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const daysIn = (month: string) => {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Each month's volume of a product a calendar day; only the months it is known for. */
export function dayRates(answer: WellMonths, product: MadeProduct): Map<string, number> {
  const unread = new Set(answer.notRead);
  return new Map(
    answer.months.flatMap((m) => {
      const volume = m[product];
      return volume === null || unread.has(m.month) ? [] : [[m.month, volume / daysIn(m.month)]];
    }),
  );
}

/**
 * The first month a well is known to have produced. It is its `first` only when the well was spudded
 * after the months loaded begin, with every month before it read and known for each product it is known
 * to have made: else it may have started sooner. A product it never made is null all along.
 */
export function wellStart(spudDate: string | null, answer: WellMonths) {
  const month = answer.months
    .filter((m) => MADE_PRODUCTS.some((p) => (m[p] ?? 0) > 0))
    .reduce<string | null>((a, m) => (a !== null && a < m.month ? a : m.month), null);
  if (month === null) return null;
  const { firstMonth } = answer.source;
  const first =
    firstMonth !== null &&
    spudDate !== null &&
    spudDate >= `${firstMonth}-01` &&
    !answer.notRead.some((m) => m < month) &&
    !MADE_PRODUCTS.some(
      (p) =>
        answer.months.some((m) => (m[p] ?? 0) > 0) &&
        answer.months.some((m) => m.month < month && m[p] === null),
    );
  return { month, first };
}

/**
 * A well's rate in its first month on production, its second, and so on; null where not known. Null for
 * the well when its start is not known, or it is not known to have made any of the product.
 */
export function ratesByMonth(
  spudDate: string | null,
  answer: WellMonths,
  product: MadeProduct,
): (number | null)[] | null {
  const start = wellStart(spudDate, answer);
  if (!start?.first) return null;
  const known = dayRates(answer, product);
  if (![...known.values()].some((r) => r > 0)) return null;
  const last = [...known.keys()].reduce((a, b) => (a > b ? a : b));
  const rates: (number | null)[] = [];
  for (let { month } = start; month <= last; month = monthPlus(month, 1))
    rates.push(known.get(month) ?? null);
  return rates;
}

/** Fewer wells than this have no middle worth a line. */
export const MIDDLE_OF = 3;

/** The middle rate in each month on production, and of how many wells, for as long as MIDDLE_OF are known. */
export function middleByMonth(
  lines: readonly (readonly (number | null)[])[],
): { wells: number; middle: number }[] {
  const found: { wells: number; middle: number }[] = [];
  for (let i = 0; ; i += 1) {
    const known = lines.flatMap((rates) => rates[i] ?? []).sort((a, b) => a - b);
    if (known.length < MIDDLE_OF) return found;
    const half = Math.floor(known.length / 2);
    const upper = known[half] ?? 0;
    const middle = known.length % 2 ? upper : ((known[half - 1] ?? 0) + upper) / 2;
    found.push({ wells: known.length, middle });
  }
}

/** One of a play's wells: what settles whether it counts, and its months, null when not asked for. */
export interface PlayWell {
  type: WellType;
  spudDate: string | null;
  answer: WellMonths | null;
}

/** A play's wells of one type, each from its first month: the middle, and how many could not be in it. */
export function playByMonth(wells: readonly PlayWell[], type: WellType) {
  const all = wells.filter((w) => w.type === type);
  const lines = all.flatMap((w) => {
    const rates = w.answer && ratesByMonth(w.spudDate, w.answer, type);
    return rates ? [rates] : [];
  });
  return { wells: lines.length, left: all.length - lines.length, months: middleByMonth(lines) };
}
