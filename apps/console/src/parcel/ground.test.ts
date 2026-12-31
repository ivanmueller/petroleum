import { describe, expect, it } from 'vitest';

import { companyName } from '../home/names';
import { madeUpHeld, madeUpLayers, madeUpSamples, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import {
  columnOf,
  holdingsOf,
  rightsOver,
  rockOf,
  shareOver,
  standing,
  tellingRows,
} from './ground';
import { endsText, shareText } from './sources';

const PNG = 'PETROLEUM AND NATURAL GAS';
const parcel = (zone: string | null, extra = {}) =>
  madeUpParcel(5, JAN_13, null, null, { zone, ...extra });
const DEEP = parcel(`${PNG} BELOW THE BASE OF THE CARDIUM FM(D3) TO BASEMENT`);
const corner = DEEP.shape[0]?.[0]?.[0] ?? [0, 0];
const layers = madeUpLayers(corner);
const column = columnOf(DEEP, layers);
if (!column) throw new Error('no column');
const over = (p = DEEP, held = madeUpHeld(corner), wells = madeUpWells()) =>
  rightsOver(p, column, held, {
    answer: wells,
    wells: wellsNear([corner[0] + 0.05, corner[1] + 0.03], wells),
  });
const named = (rows: ReturnType<typeof over>['rows'], zone: number) =>
  rows.find((r) => r.zone === zone);

describe('columnOf', () => {
  it('has each zone’s depth below the model’s ground and its thickness, from the top down', () => {
    expect(column.onParcel).toBe(true);
    expect(column.points).toBeGreaterThan(20);
    expect(column.zones.map((z) => z.zone)).toEqual([6, 16, 28, 39, 45, 53, 64, 68, 69, 90]);
    expect(column.zones.find((z) => z.zone === 68)).toMatchObject({
      depth: { middle: 3000, low: 3000, high: 3000 },
      thickness: { middle: 40 },
    });
  });

  it('takes the nearest point where none lies on the parcel, and nothing from farther', () => {
    const [x, y] = [layers.x0 * layers.lonStep, layers.y0 * layers.latStep];
    const small = (at: number) =>
      parcel(null, {
        shape: [
          [
            [
              [x + at, y + 0.001],
              [x + at + 0.002, y + 0.001],
              [x + at + 0.002, y + 0.003],
              [x + at, y + 0.003],
              [x + at, y + 0.001],
            ],
          ],
        ],
      });
    expect(columnOf(small(0.003), layers)).toMatchObject({ points: 1, onParcel: false });
    expect(columnOf(small(-0.1), layers)).toBeNull();
  });

  it('is null where the model is not loaded, or the parcel has no shape', () => {
    expect(columnOf(DEEP, { ...layers, cells: 0, zones: [] })).toBeNull();
    expect(columnOf(parcel(null, { shape: [] }), layers)).toBeNull();
  });
});

describe('rightsOver', () => {
  it('says what is offered, and who holds each zone: a neighbour that only touches is left out', () => {
    const { rows, holdings } = over();
    expect(named(rows, 28)).toMatchObject({
      offered: 'none',
      holders: [{ name: 'Placeholder Petroleum', whole: true }],
    });
    expect(named(rows, 68)).toMatchObject({ offered: 'all', holders: [] });
    // Half of the parcel only.
    expect(named(rows, 69)?.holders).toEqual([{ name: 'Northfield Demo', whole: false }]);
    expect(holdings?.map((h) => [h.company, shareText(h.share)])).toEqual([
      ['Placeholder Petroleum', 'All'],
      ['Northfield Demo', 'About 50%'],
    ]);
  });

  it('never says nobody when an agreement’s rights, or the land itself, are not settled', () => {
    const held = madeUpHeld(corner);
    const odd = held.agreements.map((a, i) => (i === 1 ? { ...a, zone: 'WORDS NOT KNOWN' } : a));
    const { rows } = over(DEEP, { ...held, agreements: odd });
    expect(named(rows, 68)?.holders).toBeNull();
    expect(named(rows, 28)?.holders).toEqual([{ name: 'Placeholder Petroleum', whole: true }]);
    for (const wrong of [
      { truncated: true },
      { area: null },
      { area: { west: -100, south: 48, east: -90, north: 61 } },
    ])
      expect(holdingsOf(DEEP, { ...held, ...wrong }, new Set([68]))).toBeNull();
    expect(rightsOver(DEEP, column, null, null).rows.every((r) => r.holders === null)).toBe(true);
  });

  it('reads a tract’s rights over the notice’s line breaks', () => {
    const { rows, unread } = over(
      parcel(null, { tractRights: [`${PNG} BELOW THE BASE OF THE CARDIUM FM; TO BASEMENT`] }),
    );
    expect(unread).toEqual([]);
    expect([28, 68].map((zone) => named(rows, zone)?.offered)).toEqual(['none', 'all']);
  });

  it('what it cannot read of the notice leaves every zone not settled', () => {
    const { rows, unread } = over(parcel(`${PNG} BELOW THE BASE OF THE SAMPLE FM TO BASEMENT`));
    expect(unread).toEqual(['SAMPLE FM']);
    expect(rows.every((r) => r.offered === null)).toBe(true);
  });

  it('counts wells by zone, and says none only of a play loaded whole', () => {
    const wells = (extra = {}) =>
      madeUpWells({
        plays: new Map([['duvernay', 'Duvernay']]),
        dates: new Map([['duvernay', '2026-11-04']]),
        wells: [madeUpWell(1, { poolName: 'CARDIUM A' }), madeUpWell(2, { poolName: 'CARDIUM A' })],
        ...extra,
      });
    const { rows } = over(DEEP, undefined, wells());
    expect([28, 68, 69].map((z) => named(rows, z)?.wells)).toEqual([2, 0, null]);
    const cut = over(DEEP, undefined, wells({ truncated: true })).rows;
    expect([28, 68].map((z) => named(cut, z)?.wells)).toEqual([2, null]);
    const odd = over(DEEP, undefined, wells({ wells: [madeUpWell(1, { poolName: 'ODD' })] })).rows;
    expect(named(odd, 68)?.wells).toBeNull();
  });

  it('the short list leaves out only rows that say nothing new', () => {
    expect(tellingRows(over().rows).map((r) => r.zone)).toEqual([6, 28, 39, 45, 68, 69]);
  });

  it('keeps two companies on the parcel apart whose names shorten alike', () => {
    // The third's shortened name is the second's as published.
    const names = ['MOCK SAME LTD', 'MOCK SAME LP', 'MOCK SAME LP LTD'];
    const held = madeUpHeld(corner);
    const land = {
      ...held,
      agreements: held.agreements
        .slice(0, 1)
        .flatMap((a) => names.map((holder) => ({ ...a, id: holder, holder }))),
    };
    const { rows } = over(DEEP, land);
    const several = rows.map((r) => r.holders?.map((h) => h.name).sort());
    expect(several).toContainEqual([...names].sort());
    expect(companyName('MOCK SAME LP LTD').toUpperCase()).toBe('MOCK SAME LP');
  });
});

it('shareOver: a hole in an agreement is not held', () => {
  const [x, y] = corner;
  const ring = (a: number, b: number): [number, number][] => [
    [x + a, y - 1],
    [x + b, y - 1],
    [x + b, y + 1],
    [x + a, y + 1],
    [x + a, y - 1],
  ];
  expect(shareOver(DEEP, [[ring(-1, 1)]])).toBe(1);
  expect(shareOver(DEEP, [[ring(-1, 1), ring(-0.5, 0.05)]])).toBeCloseTo(0.5);
  expect(shareOver(DEEP, [])).toBe(0);
  // Two small tracts far apart: each is tried by itself, and counts by its size.
  const tract = (at: number, size: number): [number, number][][] => [
    [
      [x + at, y],
      [x + at + size, y],
      [x + at + size, y + size],
      [x + at, y + size],
      [x + at, y],
    ],
  ];
  const [one, two] = [tract(0, 0.008), tract(0.5, 0.008)];
  const apart = parcel(null, { shape: [one, two] });
  expect(shareOver(apart, [one, two])).toBe(1);
  expect(shareOver(apart, [two])).toBeCloseTo(0.5);
  // A tract no point falls on is not settled, never none.
  const flat = parcel(null, { shape: [tract(0, 0)] });
  expect(shareOver(flat, [one])).toBeNull();
  expect(holdingsOf(flat, madeUpHeld(corner), new Set([68]))).toBeNull();
  expect([shareText(1), shareText(0.03), endsText(null)]).toEqual([
    'All',
    'Under 5%',
    '– not given',
  ]);
});

describe('rockOf', () => {
  it('sets the samples nearby against all of them, those without a reading left out', () => {
    const [carbon, maturity] = rockOf(DEEP, madeUpSamples(corner));
    expect(carbon).toMatchObject({
      here: { middle: 2.75, low: 1, high: 4.5 },
      samples: 8,
      from: 4,
      all: { low: 1, high: 4.5, samples: 16 },
    });
    expect(maturity?.samples).toBe(7);
  });

  it('says where the nearby one stands: on a quarter mark is still the middle half', () => {
    const [carbon] = rockOf(DEEP, madeUpSamples(corner));
    if (!carbon) throw new Error('no measure');
    const all = { ...carbon.all, quarter: 2, threeQuarters: 3 };
    const at = (middle: number) => standing({ ...carbon, all, here: { ...carbon.here, middle } });
    expect([1.9, 2, 3, 3.1].map(at)).toEqual([
      'In the lowest quarter',
      'In the middle half',
      'In the middle half',
      'In the highest quarter',
    ]);
  });

  it('says nothing of fewer than three', () => {
    const { samples, ...rest } = madeUpSamples(corner);
    expect(rockOf(DEEP, { ...rest, samples: samples.slice(0, 2) })).toEqual([]);
    expect(rockOf(DEEP, { ...rest, samples: samples.slice(8) })).toEqual([]);
  });
});
