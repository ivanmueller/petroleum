// The figures a parcel's value is worked out from (F-552-6): what each starts at, what was typed over
// it, and what they come to. The sums are the domain package's (`parcelValue.ts`).

import { BBL_PER_M3, parcelValue, royaltyShare, type ParcelValue } from '@grain/domain';

import type { OilPrices } from '../api/prices';
import type { SaleParcel } from '../api/landSales';
import { DUVERNAY, zonesOffered, type FirstYear } from './firstYear';
import { DUVERNAY_FIGURES } from './slides';

export const FIGURES = [
  { key: 'price', name: 'Oil price', unit: 'C$/bbl' },
  { key: 'oil', name: 'First-year oil', unit: 'bbl/d' },
  { key: 'fallSecond', name: 'Fall in year two', unit: '%' },
  { key: 'fallAfter', name: 'Fall each year after', unit: '% a year' },
  { key: 'well', name: 'Cost of one well', unit: 'C$ million' },
  { key: 'running', name: 'Running cost', unit: 'C$/bbl' },
  { key: 'royalty', name: 'Royalty', unit: '% of sales' },
  { key: 'landPerWell', name: 'Land each well needs', unit: 'ha' },
  { key: 'road', name: 'Extra costs', unit: 'C$ million' },
] as const;
export type FigureKey = (typeof FIGURES)[number]['key'];
/** What stands in each field, as text; one not there is empty. */
export type Typed = Partial<Record<FigureKey, string>>;

/** The figures that may be nothing at all; a price, a well or its land may not. */
const MAY_BE_ZERO: ReadonlySet<FigureKey> = new Set([
  'fallSecond',
  'fallAfter',
  'running',
  'royalty',
  'road',
]);
const PER_CENT: ReadonlySet<FigureKey> = new Set(['fallSecond', 'fallAfter', 'royalty']);

/** A number as typed, "1,250.5" too, as decimal text; null for anything else, or out of the figure's reach. */
export function readFigure(key: FigureKey, text: string): string | null {
  const t = text.trim();
  if (!/^(\d{1,7}|\d{1,3}(,\d{3}){1,2})?(\.\d{1,6})?$/.test(t) || !/\d/.test(t)) return null;
  const plain = t.replaceAll(',', '');
  const value = Number(plain);
  if (value === 0 && !MAY_BE_ZERO.has(key)) return null;
  if (value > 100 && PER_CENT.has(key)) return null;
  return plain.startsWith('.') ? `0${plain}` : plain;
}

const fixed = (n: number, places: number) => String(Number(n.toFixed(places)));

export const newestPrice = (prices: OilPrices | null) => prices?.months.at(-1) ?? null;
/** The month's price a barrel. */
export const perBarrel = (perM3: string) => (Number(perM3) / Number(BBL_PER_M3)).toFixed(2);

/** It offers rights in the Duvernay, which the companies' figures are for. */
export const isDuvernay = (parcel: SaleParcel) => zonesOffered(parcel)?.has(DUVERNAY) ?? false;

/** What each figure starts at, but the royalty, which follows the others; one not known is not there. */
export function startsOf(
  parcel: SaleParcel,
  first: FirstYear | null,
  prices: OilPrices | null,
): Typed {
  const price = newestPrice(prices);
  const { well, running, land } = DUVERNAY_FIGURES;
  return {
    ...(price && { price: perBarrel(price.price) }),
    ...(first?.middle && { oil: fixed(first.middle, 0) }),
    ...(first?.second && { fallSecond: fixed(first.second.pct, 0) }),
    ...(first?.after && { fallAfter: fixed(first.after.pct, 0) }),
    ...(isDuvernay(parcel) && {
      well: well.value,
      running: running.value,
      landPerWell: land.value,
    }),
  };
}

const same = (a: string | null, b: string | null) =>
  a !== null && b !== null && Number(a) === Number(b);

/** The figures typed, less one of them. */
export const without = (typed: Typed, key: FigureKey) =>
  Object.fromEntries(Object.entries(typed).filter(([k]) => k !== key)) as Typed;

/** What of a draft is the person's own: a field left empty, or at its standard figure, is not. */
export function ownOf(draft: Typed, starts: Typed): Typed {
  const own: Typed = {};
  for (const { key } of FIGURES) {
    const text = draft[key]?.trim() ?? '';
    if (text !== '' && !same(readFigure(key, text), readFigure(key, starts[key] ?? '')))
      own[key] = text;
  }
  return own;
}

export interface Worked {
  /** What stands in each field. */
  shown: Record<FigureKey, string>;
  /** The figures typed that are not a number they can be. */
  wrong: ReadonlySet<FigureKey>;
  /** The figures still needed, by name; the road may stay empty. */
  missing: string[];
  /** The figures as they are used; null when one is missing. */
  used: Record<Exclude<FigureKey, 'road'>, string> | null;
  road: string | null;
  /** How the royalty was worked out; null when it was typed or cannot be. */
  royalty: ReturnType<typeof royaltyShare>;
  middle: ParcelValue | null;
  /** A weaker and a stronger well, by the nearby wells' own spread; null without one. */
  low: ParcelValue | null;
  high: ParcelValue | null;
  /** The middle well's oil in each, barrels a day. */
  oil: { low: string | null; middle: string | null; high: string | null };
  /** What each figure 20% worse, and 20% better, adds to the most to pay, C$ million. */
  moves: { name: string; worse: number; better: number }[];
}

/** Each with what makes it 20% better: a price that rises, a cost that falls. */
const MOVED = [
  ['price', 'Oil price', 1.2],
  ['oil', 'First-year oil', 1.2],
  ['well', 'Cost of one well', 0.8],
  ['running', 'Running cost', 0.8],
] as const;

const royaltyText = ({ pct }: { pct: string }) => Number(pct).toFixed(1);

export function workOut(
  parcel: SaleParcel,
  first: FirstYear | null,
  starts: Typed,
  typed: Typed,
): Worked {
  const standing = { ...starts, ...typed };
  const read = (key: FigureKey) => readFigure(key, standing[key] ?? '');
  const [price, oil, fallSecond, fallAfter] = [
    read('price'),
    read('oil'),
    read('fallSecond'),
    read('fallAfter'),
  ];
  const well = read('well');
  const royalty =
    typed.royalty === undefined && price && oil && fallSecond && fallAfter && well
      ? royaltyShare({ price, oil, fallSecond, fallAfter, well })
      : null;
  if (royalty) standing.royalty = royaltyText(royalty);

  const shown = {} as Record<FigureKey, string>;
  const wrong = new Set<FigureKey>();
  const missing: string[] = [];
  const used = {} as Record<FigureKey, string>;
  for (const { key, name } of FIGURES) {
    shown[key] = standing[key] ?? '';
    const value = read(key);
    const empty = shown[key].trim() === '';
    if (value !== null) used[key] = value;
    else if (!empty) wrong.add(key);
    if (value === null && (key !== 'road' || !empty)) missing.push(name);
  }
  // The royalty follows the others: it is asked for by name only when it alone is missing.
  if (typed.royalty === undefined && missing.length > 1 && missing.includes('Royalty'))
    missing.splice(missing.indexOf('Royalty'), 1);
  const road = wrong.has('road') ? null : read('road');
  const spread = (at: number | null | undefined) =>
    first?.middle && at && oil !== null ? ((Number(oil) * at) / first.middle).toFixed(3) : null;
  const [low, high] = [spread(first?.low), spread(first?.high)];
  const nothing = { shown, wrong, missing, used: null, road, royalty };
  const { hectares } = parcel;
  if (missing.length > 0 || hectares === null || !(Number(hectares) > 0))
    return {
      ...nothing,
      ...{ middle: null, low: null, high: null, moves: [] },
      oil: { low, middle: oil, high },
    };

  const run = (extra: Typed = {}) => parcelValue({ ...used, ...extra, road }, hectares);
  const middle = run();
  // As when that figure is typed: a royalty not typed follows it.
  const moved = (key: (typeof MOVED)[number][0], by: number) => {
    const extra = { [key]: (Number(used[key]) * by).toFixed(6) };
    const follows = typed.royalty === undefined ? royaltyShare({ ...used, ...extra }) : null;
    const value = run({ ...extra, ...(follows && { royalty: royaltyText(follows) }) });
    return Number(value.most) - Number(middle.most);
  };
  return {
    ...{ ...nothing, used, middle },
    low: low === null ? null : run({ oil: low }),
    high: high === null ? null : run({ oil: high }),
    oil: { low, middle: used.oil, high },
    moves: MOVED.map(([key, name, better]) => ({
      name,
      worse: moved(key, 2 - better),
      better: moved(key, better),
    })),
  };
}

/** "C$1.2 million", "–C$0.4 million": to the nearest hundred thousand. */
export function millions(text: string): string {
  const n = Number(text);
  const size = Math.abs(n).toLocaleString('en-CA', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${n < 0 && size !== '0.0' ? '–' : ''}C$${size} million`;
}
/** What could be paid: nothing when it is not above zero, once rounded as it is shown. */
export const mostText = ({ most }: ParcelValue) =>
  Number(most) < 0.05 ? 'Nothing' : millions(most);
/** "12.1", "–0.4": C$ million where the unit is said beside it. */
export function tenths(n: number): string {
  const size = Math.abs(n).toLocaleString('en-CA', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${n < 0 && size !== '0.0' ? '–' : ''}${size}`;
}
/** What could be paid, the same way: nothing when it is not above zero, once rounded. */
export const mostTenths = (n: number) => (n < 0.05 ? 'Nothing' : tenths(n));
/** To the nearest ten dollars. */
export const hectareText = (value: ParcelValue) =>
  mostText(value) === 'Nothing'
    ? '–'
    : `C$${(Math.round(Number(value.mostPerHectare) / 10) * 10).toLocaleString('en-CA')}`;
