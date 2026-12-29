import { describe, expect, it } from 'vitest';

import { JAN_13, JAN_27, madeUpLandSales, madeUpLastSale, madeUpParcel } from '../test/landSales';
import {
  albertaDay,
  boundsOf,
  comingSales,
  count,
  daysUntil,
  fullDay,
  hectares,
  largestFirst,
  lastSale,
  named,
  regionName,
  regionsIn,
} from './model';

describe('the last sale', () => {
  it('is the newest with results, up to today; null without one', () => {
    const older = madeUpParcel(30, '2026-12-16', null, null, { status: 'ACCEPTED' });
    const parcels = [older, ...madeUpLastSale(), ...madeUpLandSales().parcels];
    const last = lastSale(madeUpLandSales({ parcels }), '2027-01-04');
    expect(last?.day).toBe('2026-12-30');
    expect(last?.parcels.map((p) => p.id)).toEqual(['21', '23', '22']);
    expect(lastSale(madeUpLandSales({ parcels }), '2026-12-29')?.day).toBe('2026-12-16');
    expect(lastSale(madeUpLandSales(), JAN_27)).toBeNull();
  });
});

describe('the coming sales', () => {
  it('are those on today or later, the next first, each with its largest parcel first', () => {
    const sales = comingSales(madeUpLandSales(), JAN_13);
    expect(sales.map((s) => s.day)).toEqual([JAN_13, JAN_27]);
    expect(sales[0]?.parcels.map((p) => p.id)).toEqual(['5', '2', '7', '1', '4', '6', '3']);
    expect(sales[0]?.notice).toMatch(/notice\.pdf$/);
    expect(sales[1]?.notice).toBeNull();
    expect(comingSales(madeUpLandSales(), '2027-01-14').map((s) => s.day)).toEqual([JAN_27]);
    expect(comingSales(madeUpLandSales(), '2027-02-01')).toEqual([]);
  });

  it('leave out a sale that has any result', () => {
    const { parcels } = madeUpLandSales();
    const held = parcels.map((p) => (p.id === '1' ? { ...p, status: 'ACCEPTED' } : p));
    expect(comingSales(madeUpLandSales({ parcels: held }), JAN_13).map((s) => s.day)).toEqual([
      JAN_27,
    ]);
  });

  it('name their regions once, in order, a parcel without one included', () => {
    const parcels = [madeUpParcel(1, JAN_13, 'PLAINS', '1'), madeUpParcel(2, JAN_13, null, '1')];
    const regions = regionsIn(comingSales(madeUpLandSales({ parcels }), JAN_13));
    expect(regions.map(regionName)).toEqual(['No region given', 'Plains']);
  });

  it('put a parcel with no size last, never as the size zero', () => {
    const order = largestFirst([
      madeUpParcel(1, JAN_13, null, null),
      madeUpParcel(2, JAN_13, null, '0'),
    ]);
    expect(order.map((p) => p.id)).toEqual(['2', '1']);
  });
});

describe('what the page writes', () => {
  it('hectares keep their published digits', () => {
    expect(hectares('8192.0000')).toBe('8,192');
    expect(hectares('1024.5000')).toBe('1,024.5');
    expect(hectares('16')).toBe('16');
    expect(hectares('1234567.0001')).toBe('1,234,567.0001');
  });

  it('days are calendar days, Alberta’s for a moment', () => {
    expect(fullDay(JAN_13)).toBe('Jan\u00a013, 2027');
    expect(daysUntil(JAN_13, '2026-12-29')).toBe(15);
    // Across the change of clocks in March.
    expect(daysUntil('2027-03-24', '2027-03-10')).toBe(14);
    expect(albertaDay('2027-01-02T04:30:00.000Z')).toBe('2027-01-01');
  });

  it('published names and counts', () => {
    expect(named('NORTH-EAST PLAINS')).toBe('North-East Plains');
    expect(count(1, 'day')).toBe('1 day');
    expect(count(1290, 'parcel')).toBe('1,290 parcels');
  });

  it('the box around parcels, or none', () => {
    const box = boundsOf([madeUpParcel(0, JAN_13, null, null)]);
    expect(box).toEqual({ west: -118, south: 53, east: -117.9, north: 53.06 });
    expect(boundsOf([madeUpParcel(1, JAN_13, null, null, { shape: [] })])).toBeNull();
  });
});
