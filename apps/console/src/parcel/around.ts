// What a parcel's page works out from the records around it (F-550): its producing wells, what each
// makes now, when it started, and their volumes set side by side by month on production. No record of
// its own. A month not known is null everywhere, never zero.

import type { AroundWell, AroundWells, NearSites } from '../api/around';
import type { SaleParcel } from '../api/landSales';
import type { Box } from '../wells/answer';
import { addMonths, type ProductionAnswer } from '../wells/production';
import { isSold } from '../home/model';
import { companyName, zoneName } from '../home/names';
import { kilometres, median, middleOf, NEAR_KM, type Point } from '../home/nearby';

export type WellType = 'oil' | 'gas';
export const TYPE_NAMES = { oil: 'Oil', gas: 'Gas' } as const;

export interface NearWell {
  uwi: string;
  company: string | null;
  /** From the regulator's word for what it produces; null for any other. */
  type: WellType | null;
  /** The pool it produces from, or the play it was loaded for. */
  zone: string | null;
  spudDate: string | null;
  at: Point;
  path: Point[] | null;
  km: number;
}

/** The square that holds the circle of NEAR_KM around a point, a little over. */
export function boxAround([x, y]: Point): Box {
  const up = (NEAR_KM / 111) * 1.01;
  const across = up / Math.cos(((Math.abs(y) + up) * Math.PI) / 180);
  return { west: x - across, south: y - up, east: x + across, north: y + up };
}

export const GATHERS = { oil: 'Oil', bitumen: 'Bitumen', gas: 'Gas' } as const;

/** The producing sites within NEAR_KM of a point, the closest first; `whole` when all of it is loaded. */
export function sitesNear(at: Point, { area, sites }: NearSites) {
  const { west, south, east, north } = boxAround(at);
  return {
    whole: area.west <= west && area.south <= south && area.east >= east && area.north >= north,
    near: sites
      .map((site) => ({ site, km: kilometres(at, site.at) }))
      .filter(({ km }) => km <= NEAR_KM)
      .sort((a, b) => a.km - b.km || a.site.id.localeCompare(b.site.id)),
  };
}

/** "Crude oil" is oil; "Gas", "Shale gas only" and the other gases are gas. */
function typeOf(fluid: string | null): WellType | null {
  if (fluid === 'Crude oil') return 'oil';
  return fluid !== null && /\bgas\b|\bmethane\b/i.test(fluid) ? 'gas' : null;
}

/** The producing wells whose surface hole is within NEAR_KM of a point, the closest first. */
export function wellsNear(at: Point, answer: AroundWells): NearWell[] {
  const zoneOf = (w: AroundWell) => {
    if (w.poolName !== null) return zoneName(w.poolName);
    return w.formation === null ? null : (answer.plays.get(w.formation) ?? null);
  };
  return answer.wells
    .filter((w) => w.statusClass === 'producing')
    .map((w) => ({
      uwi: w.uwi,
      company: w.licensee === null ? null : companyName(w.licensee),
      type: typeOf(w.fluid),
      zone: zoneOf(w),
      spudDate: w.spudDate,
      at: w.surface,
      path: w.path,
      km: kilometres(at, w.surface),
    }))
    .filter((w) => w.km <= NEAR_KM)
    .sort((a, b) => a.km - b.km || a.uwi.localeCompare(b.uwi));
}

/** "00/11-23-030-27W4/2" as "11-23-030-27W4": where it is, without which hole it is. */
export const shortUwi = (uwi: string) => /^\w{2}\/(.+)\/\w$/.exec(uwi)?.[1] ?? uwi;

export type Product = 'oil' | 'gas' | 'condensate';
export const PRODUCTS = {
  oil: { name: 'Oil', unit: 'm³/d', of: 'oil' },
  gas: { name: 'Gas', unit: 'e³m³/d', of: 'gas' },
  condensate: { name: 'Condensate', unit: 'm³/d', of: 'gas' },
} as const satisfies Record<Product, { name: string; unit: string; of: WellType }>;

const daysIn = (month: string) => {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Each month's volume of a product a calendar day; only the months it is known for. */
function ratesOf(answer: ProductionAnswer, product: Product): Map<string, number> {
  const unread = new Set(answer.notRead);
  return new Map(
    answer.months.flatMap((m) => {
      const volume = m[product];
      return volume === null || unread.has(m.month) ? [] : [[m.month, volume / daysIn(m.month)]];
    }),
  );
}

/** The newest month a well's own product is known for, a calendar day; null when there is none. */
export function latestRate(answer: ProductionAnswer, type: WellType) {
  const rates = [...ratesOf(answer, type)].sort(([a], [b]) => b.localeCompare(a));
  const [newest] = rates;
  if (!newest) return null;
  const [month, rate] = newest;
  return { month, rate, current: month === answer.source.lastMonth };
}

const HYDROCARBONS = ['oil', 'gas', 'condensate'] as const;

/**
 * The first month a well is known to have produced. It is its `first` only when the well was spudded
 * after the months loaded begin, with every month before it read and known for each product it is known
 * to have made: else it may have started sooner. A product it never made is null all along.
 */
export function startOf(well: NearWell, answer: ProductionAnswer) {
  const month = answer.months
    .filter((m) => (m.oil ?? 0) > 0 || (m.gas ?? 0) > 0 || (m.condensate ?? 0) > 0)
    .reduce<string | null>((a, m) => (a !== null && a < m.month ? a : m.month), null);
  if (month === null) return null;
  const { firstMonth } = answer.source;
  const first =
    firstMonth !== null &&
    well.spudDate !== null &&
    well.spudDate >= `${firstMonth}-01` &&
    !answer.notRead.some((m) => m < month) &&
    !HYDROCARBONS.some(
      (p) =>
        answer.months.some((m) => (m[p] ?? 0) > 0) &&
        answer.months.some((m) => m.month < month && m[p] === null),
    );
  return { month, first };
}

export interface Line {
  uwi: string;
  /** The rate in its first month on production, its second, and so on; null where not known. */
  rates: (number | null)[];
}

/** The wells of a product from their first month on production; one whose start is not known is left out. */
export function linesOf(
  wells: readonly NearWell[],
  production: ReadonlyMap<string, ProductionAnswer>,
  product: Product,
): Line[] {
  return wells.flatMap((well) => {
    const answer = production.get(well.uwi);
    if (!answer || well.type !== PRODUCTS[product].of) return [];
    const start = startOf(well, answer);
    if (!start?.first) return [];
    const known = ratesOf(answer, product);
    if (![...known.values()].some((r) => r > 0)) return [];
    const last = [...known.keys()].reduce((a, b) => (a > b ? a : b));
    const rates: (number | null)[] = [];
    for (let month = start.month; month <= last; month = addMonths(month, 1))
      rates.push(known.get(month) ?? null);
    return [{ uwi: well.uwi, rates }];
  });
}

/** Fewer wells than this have no middle worth a line. */
export const MIDDLE_OF = 3;

/** The middle rate in each month on production, for as long as MIDDLE_OF wells are known in it. */
export function middleOfLines(lines: readonly Line[]): number[] {
  const middle: number[] = [];
  for (let i = 0; ; i += 1) {
    const known = lines.flatMap(({ rates }) => {
      const rate = rates[i] ?? null;
      return rate === null ? [] : [rate];
    });
    const value = known.length < MIDDLE_OF ? null : median(known);
    if (value === null) return middle;
    middle.push(value);
  }
}

/** How many wells have each value, the most first; the ones past `most` as one. */
export function sharesOf(values: readonly (string | null)[], most: number) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v ?? '– not given', (counts.get(v ?? '– not given') ?? 0) + 1);
  const all = [...counts]
    .map(([name, wells]) => ({ name, wells }))
    .sort((a, b) => b.wells - a.wells || a.name.localeCompare(b.name));
  if (all.length <= most) return all;
  const rest = all.slice(most - 1);
  return [
    ...all.slice(0, most - 1),
    { name: `${String(rest.length)} others`, wells: rest.reduce((n, r) => n + r.wells, 0) },
  ];
}

/** The parcels sold within NEAR_KM of this one, the newest sale first and then the closest. */
export function soldNear(parcel: SaleParcel, past: readonly SaleParcel[]) {
  const at = middleOf(parcel);
  if (!at) return [];
  return past
    .flatMap((sold) => {
      const there = middleOf(sold);
      const km = there && kilometres(at, there);
      return km !== null && km <= NEAR_KM && isSold(sold) && sold.id !== parcel.id
        ? [{ sold, km }]
        : [];
    })
    .sort((a, b) => b.sold.saleDate.localeCompare(a.sold.saleDate) || a.km - b.km);
}
