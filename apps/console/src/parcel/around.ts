// What a parcel's page works out from the records around it (F-550): its producing wells, what each
// makes now, when it started, and their volumes set side by side by month on production. No record of
// its own. A month not known is null everywhere, never zero.

import {
  dayRates,
  isProducer,
  middleByMonth,
  MIDDLE_OF,
  playOfPool,
  ratesByMonth,
  wellStart,
  wellTypeOf,
  type WellType,
} from '@grain/domain';

import type { AroundWell, AroundWells, NearSites } from '../api/around';
import type { SaleParcel } from '../api/landSales';
import type { Box } from '../wells/answer';
import type { ProductionAnswer } from '../wells/production';
import { isSold } from '../home/model';
import { companyName, zoneName } from '../home/names';
import { kilometres, middleOf, NEAR_KM, type Point } from '../home/nearby';

export { MIDDLE_OF, type WellType };
export const TYPE_NAMES = { oil: 'Oil', gas: 'Gas' } as const;

export interface NearWell {
  uwi: string;
  company: string | null;
  /** From the regulator's word for what it produces; null for any other. */
  type: WellType | null;
  /** The play or the pool it produces from, in words; null when its pool is not given. */
  zone: string | null;
  /** The regulator's pool, which settles its zone (`zoneOfWellPool`). */
  poolCode: number | null;
  poolName: string | null;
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

/** The kinds of site, in words. */
export const SITE_KINDS = {
  oil: 'Oil battery',
  bitumen: 'Bitumen battery',
  gas: 'Gas battery',
  plant: 'Gas plant',
} as const;

/**
 * The producing sites within NEAR_KM of a point, the closest first, and in `all` the gas plants with
 * them; `whole` when all of it is loaded.
 */
export function sitesNear(at: Point, { area, sites, plants }: NearSites) {
  const { west, south, east, north } = boxAround(at);
  return {
    whole: area.west <= west && area.south <= south && area.east >= east && area.north >= north,
    near: closest(at, sites),
    all: closest(at, [...sites, ...plants]),
  };
}

const closest = (at: Point, sites: NearSites['sites']) =>
  sites
    .map((site) => ({ site, km: kilometres(at, site.at) }))
    .filter(({ km }) => km <= NEAR_KM)
    .sort((a, b) => a.km - b.km || a.site.id.localeCompare(b.site.id));

/** The producing wells whose surface hole is within NEAR_KM of a point, the closest first. */
export function wellsNear(at: Point, answer: AroundWells): NearWell[] {
  const nameOf = ({ poolCode, poolName }: AroundWell) =>
    playOfPool(poolCode)?.name ?? (poolName === null ? null : zoneName(poolName));
  return answer.wells
    .filter((w) => isProducer(w))
    .map((w) => ({
      uwi: w.uwi,
      company: w.licensee === null ? null : companyName(w.licensee),
      type: wellTypeOf(w.fluid),
      zone: nameOf(w),
      poolCode: w.poolCode,
      poolName: w.poolName,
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

/** The newest month a well's own product is known for, a calendar day; null when there is none. */
export function latestRate(answer: ProductionAnswer, type: WellType) {
  const rates = [...dayRates(answer, type)].sort(([a], [b]) => b.localeCompare(a));
  const [newest] = rates;
  if (!newest) return null;
  const [month, rate] = newest;
  return { month, rate, current: month === answer.source.lastMonth };
}

/** The first month a well is known to have produced (`wellStart`). */
export const startOf = (well: NearWell, answer: ProductionAnswer) =>
  wellStart(well.spudDate, answer);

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
    const rates = ratesByMonth(well.spudDate, answer, product);
    return rates ? [{ uwi: well.uwi, rates }] : [];
  });
}

/** The middle rate in each month on production, for as long as MIDDLE_OF wells are known in it. */
export const middleOfLines = (lines: readonly Line[]): number[] =>
  middleByMonth(lines.map(({ rates }) => rates)).map(({ middle }) => middle);

/**
 * What is read first of the middle rate: its highest month (a first month is often only part of one),
 * the twelfth, and the last that enough wells are known in.
 */
export function figuresOf(
  middle: readonly number[],
): { name: string; month: number; rate: number }[] {
  const peak = middle.indexOf(Math.max(...middle)) + 1;
  return [...new Set([peak, 12, middle.length])]
    .sort((a, b) => a - b)
    .flatMap((n) => {
      const rate = middle[n - 1];
      const month = `month ${String(n)}`;
      return rate === undefined
        ? []
        : [{ name: n === peak ? `Peak, ${month}` : month.replace('m', 'M'), month: n, rate }];
    });
}

/** The first round line at or over the highest rate, in a step that makes four lines of it at most. */
export function scaleOf(highest: number) {
  const rough = highest / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * size >= rough) ?? 10) * size;
  const steps = Math.ceil(highest / step);
  return { step, steps, top: step * steps };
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
