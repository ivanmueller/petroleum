import { Decimal } from 'decimal.js';

import { MRF_PRE_C_STAR_PCT, mrfPostCStarRate } from './royalties';

/**
 * What a parcel could be worth, worked out from a few figures a person can change (F-552-6): the
 * most that could be paid for it and still earn DISCOUNT_PCT a year. A calculator, not an appraisal:
 * oil only, VALUE_YEARS of it, before income tax, with the price and the costs held level.
 */

const Exact = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
type Num = InstanceType<typeof Exact>;

/** Barrels in a cubic metre of oil. */
export const BBL_PER_M3 = '6.2898';
/** The years of a well counted. What it makes after them is left out. */
export const VALUE_YEARS = 12;
/** What the buyer's money earns a year; a year's money is taken to come in the middle of it. */
export const DISCOUNT_PCT = '10';

const DAYS = 365;
const MILLION = 1_000_000;

/** Decimal text throughout. Money of the well and the road is in millions of dollars. */
export interface WellFigures {
  /** C$ a barrel. */
  price: string;
  /** Barrels a day over the first twelve months. */
  oil: string;
  /** How much less the second year makes than the first, per cent. */
  fallSecond: string;
  /** How much less each year after makes than the one before it, per cent. */
  fallAfter: string;
  /** What one well costs, C$ million. */
  well: string;
}
export interface ValueFigures extends WellFigures {
  /** C$ a barrel to run it. */
  running: string;
  /** Per cent of sales, all years alike. */
  royalty: string;
  /** Hectares each well needs. */
  landPerWell: string;
  /** Road, pad and pipe, C$ million, once for the parcel; null when none was given. */
  road: string | null;
}

/** Money in C$ million, as decimal text. */
export interface ParcelValue {
  barrels: string;
  sales: string;
  royalty: string;
  running: string;
  well: string;
  /** Sales less all three, in the money of their own years. */
  left: string;
  /** What the oil leaves in today's money, before the well is paid. */
  today: string;
  /** The same after the well. */
  oneWell: string;
  /** Years until the well is paid; null when it is not within VALUE_YEARS. */
  paidIn: string | null;
  wells: string;
  /** For the whole parcel; below zero when it is worth nothing. */
  most: string;
  mostPerHectare: string;
}

/** The barrels of each year. */
function yearly({ oil, fallSecond, fallAfter }: WellFigures): Num[] {
  const kept = (pct: string) => new Exact(100).minus(pct).dividedBy(100);
  const years = [new Exact(oil).times(DAYS)];
  while (years.length < VALUE_YEARS)
    years.push(
      (years.at(-1) ?? new Exact(0)).times(kept(years.length === 1 ? fallSecond : fallAfter)),
    );
  return years;
}

const sum = (list: readonly Num[]) => list.reduce((a, b) => a.plus(b), new Exact(0));
const text = (n: Num) => n.toDecimalPlaces(6).toFixed();

export function parcelValue(figures: ValueFigures, hectares: string): ParcelValue {
  const years = yearly(figures);
  const barrels = sum(years);
  const sales = barrels.times(figures.price).dividedBy(MILLION);
  const royalty = sales.times(figures.royalty).dividedBy(100);
  const running = barrels.times(figures.running).dividedBy(MILLION);
  const kept = new Exact(100)
    .minus(figures.royalty)
    .dividedBy(100)
    .times(figures.price)
    .minus(figures.running)
    .dividedBy(MILLION);
  const cash = years.map((b) => b.times(kept));
  const rate = new Exact(DISCOUNT_PCT).dividedBy(100).plus(1);
  const today = sum(cash.map((c, i) => c.dividedBy(rate.pow(i + 0.5))));
  const oneWell = today.minus(figures.well);
  const wells = new Exact(hectares).dividedBy(figures.landPerWell);
  const most = oneWell.times(wells).minus(figures.road ?? 0);

  let paidIn: Num | null = null;
  let paid = new Exact(0);
  for (const [i, c] of cash.entries()) {
    if (c.gt(0) && paid.plus(c).gte(figures.well)) {
      paidIn = new Exact(figures.well).minus(paid).dividedBy(c).plus(i);
      break;
    }
    paid = paid.plus(c);
  }
  return {
    barrels: text(barrels),
    sales: text(sales),
    royalty: text(royalty),
    running: text(running),
    well: text(new Exact(figures.well)),
    left: text(sales.minus(royalty).minus(running).minus(figures.well)),
    today: text(today),
    oneWell: text(oneWell),
    paidIn: paidIn && text(paidIn),
    wells: text(wells),
    most: text(most),
    mostPerHectare: text(most.times(MILLION).dividedBy(hectares)),
  };
}

export interface RoyaltyShare {
  /** Per cent of all the sales. */
  pct: string;
  /** The highest and the lowest rate after the well's cost; null when its sales never reach it. */
  after: { high: string; low: string } | null;
}

/**
 * The royalty of a new well as one share of its sales, under the Modernized Royalty Framework: 5%
 * until its sales reach its C*, then the rate by price and by the month's volume. The province works
 * C* out from the well's depth, length and proppant; for a well not drilled, its cost stands in for
 * it. Oil alone, so the volume is the oil's.
 */
export function royaltyShare(figures: WellFigures): RoyaltyShare | null {
  const price = new Exact(figures.price);
  if (!price.gt(0)) return null;
  const cost = new Exact(figures.well).times(MILLION);
  let sold = new Exact(0);
  let paid = new Exact(0);
  const after: Num[] = [];
  for (const barrels of yearly(figures)) {
    const sales = barrels.times(price);
    const before = Exact.max(0, Exact.min(sales, cost.minus(sold)));
    paid = paid.plus(before.times(MRF_PRE_C_STAR_PCT).dividedBy(100));
    const rest = sales.minus(before);
    if (rest.gt(0)) {
      const { ratePct } = mrfPostCStarRate(
        'oil',
        price.times(BBL_PER_M3).toDecimalPlaces(4).toFixed(),
        {
          oilM3: barrels.dividedBy(BBL_PER_M3).dividedBy(12).toDecimalPlaces(4).toFixed(),
          gasE3m3: null,
          condensateM3: null,
        },
      );
      after.push(new Exact(ratePct));
      paid = paid.plus(rest.times(ratePct).dividedBy(100));
    }
    sold = sold.plus(sales);
  }
  if (!sold.gt(0)) return null;
  return {
    pct: text(paid.dividedBy(sold).times(100)),
    after:
      after.length === 0
        ? null
        : { high: text(Exact.max(...after)), low: text(Exact.min(...after)) },
  };
}
