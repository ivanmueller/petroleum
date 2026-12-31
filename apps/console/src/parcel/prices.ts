// What the prices paid near a parcel come to (F-557-4): the figures over the chart, where each sale
// stands on it, and a scale one very high price cannot flatten. A sale whose price the results do not
// give is in none of them, never a zero.

import { median } from '../home/nearby';
import { scaleOf } from './around';
import type { SoldNear, Took } from './sources';

/** A sale over this many times the middle price is drawn at the top, and its price written out. */
const OVER = 4;

export interface PricedSale {
  sold: SoldNear[number]['sold'];
  km: number;
  price: number;
  took: Took;
}

export interface Prices {
  /** The oldest first, as they stand on the chart. */
  sales: PricedSale[];
  middle: number;
  /** Of the sales that took in every zone offered here; its middle is null when there is none. */
  same: { many: number; middle: number | null; unsettled: boolean };
  /** The newest day with a price, and the middle of that day's. */
  latest: { day: string; many: number; middle: number };
  scale: { step: number; steps: number; top: number };
  /** The prices the scale does not reach, the highest first. */
  over: number[];
}

/** Null under two prices: one is in its row, and there is nothing to set it against. */
export function pricesNear(sold: SoldNear, took: readonly Took[]): Prices | null {
  const sales = sold
    .flatMap(({ sold: p, km }, i) =>
      p.dollarsPerHectare === null
        ? []
        : [{ sold: p, km, price: Number(p.dollarsPerHectare), took: took[i] ?? null }],
    )
    .reverse();
  const middle = median(sales.map((s) => s.price));
  const day = sales.at(-1)?.sold.saleDate;
  if (sales.length < 2 || middle === null || day === undefined) return null;
  const same = sales.filter((s) => s.took === 'all').map((s) => s.price);
  const newest = sales.filter((s) => s.sold.saleDate === day).map((s) => s.price);
  const most = OVER * middle;
  const highest = Math.max(...sales.map((s) => s.price).filter((price) => price <= most));
  return {
    sales,
    middle,
    same: {
      many: same.length,
      middle: median(same),
      unsettled: sales.some((s) => s.took === null),
    },
    latest: { day, many: newest.length, middle: median(newest) ?? middle },
    // Every price can be nothing: the scale still needs a height.
    scale: scaleOf(highest > 0 ? highest : 1),
    over: sales
      .map((s) => s.price)
      .filter((price) => price > most)
      .sort((a, b) => b - a),
  };
}
