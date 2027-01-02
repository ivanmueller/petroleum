import { kilometresApart } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import {
  JAN_13,
  madeUpActivity,
  madeUpSites,
  madeUpLandSales,
  madeUpParcel,
  madeUpPast,
} from '../test/landSales';
import {
  changesNear,
  kilometres,
  median,
  middleOf,
  middlePrices,
  perHectare,
  producingNear,
  rankParcels,
  sharesBeaten,
  sortRanked,
  wellsText,
} from './nearby';
import { yearsBefore } from './useNearby';

describe('what lies near a parcel', () => {
  it('distances are over the ground', () => {
    // A degree of latitude, and one of longitude at 60 degrees north, half as long.
    expect(kilometres([-115, 53], [-115, 54])).toBeCloseTo(111.19, 1);
    expect(kilometres([-115, 60], [-114, 60])).toBeCloseTo(55.6, 1);
    expect(kilometres([-115, 60], [-115, 60])).toBe(0);
  });

  it('the middle price, of an odd or an even count, or none', () => {
    expect(median([900, 100, 200])).toBe(200);
    expect(median([600, 200])).toBe(400);
    expect(median([])).toBeNull();
  });

  it('the middle price of each of the last sales that sold any, the oldest first', () => {
    const past = madeUpPast();
    const [first] = past;
    if (!first) throw new Error('no past parcel');
    const more = [...past, { ...first, id: '9', dollarsPerHectare: '100.50' }];
    expect(middlePrices(more, 2)).toEqual([
      { day: '2024-05-01', price: 200 },
      { day: '2026-12-30', price: 350.25 },
    ]);
  });

  it('a price keeps its cents, and half a cent where the middle falls on one', () => {
    expect(perHectare(1234.5)).toBe('C$1,234.50/ha');
    expect(perHectare(median([0.1, 0.25]) ?? 0)).toBe('C$0.175/ha');
  });

  it('years back, 29 February included', () => {
    expect(yearsBefore('2027-01-04', 5)).toBe('2022-01-04');
    expect(yearsBefore('2028-02-29', 5)).toBe('2023-03-01');
  });
});

describe('the points', () => {
  it('are the share of the other known values beaten; a tie beats nothing', () => {
    expect(sharesBeaten([3, 1, 1, null])).toEqual([1, 0, 0, null]);
    expect(sharesBeaten([5, null])).toEqual([0, null]);
  });

  it('average the measures known, and order the parcels', () => {
    const { parcels } = madeUpLandSales();
    const ranked = rankParcels(parcels, madeUpPast(), madeUpActivity(), madeUpSites());
    // X0005: beaten on price by X0002 (0 of 1), the most sold and the most licences (all 8 others).
    expect(ranked[0]).toMatchObject({
      parcel: { contractNo: 'X0005' },
      points: 67,
      nearby: { price: 400, sold: 2, licences: 2 },
    });
    // X0002: the best price, more sold than 7 of 8, no licence.
    expect(ranked[1]).toMatchObject({ parcel: { contractNo: 'X0002' }, points: 63 });
    expect(ranked[2]).toMatchObject({ points: 0, nearby: { price: null, sold: 0, licences: 0 } });
  });

  it('a parcel offered without a sale counts as none', () => {
    const [x7] = rankParcels(
      [madeUpParcel(7, JAN_13, null, null)],
      madeUpPast(),
      madeUpActivity(),
      madeUpSites(),
    );
    expect(x7?.nearby.sold).toBe(0);
  });

  it('order by a measure keeps an unknown price last, either way', () => {
    const { parcels } = madeUpLandSales();
    const ranked = rankParcels(parcels, madeUpPast(), madeUpActivity(), madeUpSites());
    for (const up of [true, false])
      expect(sortRanked(ranked, 'price', up).findIndex((r) => r.nearby.price === null)).toBe(2);
    expect(sortRanked(ranked, 'sale', true).at(-1)?.parcel.saleDate).toBe('2027-01-27');
  });

  it('one company’s work near one parcel is one line; a licence, and a rig that moves, count once', () => {
    const activity = madeUpActivity();
    const [first] = activity.licences;
    const [rig] = activity.rigs;
    if (!first || !rig) throw new Error('no licence or no rig');
    const licences = [
      ...activity.licences,
      { ...first, licenceNumber: 'X8', day: '2027-01-04', zone: 'LOWER SAMPLE GRP' },
      { ...first, licenceNumber: 'X9', company: 'Northfield Demo' },
    ];
    const rigs = [rig, { ...rig, licenceNumber: 'X8' }, { ...rig, licenceNumber: 'X9' }];
    const lines = changesNear(
      madeUpLandSales().parcels,
      [],
      { ...activity, licences, rigs },
      '2027-01-01',
    ).map((c) => [c.kind, c.name, c.what, c.detail, c.day]);
    expect(lines).toEqual([
      [
        'licence',
        'Sample Energy',
        'licensed 2 wells in 2 formations',
        '2 horizontal Demo and Lower Sample gas wells',
        '2027-01-04',
      ],
      [
        'rig',
        'Sample Energy',
        'moved 1 rig to Demo',
        '3 Demo wells, Placeholder Drilling 900',
        '2027-01-03',
      ],
      [
        'licence',
        'Northfield Demo',
        'licensed 1 well in Demo',
        '1 horizontal Demo gas well',
        '2027-01-02',
      ],
    ]);
  });
});

describe('what a change says (F-549)', () => {
  const well = (zone: string, drilling = 'VERTICAL', substance = 'CRUDE OIL') => ({
    zone,
    drilling,
    substance,
  });
  it('says of the wells only what is so of every one, and names what it leaves out', () => {
    expect(wellsText([well('DEMO FM')])).toEqual({ text: '1 vertical Demo oil well', rest: '' });
    expect(wellsText([well('DEMO FM'), well('DEMO FM', 'HORIZONTAL', 'NONE')])).toEqual({
      text: '2 Demo wells',
      rest: '',
    });
    expect(wellsText([well('DEMO FM'), well('SAMPLE GRP'), well('MOCK MBR')])).toEqual({
      text: '3 vertical oil wells in 3 zones',
      rest: 'Demo, Mock, Sample',
    });
    // One zone not known: the other is not said of both.
    expect(wellsText([well('DEMO FM', '', ''), well('', '', '')])).toEqual({
      text: '2 wells',
      rest: 'Demo, zone not given for some',
    });
    expect(wellsText([well('', '', '')])).toEqual({ text: '1 well', rest: '' });
  });

  it('a rig that only went on with a well is not said to have moved, nor to where when not known', () => {
    const activity = madeUpActivity();
    const [rig] = activity.rigs;
    if (!rig) throw new Error('no rig');
    const past = madeUpPast().map((p) => ({ ...p, buyers: 'SAMPLE LAND LTD.' }));
    const said = (rigs: (typeof rig)[]) =>
      changesNear(
        madeUpLandSales().parcels,
        past,
        { ...activity, licences: [], rigs },
        '2026-12-20',
      ).map((c) => c.what);
    const back = { ...rig, activity: 'Resumption' };
    expect(said([back])).toEqual(['resumed 1 well in Demo', 'sold for C$600.00/ha']);
    expect(said([{ ...rig, zone: '' }])[0]).toBe('moved 1 rig onto 1 well');
    const other = { ...rig, licenceNumber: 'X8', zone: 'SAMPLE GRP' };
    expect(said([rig, other])[0]).toBe('moved 1 rig to 2 formations');
    expect(said([back, { ...rig, licenceNumber: 'X8' }])[0]).toBe('moved 1 rig to Demo');
  });
});

describe('where a change is (F-547)', () => {
  it('each place once, the nearest to its parcel first', () => {
    const activity = madeUpActivity();
    const [first] = activity.licences;
    if (!first) throw new Error('no licence');
    const { parcels } = madeUpLandSales();
    const [parcel] = parcels;
    const [x, y] = (parcel && middleOf(parcel)) ?? [0, 0];
    const at = (licenceNumber: string, north: number) => ({
      ...first,
      licenceNumber,
      at: [x, y + north] as [number, number],
    });
    const licences = [at('X1', 0.02), at('X2', 0.01), at('X3', 0.02)];
    const [line] = changesNear(
      parcels.slice(0, 1),
      [],
      { ...activity, licences, rigs: [] },
      '2026-12-01',
    );
    expect(line?.what).toBe('licensed 3 wells in Demo');
    expect(line?.places).toEqual([
      [x, y + 0.01],
      [x, y + 0.02],
    ]);
  });
});

describe('what is produced near a parcel (F-542)', () => {
  const x5 = madeUpParcel(5, JAN_13, null, null);
  it('counts the active sites within 10 km, by what they gather', () => {
    expect(producingNear(x5, madeUpSites())).toEqual({ oil: 2, bitumen: 0, gas: 1 });
  });
  it('is not known without a list, without a place, or when the circle leaves the area loaded', () => {
    expect(producingNear(x5, null)).toBeNull();
    expect(producingNear({ ...x5, shape: [] }, madeUpSites())).toBeNull();
    const [x = 0] = middleOf(x5) ?? [];
    const area = { west: -130, south: 40, east: -100, north: 60 };
    for (const cut of [{ west: x - 0.05 }, { east: x + 0.05 }])
      expect(producingNear(x5, madeUpSites({ area: { ...area, ...cut } }))).toBeNull();
    expect(producingNear(x5, madeUpSites({ area }))).not.toBeNull();
  });
});

describe('the loader’s distance', () => {
  it('is this one, so a circle it loads is measured as the page measures it (F-569-4)', () => {
    const points: [number, number][] = [
      [-114.5, 53.5],
      [-114.35, 53.5],
      [-119.9, 59.95],
      [-110.1, 49.1],
    ];
    for (const a of points)
      for (const b of points) expect(kilometresApart(a, b)).toBe(kilometres(a, b));
  });
});
