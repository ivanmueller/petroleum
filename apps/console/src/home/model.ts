// What the home page works out from its records (F-539): which parcels an area or a sale holds, the
// order of the rankings and of the changes, and gas put in barrels of oil equivalent. No record of
// its own: the page gives it the source it reads (madeUp.ts until each section has its route).

export type AreaKey = string;

export interface Area {
  key: AreaKey;
  name: string;
  /** Its place on the sale's map, in the map's own units (MAP_WIDTH by MAP_HEIGHT). */
  at: Point;
}

export interface Point {
  x: number;
  y: number;
}

/** A calendar day, 'YYYY-MM-DD'. */
export type Day = string;

export interface Sale {
  id: string;
  day: Day;
  /** Whole days until bids close, on the day the records were read. */
  daysLeft: number;
  /** Every parcel of the sale in Alberta. */
  total: number;
  /** The parcels outside the person's areas, as places on the map only. */
  others: readonly Point[];
}

export interface Parcel {
  id: string;
  area: AreaKey;
  sale: string;
  zone: string;
  /** The nearby wells' rate as reported, with its own unit. */
  wells: { value: number; unit: 'bbl/d' | 'mcf/d' };
  /** What past sales nearby would make of its hectares, in whole dollars; null when none was near. */
  land: number | null;
  /** 0 to 100. An order, never a value or a forecast. */
  points: number;
  at: Point;
}

export type ChangeKind = 'parcel' | 'licence' | 'expiring' | 'rig' | 'result';

export interface Change {
  id: string;
  area: AreaKey;
  kind: ChangeKind;
  title: string;
  detail: string;
  day: Day;
  /** The followed companies it names. */
  companies: readonly string[];
}

export interface HomeRecords {
  madeUp: boolean;
  areas: readonly Area[];
  companies: readonly string[];
  sales: readonly Sale[];
  parcels: readonly Parcel[];
  /** Since the last visit, and before it (shown when the section is opened). */
  changes: readonly Change[];
  earlier: readonly Change[];
  since: Day;
  earlierSince: Day;
  /** Parcels opened lately, newest first. */
  recent: readonly string[];
  views: readonly View[];
  dates: { saleNotices: Day; licencesAndRigs: Day; production: string; updated: string };
}

/** A saved view: a sale, and one area or all of them (null). */
export interface View {
  sale: string;
  area: AreaKey | null;
}

/** The sale's map is a schematic, 600 by 400 units. */
export const MAP_WIDTH = 600;
export const MAP_HEIGHT = 400;

/** Gas by energy: 6 mcf counts as one barrel of oil equivalent. Not by price. */
export const MCF_PER_BOE = 6;

/** A rate in whole boe/d, and what it was. */
export function inBoe(wells: Parcel['wells']): { value: number; kind: 'oil' | 'gas' } {
  return wells.unit === 'mcf/d'
    ? { value: Math.round(wells.value / MCF_PER_BOE), kind: 'gas' }
    : { value: Math.round(wells.value), kind: 'oil' };
}

/** The parcels of an area (all of them for null), the most points first; a tie by its name. */
export function ranked(parcels: readonly Parcel[], area: AreaKey | null): Parcel[] {
  return parcels
    .filter((p) => area === null || p.area === area)
    .sort((a, b) => b.points - a.points || a.id.localeCompare(b.id));
}

/** The best parcel of a sale in an area, or null when the area has none in it. */
export function bestOf(
  parcels: readonly Parcel[],
  sale: string,
  area: AreaKey | null,
): Parcel | null {
  return (
    ranked(
      parcels.filter((p) => p.sale === sale),
      area,
    )[0] ?? null
  );
}

/** The changes by area, in the areas' own order, the newest first in each; an area with none is left out. */
export function byArea(
  changes: readonly Change[],
  areas: readonly Area[],
  area: AreaKey | null,
): { area: Area; changes: Change[] }[] {
  return areas
    .filter((a) => area === null || a.key === area)
    .map((a) => ({
      area: a,
      changes: changes
        .filter((c) => c.area === a.key)
        .sort((x, y) => y.day.localeCompare(x.day) || x.id.localeCompare(y.id)),
    }))
    .filter((g) => g.changes.length > 0);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parts(day: Day): { year: number; month: number; date: number } {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return { year, month, date };
}

/** 'Jan 13', with a space that never breaks a line. Read as a calendar day, in no time zone. */
export function shortDay(day: Day): string {
  const { month, date } = parts(day);
  return `${MONTHS[month - 1] ?? ''}\u00a0${String(date)}`;
}

/** 'Jan 13, 2027'. */
export function fullDay(day: Day): string {
  return `${shortDay(day)}, ${String(parts(day).year)}`;
}

/** 'Monday, Dec 28'. */
export function weekday(day: Day): string {
  const { year, month, date } = parts(day);
  return `${WEEKDAYS[new Date(Date.UTC(year, month - 1, date)).getUTCDay()] ?? ''}, ${shortDay(day)}`;
}

/** 'C$491,520'. */
export function dollars(amount: number): string {
  return `C$${amount.toLocaleString('en-CA')}`;
}

/** '1 parcel', '7 parcels'. */
export function count(n: number, one: string): string {
  return `${String(n)} ${one}${n === 1 ? '' : 's'}`;
}
