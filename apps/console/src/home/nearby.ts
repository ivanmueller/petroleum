// What lies near each parcel of the coming sales, the points that order the rankings, and what
// changed lately beside them (F-540). Near is within 10 km, middle to middle. The owner is still to
// say which measures count (F-539, question 2): these three, equally, until then.

import type { Activity } from '../api/activity';
import type { SaleParcel } from '../api/landSales';
import type { Sites } from '../api/sites';
import { boundsOf, count, hectares, isSold, type Day } from './model';
import { companyName, zoneName } from './names';

export const NEAR_KM = 10;
/** How far back the past sales go. */
export const PAST_YEARS = 5;

export type Point = [number, number];

const RADIANS = Math.PI / 180;

/** Kilometres between two points in degrees, on a sphere of 6,371 km. */
export function kilometres([x1, y1]: Point, [x2, y2]: Point): number {
  const a =
    Math.sin(((y2 - y1) * RADIANS) / 2) ** 2 +
    Math.cos(y1 * RADIANS) * Math.cos(y2 * RADIANS) * Math.sin(((x2 - x1) * RADIANS) / 2) ** 2;
  return 2 * 6_371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The middle of a parcel's box, as the Worker's dots have it; null when it has no shape. */
export function middleOf(parcel: SaleParcel): Point | null {
  if (parcel.centre) return parcel.centre;
  const box = boundsOf([parcel]);
  return box && [(box.west + box.east) / 2, (box.south + box.north) / 2];
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  const upper = sorted[half] ?? 0;
  return sorted.length % 2 ? upper : ((sorted[half - 1] ?? 0) + upper) / 2;
}

export interface Nearby {
  /** Parcels sold near it in the past years. */
  sold: number;
  /** The middle price a hectare of those; null when none was sold near it. */
  price: number | null;
  /** Well licences issued near it in the last 30 days. */
  licences: number;
}

/** The active sites near a parcel, by what they gather. */
export interface Producing {
  oil: number;
  bitumen: number;
  gas: number;
}

/** Null when it is not known: no list is loaded, or the circle reaches outside the area loaded. */
export function producingNear(parcel: SaleParcel, sites: Sites | null): Producing | null {
  const at = middleOf(parcel);
  if (!at || !sites) return null;
  const [x, y] = at;
  // The circle's reach in degrees, a little over.
  const up = NEAR_KM / 111;
  const across = up / Math.cos((y + up) * RADIANS);
  const { west, south, east, north } = sites.area;
  if (x - across < west || x + across > east || y - up < south || y + up > north) return null;
  const near = (points: Sites['oil']) =>
    points.filter(
      (p) =>
        Math.abs(p[0] - x) <= across && Math.abs(p[1] - y) <= up && kilometres(at, p) <= NEAR_KM,
    ).length;
  return { oil: near(sites.oil), bitumen: near(sites.bitumen), gas: near(sites.gas) };
}

export interface Ranked {
  parcel: SaleParcel;
  nearby: Nearby;
  /** For reading only: it earns no points. */
  producing: Producing | null;
  /** 0 to 100: an order, never a value or a forecast. */
  points: number;
}

/** The parcels sold, of the past sales' parcels. */
export const soldOnly = (past: readonly SaleParcel[]) => past.filter(isSold);

/** The middle price paid a hectare at each of the last sales that sold any, the oldest first. */
export function middlePrices(past: readonly SaleParcel[], many: number) {
  const byDay = new Map<Day, number[]>();
  for (const p of soldOnly(past))
    if (p.dollarsPerHectare !== null)
      byDay.set(p.saleDate, [...(byDay.get(p.saleDate) ?? []), Number(p.dollarsPerHectare)]);
  return [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-many)
    .map(([day, prices]) => ({ day, price: median(prices) ?? 0 }));
}

export function nearbyOf(
  parcel: SaleParcel,
  sold: readonly SaleParcel[],
  licences: Activity['licences'],
): Nearby {
  const at = middleOf(parcel);
  if (!at) return { sold: 0, price: null, licences: 0 };
  const near = sold.filter((s) => {
    const there = middleOf(s);
    return there !== null && kilometres(at, there) <= NEAR_KM;
  });
  const wells = licences.filter((l) => kilometres(at, l.at) <= NEAR_KM);
  return {
    sold: near.length,
    price: median(
      near.flatMap((s) => (s.dollarsPerHectare === null ? [] : [Number(s.dollarsPerHectare)])),
    ),
    // A licence amended is on two lists: counted once.
    licences: new Set(wells.map((l) => l.licenceNumber)).size,
  };
}

/** For each value, the share of the other known values it is above; null for a value not known. */
export function sharesBeaten(values: readonly (number | null)[]): (number | null)[] {
  const known = values.filter((v) => v !== null);
  return values.map((v) =>
    v === null
      ? null
      : known.length < 2
        ? 0
        : known.filter((other) => other < v).length / (known.length - 1),
  );
}

/**
 * The parcels by points, the most first: the average, over the measures known for a parcel, of the
 * share of the other parcels it beats. A price not known is left out of its average, never zero.
 */
export function rankParcels(
  parcels: readonly SaleParcel[],
  past: readonly SaleParcel[],
  activity: Activity,
  sites: Sites | null,
): Ranked[] {
  const sold = soldOnly(past);
  const near = parcels.map((p) => nearbyOf(p, sold, activity.licences));
  const shares = [
    sharesBeaten(near.map((n) => n.price)),
    sharesBeaten(near.map((n) => n.sold)),
    sharesBeaten(near.map((n) => n.licences)),
  ];
  return parcels
    .map((parcel, i) => {
      const known = shares.map((s) => s[i] ?? null).filter((s) => s !== null);
      return {
        parcel,
        nearby: near[i] ?? { sold: 0, price: null, licences: 0 },
        producing: producingNear(parcel, sites),
        points: Math.round((100 * known.reduce((sum, s) => sum + s, 0)) / known.length),
      };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        a.parcel.saleDate.localeCompare(b.parcel.saleDate) ||
        a.parcel.contractNo.localeCompare(b.parcel.contractNo),
    );
}

export type ChangeKind = 'licence' | 'rig' | 'result';

/** One company's licences, or its rigs, beside one coming parcel; or one parcel sold beside it. */
export interface Change {
  id: string;
  kind: ChangeKind;
  /** The company, or the parcel sold. */
  name: string;
  /** What it did: "1 rig on 4 wells". */
  what: string;
  /** Which rigs, which zones, or how large. */
  detail: string;
  /** From the nearest of them to the coming parcel. */
  km: number;
  /** Where each of them is, the nearest to the coming parcel first; none twice. */
  places: Point[];
  /** The newest of them. */
  day: Day;
  /** The coming parcel it is nearest to, whose region it counts as. */
  parcel: SaleParcel;
}

/** How far a change is from its coming parcel. */
export const away = (c: Change) => (c.km < 1 ? '< 1 km' : `${c.km.toFixed(0)} km`);

/** Dollars with their cents, never rounded: the middle of two prices can fall on half a cent. */
export const dollars = (n: number) =>
  n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const perHectare = (n: number) => `C$${dollars(n)}/ha`;

/** The day some days before another. */
export function daysBefore(day: Day, days: number): Day {
  return new Date(Date.parse(day) - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The new licences, working rigs and sold parcels near a coming parcel since a day, newest first.
 * What one company did near one parcel is one line, dated by its newest (F-544).
 */
export function changesNear(
  coming: readonly SaleParcel[],
  past: readonly SaleParcel[],
  activity: Activity,
  since: Day,
): Change[] {
  const places = coming.flatMap((parcel) => {
    const at = middleOf(parcel);
    return at ? [{ parcel, at }] : [];
  });
  const nearest = (at: Point) => {
    let best: { parcel: SaleParcel; km: number } | null = null;
    for (const p of places) {
      const km = kilometres(at, p.at);
      if (km <= NEAR_KM && (best === null || km < best.km)) best = { parcel: p.parcel, km };
    }
    return best;
  };
  interface Line extends Omit<Change, 'what' | 'detail'> {
    wells: Set<string>;
    more: Set<string>;
    price: string;
  }
  const lines = new Map<string, Line>();
  /** One line for each company and parcel, however many days it is on the lists. */
  const add = (
    kind: ChangeKind,
    who: string,
    name: string,
    day: Day,
    at: Point | null,
    well: string,
    more: string,
    price = '',
  ) => {
    const near = at && day >= since ? nearest(at) : null;
    if (!at || !near) return;
    const id = `${kind}:${who}:${near.parcel.id}`;
    const line = lines.get(id) ?? {
      ...{ id, kind, name, day, ...near, price, places: [] },
      wells: new Set<string>(),
      more: new Set<string>(),
    };
    line.wells.add(well);
    if (more !== '') line.more.add(more);
    if (!line.places.some(([x, y]) => x === at[0] && y === at[1])) {
      if (near.km < line.km) line.places.unshift(at);
      else line.places.push(at);
    }
    line.km = Math.min(line.km, near.km);
    if (day > line.day) line.day = day;
    lines.set(id, line);
  };
  // The newest row of each licence, and of each rig on it: the lists repeat them.
  const newest = <T extends { day: Day }>(rows: readonly T[], key: (row: T) => string) => {
    const kept = new Map<string, T>();
    for (const row of rows) {
      const before = kept.get(key(row));
      if (!before || row.day > before.day) kept.set(key(row), row);
    }
    return kept.values();
  };
  for (const l of newest(activity.licences, (r) => r.licenceNumber))
    add(
      'licence',
      l.company,
      companyName(l.company),
      l.day,
      l.at,
      l.licenceNumber,
      zoneName(l.zone),
    );
  for (const r of newest(activity.rigs, (row) => `${row.licenceNumber}:${row.rigNumber}`))
    add(
      'rig',
      r.company,
      companyName(r.company),
      r.day,
      r.at,
      r.licenceNumber,
      `${companyName(r.contractor)} ${r.rigNumber}`,
    );
  for (const s of soldOnly(past))
    add(
      'result',
      s.id,
      `Parcel ${s.contractNo}`,
      s.saleDate,
      middleOf(s),
      s.id,
      s.hectares === null ? '' : `${hectares(s.hectares)} ha`,
      s.dollarsPerHectare === null ? 'price not given' : perHectare(Number(s.dollarsPerHectare)),
    );
  return [...lines.values()]
    .map(({ wells, more, price, ...line }) => {
      const drilled = count(wells.size, 'well');
      return {
        ...line,
        what:
          line.kind === 'result'
            ? `sold, ${price}`
            : // One rig moves from well to well: the rigs are counted, not their moves.
              line.kind === 'rig'
              ? `${count(more.size, 'rig')} on ${drilled}`
              : count(wells.size, 'licence'),
        detail: [...more].join(', '),
      };
    })
    .sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
}

export type SortKey = 'points' | 'price' | 'sold' | 'licences' | 'sale';

/** The parcels in another order; a price not known is last either way, and a tie keeps its order. */
export function sortRanked(list: readonly Ranked[], by: SortKey, up: boolean): Ranked[] {
  const value = ({ parcel, nearby, points }: Ranked): number | null => {
    if (by === 'points') return points;
    if (by === 'sale') return Date.parse(parcel.saleDate);
    return nearby[by];
  };
  return [...list].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return up ? x - y : y - x;
  });
}
