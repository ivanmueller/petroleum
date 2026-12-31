// Who holds the land around a parcel, as its map draws it (F-554; the board "Map for each tab"): every
// lease at any depth, or those that reach one zone, coloured by company. A company keeps its colour
// whatever is asked, so a colour never changes its meaning. What could not be read is counted, never
// left out in silence.

import type { RightsReach } from '@grain/domain';

import type { HeldAgreement, HeldLand } from '../api/ground';
import { boundsOf } from '../home/model';
import { companyName } from '../home/names';
import type { Point } from '../home/nearby';
import { HOLDER_COLOURS, HOLDER_OTHER } from '../styles/tokens';
import type { Box } from '../wells/answer';
import { within } from './ground';
import { onScale, widened } from './holders';

/** How far around the parcel's edge its map knows the land, the rock and the pipelines. */
export const MAP_KM = 10;
/** The land that says which companies get a colour of their own: what the map opens on, and a little. */
const NAMED_KM = 4;
/** One company's name is written once in this much land. */
const NAME_KM = 2.5;
/** From this share on, a lease lies over another, not beside it. */
const OVER = 0.5;
const TRIES = 6;

export const OTHERS = 'Other companies';

export interface Lease {
  agreement: HeldAgreement;
  company: string;
  box: Box;
  reach: ReadonlyMap<number, RightsReach> | null;
}
export interface Holders {
  leases: readonly Lease[];
  /** The companies with a colour of their own, in the colours' order. */
  named: readonly string[];
}

const boxOfShape = (shape: HeldAgreement['shape']) => boundsOf([{ id: '', shape, centre: null }]);
const meet = (a: Box, b: Box) =>
  a.west <= b.east && a.east >= b.west && a.south <= b.north && a.north >= b.south;
const size = (b: Box) => (b.east - b.west) * (b.north - b.south);

/** Every lease loaded around a parcel, and who gets a colour: those with most of the land near it. */
export function holdersOf(box: Box, held: HeldLand): Holders {
  const leases = held.agreements.flatMap((agreement) => {
    const own = boxOfShape(agreement.shape);
    if (!own) return [];
    return [
      {
        agreement,
        company: agreement.holder === null ? '– not given' : companyName(agreement.holder),
        box: own,
        reach: onScale(agreement.zone === null ? [] : [agreement.zone]),
      },
    ];
  });
  const close = widened(box, NAMED_KM);
  const count = new Map<string, number>();
  for (const { agreement, company, box: own } of leases)
    if (agreement.holder !== null && meet(own, close))
      count.set(company, (count.get(company) ?? 0) + 1);
  const named = [...count]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, HOLDER_COLOURS.length)
    .map(([name]) => name);
  return { leases, named };
}

/** How a lease is filled: whole, in stripes over another company's, or its edge alone over its own. */
export type Fill = 'whole' | 'stripes' | 'none';
export interface DrawnLease {
  lease: Lease;
  colour: string;
  fill: Fill;
}
export interface LandView {
  leases: DrawnLease[];
  /** A company's name on the land, no more than once in a stretch of it. */
  names: { at: Point; text: string }[];
  key: { name: string; colour: string; leases: number }[];
  stripes: boolean;
  /** Leases whose rights could not be read, so not drawn for a zone. */
  unread: number;
}

/** The share of one lease that lies on another, by trying points of it. */
function overlap(a: Lease, b: Lease): number {
  let [tried, on] = [0, 0];
  for (let i = 0; i < TRIES; i += 1)
    for (let j = 0; j < TRIES; j += 1) {
      const at: Point = [
        a.box.west + ((i + 0.5) / TRIES) * (a.box.east - a.box.west),
        a.box.south + ((j + 0.5) / TRIES) * (a.box.north - a.box.south),
      ];
      if (!within(at, a.agreement.shape)) continue;
      tried += 1;
      if (within(at, b.agreement.shape)) on += 1;
    }
  return tried === 0 ? 0 : on / tried;
}

/** Somewhere inside a shape: the middle of its box, else the first of a few points that is on it. */
function inside({ agreement: { shape }, box }: Lease): Point {
  const middle: Point = [(box.west + box.east) / 2, (box.south + box.north) / 2];
  if (within(middle, shape)) return middle;
  for (let i = 1; i < TRIES * TRIES; i += 2) {
    const at: Point = [
      box.west + (((i % TRIES) + 0.5) / TRIES) * (box.east - box.west),
      box.south + ((Math.floor(i / TRIES) + 0.5) / TRIES) * (box.north - box.south),
    ];
    if (within(at, shape)) return at;
  }
  return middle;
}

/** A company's colour, on the map and beside its name. */
export const colourOf = (named: Holders['named'], company: string): string =>
  HOLDER_COLOURS[named.indexOf(company)] ?? HOLDER_OTHER;

/** The leases at any depth (`zone` null), or those known to reach one zone. */
export function landView({ leases, named }: Holders, zone: number | null, from: Point): LandView {
  const known = leases.filter((l) => zone === null || l.reach !== null);
  const drawn = known
    .filter((l) => zone === null || (l.reach?.get(zone) ?? 'none') !== 'none')
    // The largest first, so a small one lies over it and not under.
    .sort((a, b) => size(b.box) - size(a.box) || a.agreement.id.localeCompare(b.agreement.id));
  const whole: Lease[] = [];
  const out = drawn.map((lease): DrawnLease => {
    const under = whole.filter((l) => meet(l.box, lease.box) && overlap(lease, l) >= OVER);
    const own = under.some((l) => l.company === lease.company);
    const fill: Fill = own ? 'none' : under.length > 0 ? 'stripes' : 'whole';
    if (fill === 'whole') whole.push(lease);
    return { lease, colour: colourOf(named, lease.company), fill };
  });
  const across = Math.cos((from[1] * Math.PI) / 180);
  const km = (a: Point, b: Point) => Math.hypot((a[0] - b[0]) * across, a[1] - b[1]) * 111.2;
  const names: LandView['names'] = [];
  for (const { at, text } of out
    .filter((d) => d.fill === 'whole' && d.lease.agreement.holder !== null)
    .map(({ lease }) => ({ at: inside(lease), text: lease.company }))
    .sort((a, b) => km(a.at, from) - km(b.at, from)))
    if (!names.some((n) => n.text === text && km(n.at, at) < NAME_KM)) names.push({ at, text });
  const count = (name: (company: string) => boolean) =>
    out.filter((d) => name(d.lease.company)).length;
  const key = [
    ...named.map((name) => ({
      name,
      colour: colourOf(named, name),
      leases: count((c) => c === name),
    })),
    { name: OTHERS, colour: HOLDER_OTHER, leases: count((c) => !named.includes(c)) },
  ].filter((k) => k.leases > 0);
  return {
    leases: out,
    names,
    key,
    stripes: out.some((d) => d.fill === 'stripes'),
    unread: leases.length - known.length,
  };
}
