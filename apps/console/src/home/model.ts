// What the home page works out from the sale notices (F-539, F-540): which sales are still to come,
// their regions, the order of the table and the words for a day. No record of its own.

import type { LandSales, SaleParcel } from '../api/landSales';

/** A calendar day, 'YYYY-MM-DD'. */
export type Day = string;

/** A region as published ('NORTHERN'); '' for a parcel whose notice names none. */
export type Region = string;

export interface Sale {
  day: Day;
  /** The largest first. */
  parcels: readonly SaleParcel[];
  /** The notice on the department's site, or null. */
  notice: string | null;
}

/** Every coming sale at once, where one sale's day would stand. */
export const ALL_SALES = 'all';
/** The last sale held, where a coming sale's day would stand. */
export const LAST_SALE = 'last';

/** A saved view: a sale (or ALL_SALES, or LAST_SALE), and one region or all of them (null). */
export interface View {
  sale: Day;
  region: Region | null;
}

export const regionOf = (parcel: SaleParcel): Region => parcel.region ?? '';

/** The most hectares first, those without any last; a tie by the parcel's number. */
export function largestFirst(parcels: readonly SaleParcel[]): SaleParcel[] {
  const size = (p: SaleParcel) => (p.hectares === null ? -1 : Number(p.hectares));
  return [...parcels].sort((a, b) => size(b) - size(a) || a.contractNo.localeCompare(b.contractNo));
}

/** The sales on `today` or later with no result yet, the next one first. */
export function comingSales(answer: LandSales, today: Day): Sale[] {
  const byDay = new Map<Day, SaleParcel[]>();
  for (const p of answer.parcels)
    if (p.saleDate >= today) byDay.set(p.saleDate, [...(byDay.get(p.saleDate) ?? []), p]);
  return [...byDay]
    .filter(([, parcels]) => parcels.every((p) => p.status === null))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, parcels]) => ({
      day,
      parcels: largestFirst(parcels),
      notice: answer.notices.get(day) ?? null,
    }));
}

export const isSold = (parcel: SaleParcel) => parcel.status === 'ACCEPTED';

/** The newest sale with results, up to `today`; null when the answer holds none. */
export function lastSale(answer: LandSales, today: Day): Sale | null {
  const held = answer.parcels.filter((p) => p.saleDate <= today && p.status !== null);
  const day = held.reduce((newest, p) => (p.saleDate > newest ? p.saleDate : newest), '');
  return day === ''
    ? null
    : {
        day,
        parcels: largestFirst(answer.parcels.filter((p) => p.saleDate === day)),
        notice: answer.notices.get(day) ?? null,
      };
}

/** Every region of these sales, by name, so a region keeps its colour from sale to sale. */
export function regionsIn(sales: readonly Sale[]): Region[] {
  return [...new Set(sales.flatMap((s) => s.parcels.map(regionOf)))].sort();
}

/** Whole calendar days from one day to another. */
export function daysUntil(day: Day, today: Day): number {
  return Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
}

/** 'NORTHERN' as 'Northern', 'LICENCE' as 'Licence'. */
export function named(published: string): string {
  return published.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (letter) => letter.toUpperCase());
}

export const regionName = (region: Region): string =>
  region === '' ? 'No region given' : named(region);

/** '8192.0000' as '8,192' and '16.5000' as '16.5': the published digits, never rounded. */
export function hectares(published: string): string {
  const [whole = '0', rest = ''] = published.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  const decimals = rest.replace(/0+$/, '');
  return decimals === '' ? grouped : `${grouped}.${decimals}`;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** The box around these points; null when there is none. */
export function boxOf(points: Iterable<readonly [number, number]>): Bounds | null {
  let box: Bounds | null = null;
  for (const [x, y] of points)
    box = box
      ? {
          west: Math.min(box.west, x),
          south: Math.min(box.south, y),
          east: Math.max(box.east, x),
          north: Math.max(box.north, y),
        }
      : { west: x, south: y, east: x, north: y };
  return box;
}

/** What is drawn of a parcel, or of any other land: its outline, or only its middle. */
export type Outline = Pick<SaleParcel, 'id' | 'shape' | 'centre'>;

export const outlineOf = (parcel: Outline) => parcel.shape.flatMap((polygon) => polygon[0] ?? []);

/** The box around these parcels' shapes; null when none has a shape. */
export const boundsOf = (parcels: readonly Outline[]) => boxOf(parcels.flatMap(outlineOf));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'Jan 13', with a space that never breaks a line. Read as a calendar day, in no time zone. */
export function shortDay(day: Day): string {
  const [, month = 1, date = 1] = day.split('-').map(Number);
  return `${MONTHS[month - 1] ?? ''}\u00a0${String(date)}`;
}

/** 'Jan 13, 2027'. */
export function fullDay(day: Day): string {
  return `${shortDay(day)}, ${day.slice(0, 4)}`;
}

const ALBERTA_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Edmonton',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar day in Alberta of a moment. */
export function albertaDay(moment: string): Day {
  const parts = ALBERTA_DAY.formatToParts(new Date(moment));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** '1 parcel', '7 parcels'. */
export function count(n: number, one: string): string {
  return `${n.toLocaleString('en-CA')} ${one}${n === 1 ? '' : 's'}`;
}
