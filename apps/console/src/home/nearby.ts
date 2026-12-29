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
  /** What it did, to read after its name: "moved 1 rig to Demo". */
  what: string;
  /** What the sentence leaves out: the wells and their zones, which rigs, who bought it, how large. */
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

/** What the lists say of one well; '' for what they do not. */
interface Well {
  zone: string;
  drilling: string;
  substance: string;
}

const SUBSTANCES = new Map([
  ['CRUDE OIL', 'oil'],
  ['CRUDE BITUMEN', 'bitumen'],
  ['GAS', 'gas'],
  ['WATER', 'water'],
]);

/** What every one of them has; '' when they differ, or it is not known of one. */
const shared = (values: readonly string[]) =>
  values.every((v) => v === values[0]) ? (values[0] ?? '') : '';

/**
 * Wells in the lists' own words (F-549): "3 horizontal Demo gas wells", "9 wells in 4 zones". Said of
 * all of them or not at all; `rest` is the zones it leaves out.
 */
export function wellsText(wells: readonly Well[]): { text: string; rest: string } {
  const zones = [...new Set(wells.map((w) => zoneName(w.zone)))].filter((z) => z !== '').sort();
  const known = wells.every((w) => w.zone.trim() !== '');
  const named = known && zones.length <= 2;
  const words = [
    shared(wells.map((w) => w.drilling.trim().toLowerCase())),
    named ? zones.join(' and ') : '',
    shared(wells.map((w) => SUBSTANCES.get(w.substance.trim()) ?? '')),
    wells.length === 1 ? 'well' : 'wells',
  ];
  const text = [String(wells.length), ...words].filter((w) => w !== '').join(' ');
  return {
    text: known && !named ? `${text} in ${String(zones.length)} zones` : text,
    rest: named
      ? ''
      : [...zones, ...(known || zones.length === 0 ? [] : ['zone not given for some'])].join(', '),
  };
}

/** The one formation all of them are in, or how many: "Demo", "3 formations"; '' when not known of each. */
function placeText(wells: readonly Well[]): string {
  if (wells.some((w) => w.zone.trim() === '')) return '';
  const zones = new Set(wells.map((w) => zoneName(w.zone)));
  const [only = ''] = zones;
  return zones.size === 1 ? only : `${String(zones.size)} formations`;
}

/** A rig that goes on with a well begun before, as the list names it. */
const RESUMED = /^(?:resumption|re-entry)$/i;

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
    wells: Map<string, Well>;
    /** Which rigs, or a sold parcel's size. */
    more: Set<string>;
    /** Every rig of it went on with a well begun before. */
    resumed: boolean;
    sale: string;
  }
  const lines = new Map<string, Line>();
  /** One line for each company and parcel, however many days it is on the lists. */
  const add = (
    row: { kind: ChangeKind; who: string; name: string; day: Day; at: Point | null },
    told: { licence?: string; well?: Well; more?: string; resumed?: boolean; sale?: string },
  ) => {
    const { kind, who, name, day, at } = row;
    const near = at && day >= since ? nearest(at) : null;
    if (!at || !near) return;
    const id = `${kind}:${who}:${near.parcel.id}`;
    const line = lines.get(id) ?? {
      ...{ id, kind, name, day, ...near, sale: told.sale ?? '', places: [], resumed: true },
      wells: new Map<string, Well>(),
      more: new Set<string>(),
    };
    if (told.licence !== undefined && told.well) line.wells.set(told.licence, told.well);
    if (told.more) line.more.add(told.more);
    line.resumed &&= told.resumed ?? false;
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
      { kind: 'licence', who: l.company, name: companyName(l.company), day: l.day, at: l.at },
      { licence: l.licenceNumber, well: l },
    );
  for (const r of newest(activity.rigs, (row) => `${row.licenceNumber}:${row.rigNumber}`))
    add(
      { kind: 'rig', who: r.company, name: companyName(r.company), day: r.day, at: r.at },
      {
        licence: r.licenceNumber,
        well: { zone: r.zone, drilling: '', substance: '' },
        more: `${companyName(r.contractor)} ${r.rigNumber}`,
        resumed: RESUMED.test(r.activity.trim()),
      },
    );
  for (const s of soldOnly(past)) {
    const price = s.dollarsPerHectare === null ? null : perHectare(Number(s.dollarsPerHectare));
    const buyer = s.buyers === null ? '' : `to ${companyName(s.buyers)}`;
    const size = s.hectares === null ? '' : `${hectares(s.hectares)} ha`;
    add(
      {
        ...{ kind: 'result', who: s.id, name: `Parcel ${s.contractNo}` },
        ...{ day: s.saleDate, at: middleOf(s) },
      },
      {
        sale: price === null ? 'sold, price not given' : `sold for ${price}`,
        more: [buyer, size].filter((x) => x !== '').join(', '),
      },
    );
  }
  return [...lines.values()]
    .map(({ wells, more, resumed, sale, ...line }) => {
      if (line.kind === 'result') return { ...line, what: sale, detail: [...more].join(', ') };
      const all = [...wells.values()];
      const { text, rest } = wellsText(all);
      const place = placeText(all);
      const drilled = count(all.length, 'well') + (place === '' ? '' : ` in ${place}`);
      // One rig moves from well to well: the rigs are counted, not their moves.
      const moved = `moved ${count(more.size, 'rig')}`;
      return {
        ...line,
        what:
          line.kind === 'licence'
            ? `licensed ${drilled}`
            : resumed
              ? `resumed ${drilled}`
              : place === ''
                ? `${moved} onto ${count(all.length, 'well')}`
                : `${moved} to ${place}`,
        detail: [text, ...(rest === '' ? [] : [rest]), ...more].join(', '),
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
