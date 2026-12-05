// The made-up land sales (F-456-11; the contract, section 5): served with the app, open to anyone,
// which is allowed only because none is real. Generated from a fixed seed, so every load of the
// page draws the same parcels, over the made-up wells' area. Identifiers that cannot be real ones
// (F-451's rule): every contract number begins with X, every land description says it is made up;
// made-up dates and money. Answered as the Worker answers: close in the parcels whose shape meets
// the box, with their shapes; far out every parcel as a dot at the middle of its box, no shape.

import type { Box } from '../wells/answer';
import {
  LAND_SALES_MAX,
  type LandSaleParcel,
  type LandSalesAnswer,
  type LandSalesSource,
  type LandSalesSourceMeta,
} from './answer';

/** A small seeded generator (mulberry32): the same numbers on every load, never Math.random. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** About one section of land, in degrees, at these latitudes. */
const SECTION_LON = 0.024;
const SECTION_LAT = 0.0145;
const SALE_DATES = ['2025-09-17', '2025-12-10', '2026-03-11', '2026-01-14'] as const;
const STATUSES = ['ACCEPTED', 'ACCEPTED', 'NO OFFERS', null] as const;
const BUYERS = ['Example Land Ltd.', 'Sample Rights Inc.', 'Placeholder Holdings Corp.'] as const;

export const MADE_UP_PARCEL_COUNT = 60;

const round5 = (v: number) => Math.round(v * 1e5) / 1e5;

/** A rectangle as a closed ring, west to east, south to north. */
function rect(west: number, south: number, east: number, north: number): [number, number][] {
  const [w, s, e, n] = [round5(west), round5(south), round5(east), round5(north)];
  return [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
    [w, s],
  ];
}

const money = (cents: number) =>
  `${String(Math.floor(cents / 100))}.${String(cents % 100).padStart(2, '0')}`;

function generate(): LandSaleParcel[] {
  const next = seeded(45611);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const parcels: LandSaleParcel[] = [];
  for (let i = 0; i < MADE_UP_PARCEL_COUNT; i += 1) {
    const west = -116.5 + next() * 5.8;
    const south = 49.6 + next() * 9.6;
    const wide = 1 + Math.floor(next() * 3);
    const tall = 1 + Math.floor(next() * 2);
    const east = west + wide * SECTION_LON;
    const north = south + tall * SECTION_LAT;
    const shape: [number, number][][][] = [[rect(west, south, east, north)]];
    // Every ninth parcel in two pieces; every fourteenth with a hole (a section left out).
    if (i % 9 === 4)
      shape.push([rect(east + SECTION_LON, south, east + 2 * SECTION_LON, south + SECTION_LAT)]);
    if (i % 14 === 6 && wide >= 3 && tall >= 2)
      shape[0]?.push(
        rect(
          west + SECTION_LON,
          south + SECTION_LAT * 0.25,
          west + 2 * SECTION_LON,
          south + SECTION_LAT * 0.75,
        ),
      );
    const status = pick(STATUSES);
    const hectares = 256 * wide * tall + (i % 9 === 4 ? 256 : 0);
    const sold = status === 'ACCEPTED';
    const bonusCents = sold ? Math.floor(5_000_00 + next() * 900_000_00) : 0;
    parcels.push({
      id: String(5001 + i),
      saleDate: pick(SALE_DATES),
      contractNo: `X${String(9_100_000 + i * 7)}`,
      hectares: String(hectares),
      land: `Made-up land ${String(i + 1)}`,
      inexact: i % 5 === 2,
      status,
      bonus: sold ? money(bonusCents) : null,
      dollarsPerHectare: sold ? money(Math.round(bonusCents / hectares)) : null,
      buyers: sold ? pick(BUYERS) : null,
      shape,
    });
  }
  return parcels;
}

export const MADE_UP_PARCELS: readonly LandSaleParcel[] = generate();

const sorted = [...MADE_UP_PARCELS].map((p) => p.saleDate).sort();

export const MADE_UP_LAND_SALES_META: LandSalesSourceMeta = {
  name: 'Made-up land sales',
  loadedAt: '2026-03-12T08:00:00Z',
  firstSale: sorted[0] ?? null,
  lastSale: sorted.at(-1) ?? null,
  area: { west: -120, south: 49, east: -110, north: 60 },
};

/** A shape's box, from every point of its outer rings; null for a shape with none. */
export function shapeBox(shape: LandSaleParcel['shape']): Box | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const polygon of shape)
    for (const [lon, lat] of polygon[0] ?? []) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  return Number.isFinite(west) ? { west, south, east, north } : null;
}

const meets = (a: Box, b: Box) =>
  a.west <= b.east && a.east >= b.west && a.south <= b.north && a.north >= b.south;

const answer = (
  meta: LandSalesSourceMeta,
  found: LandSaleParcel[],
  limit: number,
): LandSalesAnswer => ({
  source: meta,
  truncated: found.length > limit,
  documents: {},
  parcels: found.slice(0, limit),
});

/** Close in: the parcels whose shape meets the box, with their shapes. */
export function parcelsInBox(
  parcels: readonly LandSaleParcel[],
  box: Box,
  meta = MADE_UP_LAND_SALES_META,
  limit = LAND_SALES_MAX,
): LandSalesAnswer {
  return answer(
    meta,
    parcels.filter((p) => {
      const b = shapeBox(p.shape);
      return b !== null && meets(b, box);
    }),
    limit,
  );
}

/** Far out: every parcel as a dot at the middle of its box, with no shape. */
export function parcelDots(
  parcels: readonly LandSaleParcel[],
  meta = MADE_UP_LAND_SALES_META,
  limit = LAND_SALES_MAX,
): LandSalesAnswer {
  return answer(
    meta,
    parcels.flatMap((p) => {
      const b = shapeBox(p.shape);
      if (!b) return [];
      const centre: [number, number] = [
        round5((b.west + b.east) / 2),
        round5((b.south + b.north) / 2),
      ];
      return [{ ...p, shape: [], centre }];
    }),
    limit,
  );
}

function abortError(): DOMException {
  return new DOMException('The request was stopped.', 'AbortError');
}

function later<T>(signal: AbortSignal, make: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(make());
    }, 0);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** The made-up source: answers in the routes' shapes, a moment later, as a request would. */
export function madeUpLandSalesSource(
  parcels: readonly LandSaleParcel[] = MADE_UP_PARCELS,
  limit = LAND_SALES_MAX,
): LandSalesSource {
  return {
    madeUp: true,
    inBox: (box, signal) =>
      later(signal, () => parcelsInBox(parcels, box, MADE_UP_LAND_SALES_META, limit)),
    dots: (signal) => later(signal, () => parcelDots(parcels, MADE_UP_LAND_SALES_META, limit)),
  };
}
