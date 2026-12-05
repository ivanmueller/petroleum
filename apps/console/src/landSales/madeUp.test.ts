// The made-up land sales (F-456-11): nothing that could be a real record, answered as the routes
// answer, in both forms.

import { describe, expect, it } from 'vitest';

import {
  MADE_UP_LAND_SALES_META,
  MADE_UP_PARCEL_COUNT,
  MADE_UP_PARCELS,
  parcelDots,
  parcelsInBox,
  shapeBox,
} from './madeUp';

describe('the made-up land sales (F-456-11)', () => {
  it('cannot be taken for real records', () => {
    expect(MADE_UP_PARCELS).toHaveLength(MADE_UP_PARCEL_COUNT);
    for (const p of MADE_UP_PARCELS) {
      expect(p.contractNo).toMatch(/^X\d+$/);
      expect(p.land).toMatch(/^Made-up land \d+$/);
      expect(p.id).toMatch(/^[1-9]\d*$/);
    }
    expect(new Set(MADE_UP_PARCELS.map((p) => p.id)).size).toBe(MADE_UP_PARCEL_COUNT);
  });

  it('holds the shapes the map must draw: pieces, holes and parcels placed by their land', () => {
    expect(MADE_UP_PARCELS.some((p) => p.shape.length > 1)).toBe(true);
    expect(MADE_UP_PARCELS.some((p) => (p.shape[0]?.length ?? 0) > 1)).toBe(true);
    expect(MADE_UP_PARCELS.some((p) => p.inexact)).toBe(true);
  });

  it('dates its load from its sales', () => {
    const dates = MADE_UP_PARCELS.map((p) => p.saleDate).sort();
    expect(MADE_UP_LAND_SALES_META.firstSale).toBe(dates[0]);
    expect(MADE_UP_LAND_SALES_META.lastSale).toBe(dates.at(-1));
  });

  it('close in, answers the parcels whose shape meets the box, with their shapes', () => {
    const first = MADE_UP_PARCELS[0];
    if (!first) throw new Error('no parcel');
    const box = shapeBox(first.shape);
    if (!box) throw new Error('no box');
    const a = parcelsInBox(MADE_UP_PARCELS, box);
    expect(a.parcels.map((p) => p.id)).toContain(first.id);
    expect(a.parcels.every((p) => p.shape.length > 0)).toBe(true);
    expect(parcelsInBox(MADE_UP_PARCELS, { west: 0, south: 0, east: 1, north: 1 }).parcels).toEqual(
      [],
    );
  });

  it('far out, answers every parcel as a dot at the middle of its box, with no shape', () => {
    const a = parcelDots(MADE_UP_PARCELS);
    expect(a.parcels).toHaveLength(MADE_UP_PARCEL_COUNT);
    for (const p of a.parcels) {
      expect(p.shape).toEqual([]);
      expect(p.centre).toHaveLength(2);
    }
  });

  it('cuts an answer at its limit and says so', () => {
    const a = parcelDots(MADE_UP_PARCELS, MADE_UP_LAND_SALES_META, 5);
    expect(a.parcels).toHaveLength(5);
    expect(a.truncated).toBe(true);
    expect(parcelDots(MADE_UP_PARCELS).truncated).toBe(false);
  });
});
