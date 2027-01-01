// What a parcel's Rights and geology works out (F-552-2): each zone under the parcel, its depth and
// thickness in the Survey's model, whether the notice offers it (our reading, @grain/domain
// rightsDepths.ts) and who holds it now; and the rock's samples nearby against all of the play's. What
// is not settled is null everywhere, never "no" and never "nobody".

import {
  FORMATION_PLAY_ZONES,
  formationZone,
  readRights,
  zoneOfWellPool,
  type RightsReach,
} from '@grain/domain';

import type { AroundWells } from '../api/around';
import type { GroundLayers, HeldAgreement, HeldLand, RockSamples } from '../api/ground';
import type { Ring, SaleParcel } from '../api/landSales';
import { boundsOf } from '../home/model';
import { companyName } from '../home/names';
import { kilometres, median, middleOf, type Point } from '../home/nearby';
import type { Box } from '../wells/answer';
import { boxAround, type NearWell } from './around';

/** The parcel's own box; null when it has no shape. */
export const boxOf = (parcel: SaleParcel): Box | null => boundsOf([parcel]);

/** Inside a shape: inside a polygon's outline and in none of its holes. */
export function within([x, y]: Point, shape: readonly (readonly Ring[])[]): boolean {
  return shape.some((rings) => {
    let inside = false;
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const [ax, ay] = ring[i] ?? [0, 0];
        const [bx, by] = ring[j] ?? [0, 0];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
    return inside;
  });
}

export interface Spread {
  middle: number;
  low: number;
  high: number;
}
const spreadOf = (values: readonly number[]): Spread | null => {
  const middle = median(values);
  return middle === null ? null : { middle, low: Math.min(...values), high: Math.max(...values) };
};

export interface ZoneHere {
  zone: number;
  name: string;
  /** Metres down from the model's ground to its top, and through it. */
  depth: Spread;
  thickness: Spread;
  /** How many of the points read have it: the middle is of these. */
  points: number;
}
export interface Column {
  /** How many of the model's points were read. */
  points: number;
  /** They lie on the parcel; else the nearest one beside it was read. */
  onParcel: boolean;
  zones: ZoneHere[];
}

/** The zones under a parcel from the top down; null where the model is not loaded. */
export function columnOf(parcel: SaleParcel, layers: GroundLayers): Column | null {
  const middle = middleOf(parcel);
  if (!middle || layers.cells === 0) return null;
  const { lonStep, latStep, x0, y0, columns, rows, zones } = layers;
  const loaded: { i: number; at: Point }[] = [];
  for (let i = 0; i < columns * rows; i += 1)
    if (zones.some((z) => typeof z.tops[i] === 'number'))
      loaded.push({
        i,
        at: [(x0 + (i % columns)) * lonStep, (y0 + Math.floor(i / columns)) * latStep],
      });
  const on = loaded.filter(({ at }) => within(at, parcel.shape));
  const [nearest] = [...loaded].sort((a, b) => kilometres(a.at, middle) - kilometres(b.at, middle));
  // A point farther off than the next one of the grid says nothing of this land.
  const beside = nearest && kilometres(nearest.at, middle) <= 1 ? [nearest] : [];
  const read = on.length > 0 ? on : beside;
  if (read.length === 0) return null;
  const ground = new Map(
    read.map(({ i }) => [
      i,
      Math.max(...zones.flatMap((z) => (typeof z.tops[i] === 'number' ? [z.tops[i]] : []))),
    ]),
  );
  return {
    points: read.length,
    onParcel: on.length > 0,
    zones: [...zones]
      .sort((a, b) => a.zone - b.zone)
      .flatMap((z) => {
        const at = read.flatMap(({ i }) => {
          const [top, base] = [z.tops[i] ?? null, z.bases[i] ?? null];
          return top === null || base === null || !(top > base)
            ? []
            : [{ depth: (ground.get(i) ?? top) - top, thickness: top - base }];
        });
        const depth = spreadOf(at.map((a) => a.depth));
        const thickness = spreadOf(at.map((a) => a.thickness));
        const name = formationZone(z.zone)?.short;
        return depth && thickness && name !== undefined
          ? [{ zone: z.zone, name, depth, thickness, points: at.length }]
          : [];
      }),
  };
}

/** The points each of a parcel's tracts is tried at against an agreement's shape, each way. */
const TRIES = 16;
/** Under this share the two only touch: their edges are drawn from different files. */
export const TOUCH = 0.02;

/**
 * The share of the parcel an agreement lies over, 0 to 1. Each tract is tried over its own box and
 * counts by its size, so tracts far apart are not missed; null when one is too thin to be tried.
 */
export function shareOver(parcel: SaleParcel, shape: HeldAgreement['shape']): number | null {
  let [inside, both] = [0, 0];
  for (const tract of parcel.shape) {
    const box = boxOf({ ...parcel, shape: [tract] });
    if (!box) return null;
    const [wide, high] = [box.east - box.west, box.north - box.south];
    let [here, over] = [0, 0];
    for (let i = 0; i < TRIES; i += 1)
      for (let j = 0; j < TRIES; j += 1) {
        const at: Point = [
          box.west + ((i + 0.5) / TRIES) * wide,
          box.south + ((j + 0.5) / TRIES) * high,
        ];
        if (!within(at, [tract])) continue;
        here += 1;
        if (within(at, shape)) over += 1;
      }
    if (here === 0) return null;
    inside += here * wide * high;
    both += over * wide * high;
  }
  return inside === 0 ? null : both / inside;
}

export interface Holding {
  agreement: HeldAgreement;
  company: string;
  share: number;
  /** For each zone, how much of it the agreement reaches; null when its rights could not be read. */
  reach: ReadonlyMap<number, RightsReach> | null;
}
/**
 * The companies that hold them, each once by the name published: two that are shown alike stay two. An
 * agreement with no holder given is never a company.
 */
export function companiesOf(holdings: readonly Holding[]) {
  const known = new Map(
    holdings.flatMap(({ agreement: { holder }, company }) =>
      holder === null ? [] : [[holder, company]],
    ),
  );
  return {
    names: [...known.values()],
    notGiven: holdings.filter((h) => h.agreement.holder === null).length,
  };
}

/** Each published name as it is shown: shortened, unless another is shown or published the same. */
export function shownNames(held: HeldLand): ReadonlyMap<string, string> {
  const all = [...new Set(held.agreements.flatMap((a) => (a.holder === null ? [] : [a.holder])))];
  const said = (name: string) => name.toLowerCase();
  // How many holders each name could stand for, as published or shortened.
  const many = new Map<string, number>();
  for (const holder of all)
    for (const name of new Set([said(holder), said(companyName(holder))]))
      many.set(name, (many.get(name) ?? 0) + 1);
  return new Map(
    all.map((holder) => {
      const short = companyName(holder);
      return [holder, many.get(said(short)) === 1 ? short : holder];
    }),
  );
}

/** The agreements in force over the parcel; null when the land loaded does not settle it. */
export function holdingsOf(
  parcel: SaleParcel,
  held: HeldLand,
  present: ReadonlySet<number>,
): Holding[] | null {
  const box = boxOf(parcel);
  const { area } = held;
  if (!box || !area || held.truncated) return null;
  if (box.west < area.west || box.east > area.east) return null;
  if (box.south < area.south || box.north > area.north) return null;
  const names = shownNames(held);
  const holdings: Holding[] = [];
  for (const agreement of held.agreements) {
    const share = shareOver(parcel, agreement.shape);
    if (share === null) return null;
    if (share < TOUCH) continue;
    const { zones, unread } = readRights(agreement.zone === null ? [] : [agreement.zone], present);
    holdings.push({
      agreement,
      company: agreement.holder === null ? '– not given' : (names.get(agreement.holder) ?? ''),
      share,
      reach: unread.length > 0 ? null : zones,
    });
  }
  return holdings.sort(
    (a, b) => b.share - a.share || a.agreement.number.localeCompare(b.agreement.number),
  );
}

export interface ZoneRow extends ZoneHere {
  /** Null when the notice's words are not settled here. */
  offered: RightsReach | null;
  /** Who holds it; empty for nobody listed; null when not settled. */
  holders: { name: string; whole: boolean }[] | null;
  /** Producing wells within 10 km in it; null when its wells are not loaded. */
  wells: number | null;
  /** Every producing well within 10 km that is in it is counted: it can be set beside another's. */
  counted: boolean;
}
export interface Rights {
  column: Column;
  rows: ZoneRow[];
  /** What of the notice could not be set against the zones. */
  unread: string[];
  /** Null while asked for, or when it could not be settled. */
  holdings: Holding[] | null;
}

/** The zone a well produces from, of those under the parcel; null when it is not settled. */
export const zoneOfWell = (well: NearWell, present: ReadonlySet<number>) =>
  zoneOfWellPool(well, present);

/** The plays loaded whole that are a zone of their own: the zone, and the play's key. */
export const playZones = (answer: AroundWells): ReadonlyMap<number, string> =>
  new Map(
    [...answer.plays.keys()].flatMap((key) => {
      const zone = Object.hasOwn(FORMATION_PLAY_ZONES, key) ? FORMATION_PLAY_ZONES[key] : undefined;
      return zone === undefined || !answer.dates.has(key) ? [] : [[zone, key] as const];
    }),
  );

export function rightsOver(
  parcel: SaleParcel,
  column: Column,
  held: HeldLand | null,
  around: { answer: AroundWells; wells: readonly NearWell[] } | null,
): Rights {
  const present = new Set(column.zones.map((z) => z.zone));
  const words = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const { zones: offered, unread } = readRights(words, present);
  const holdings = held && holdingsOf(parcel, held, present);
  const inZone = (around?.wells ?? []).map((w) => zoneOfWell(w, present));
  // Only a play loaded whole, or a whole rectangle, lets a zone without wells be said to have none.
  const plays = around ? playZones(around.answer) : new Map<number, string>();
  // The rectangle loaded beside the plays says so only where it reaches all of the land looked at.
  const at = middleOf(parcel);
  const [near, area] = [at && boxAround(at), around?.answer.area ?? null];
  const covered =
    near !== null &&
    area !== null &&
    around?.answer.rectangle === true &&
    area.west <= near.west &&
    area.east >= near.east &&
    area.south <= near.south &&
    area.north >= near.north;
  // A well whose zone is not settled may be in any of them.
  const whole = around !== null && !around.answer.truncated && !inZone.includes(null);
  return {
    column,
    unread,
    holdings,
    rows: column.zones.map((here) => {
      const wells = inZone.filter((zone) => zone === here.zone).length;
      const counted = whole && (covered || plays.has(here.zone));
      const over = new Map<string, boolean>();
      let settled = holdings !== null;
      for (const { company, share, reach } of holdings ?? []) {
        if (reach === null) {
          settled = false;
          continue;
        }
        const much = reach.get(here.zone) ?? 'none';
        if (much === 'none') continue;
        const all = much === 'all' && share >= 1 - TOUCH;
        over.set(company, (over.get(company) ?? false) || all);
      }
      return {
        ...here,
        offered: offered.get(here.zone) ?? null,
        // One found is said; "nobody" only when every agreement here was read.
        holders:
          settled || over.size > 0 ? [...over].map(([name, whole]) => ({ name, whole })) : null,
        wells: wells > 0 || counted ? wells : null,
        counted,
      };
    }),
  };
}

const heldText = (row: ZoneRow) =>
  row.holders === null ? '?' : row.holders.map((h) => `${h.name}${String(h.whole)}`).join();

/** The rock under every zone sold: only the whole list has it. */
const BASEMENT = 90;
/** The zones the notices name most often: Cardium, Viking, Spirit River, Bluesky, Duvernay, Leduc. */
export const MAIN_ZONES: ReadonlySet<number> = new Set([28, 39, 45, 50, 68, 69]);

/** The rows that say something: where the rights or the holder change, what wells produce from, and MAIN_ZONES. */
export function tellingRows(rows: readonly ZoneRow[]): ZoneRow[] {
  return rows.filter((row, i) => {
    const before = rows[i - 1];
    if (row.zone === BASEMENT) return false;
    return (
      before === undefined ||
      (row.wells ?? 0) > 0 ||
      MAIN_ZONES.has(row.zone) ||
      row.offered !== before.offered ||
      heldText(row) !== heldText(before)
    );
  });
}

/** How far around the parcel samples are looked for. */
export const SAMPLES_KM = 50;
/** Fewer samples than this have no middle worth saying. */
export const SAMPLES_LEAST = 3;

export interface RockMeasure {
  name: 'Organic carbon' | 'Maturity';
  unit: string;
  here: Spread;
  samples: number;
  /** Of them, those taken on the parcel, by ID: one sample can have both measures, or one. */
  onLand: readonly number[];
  from: number;
  /** All of the play's: its ends, and the quarter and three-quarter marks. */
  all: { low: number; quarter: number; threeQuarters: number; high: number; samples: number };
}

/** Where the middle sample nearby stands among all of the play's. */
export const standing = ({ here, all }: RockMeasure) =>
  here.middle < all.quarter
    ? 'In the lowest quarter'
    : here.middle > all.threeQuarters
      ? 'In the highest quarter'
      : 'In the middle half';

const at = (sorted: readonly number[], share: number) => {
  const place = (sorted.length - 1) * share;
  const [low, high] = [sorted[Math.floor(place)] ?? 0, sorted[Math.ceil(place)] ?? 0];
  return low + (high - low) * (place - Math.floor(place));
};

export function rockOf(parcel: SaleParcel, { samples }: RockSamples): RockMeasure[] {
  const middle = middleOf(parcel);
  if (!middle) return [];
  return (
    [
      { name: 'Organic carbon', unit: '%', key: 'carbon' },
      { name: 'Maturity', unit: '% Ro', key: 'maturity' },
    ] as const
  ).flatMap(({ name, unit, key }) => {
    const known = samples.flatMap((s) => {
      const value = s[key];
      return value === null
        ? []
        : [{ value, id: s.id, from: s.from, at: s.at, km: kilometres(middle, s.at) }];
    });
    const near = known.filter((s) => s.km <= SAMPLES_KM);
    const here = spreadOf(near.map((s) => s.value));
    if (!here || near.length < SAMPLES_LEAST) return [];
    const all = known.map((s) => s.value).sort((a, b) => a - b);
    return [
      {
        name,
        unit,
        here,
        samples: near.length,
        onLand: near.filter((s) => within(s.at, parcel.shape)).map((s) => s.id),
        from: new Set(near.map((s) => s.from)).size,
        all: {
          low: at(all, 0),
          quarter: at(all, 0.25),
          threeQuarters: at(all, 0.75),
          high: at(all, 1),
          samples: all.length,
        },
      },
    ];
  });
}
