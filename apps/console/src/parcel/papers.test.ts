import { expect, it } from 'vitest';

import type { SaleParcel } from '../api/landSales';
import type { Surroundings } from '../home/useNearby';
import { madeUpWell, madeUpWells, madeUpYears } from '../test/around';
import { madeUpActivity, madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import { anyFailed, papersOf, recordsOf, resultsSource, resultsUsed } from './papers';
import type { SoldNear } from './sources';

const DAY = '2027-01-13';
const near: Surroundings = {
  ...{ phase: 'ready', past: [], results: new Map(), sites: null, cut: false },
  activity: madeUpActivity(),
};
const papers = (
  parcel: SaleParcel,
  sold: SoldNear = [],
  extra: Partial<Parameters<typeof papersOf>[0]> = {},
) =>
  papersOf({
    ...{ parcel, sold, near, others: [], placed: true, prices: { phase: 'loading' }, ...extra },
  }).map((p) => [p.name, p.date.replace(/\s/g, ' '), p.pages, p.source]);
const sale = (id: number, day: string, extra: Partial<SaleParcel> = {}) => ({
  sold: madeUpParcel(id, day, null, '64.0000', {
    status: 'ACCEPTED',
    dollarsPerHectare: '900.10',
    ...extra,
  }),
  km: 1,
});

it('names the pages of the companies’ slides, for Duvernay rights alone', () => {
  const zone = 'PETROLEUM AND NATURAL GAS IN THE DUVERNAY FM';
  expect(papers(madeUpParcel(1, DAY, null, '64.0000', { zone })).slice(-2)).toEqual([
    ['Teine slides', 'May 25, 2026', '12, 15', 'slides'],
    ['Whitecap slides', 'Jan 5, 2026', '15', 'beside'],
  ]);
  const other = madeUpParcel(1, DAY, null, '64.0000', { zone: 'IN THE DEMO FM' });
  expect(papers(other)).toEqual([
    ['Sale notice', 'Jan 13, 2027', null, 'notice'],
    // Asked for still: nothing to open.
    ['Oil par price', '…', null, null],
  ]);
});

it('lists another sale’s notice once, and never this sale’s twice', () => {
  const parcel = madeUpParcel(1, DAY, null, '64.0000');
  const others = [madeUpParcel(2, DAY, null, null), madeUpParcel(3, '2027-01-27', null, null)];
  expect(papers(parcel, [], { others }).filter(([name]) => name === 'Sale notice')).toEqual([
    ['Sale notice', 'Jan 13, 2027', null, 'notice'],
    ['Sale notice', 'Jan 27, 2027', null, 'notice:3'],
  ]);
});

it('says when the past sales did not load, and never that there are none', () => {
  const parcel = madeUpParcel(1, DAY, null, '64.0000');
  const results = (phase: 'loading' | 'failed') =>
    papers(parcel, [], { near: { phase } }).filter(([name]) => name === 'Sale results');
  expect(results('failed')).toEqual([['Sale results', '– could not be loaded', null, null]]);
  expect(results('loading')).toEqual([['Sale results', '…', null, null]]);
});

it('takes a sold parcel’s own result with those near it, sale by sale, the newest first', () => {
  const own = madeUpParcel(1, '2026-12-30', null, '64.0000', { status: 'NO OFFERS' });
  const sold = [sale(5, '2026-12-30', { buyers: 'SAMPLE LAND LTD.' }), sale(6, '2024-05-01')];
  const used = resultsUsed(own, sold);
  expect(used.map(([day, list]) => [day, list.map((p) => p.id)])).toEqual([
    ['2026-12-30', ['1', '5']],
    ['2024-05-01', ['6']],
  ]);
  const source = resultsSource('2026-12-30', used[0]?.[1] ?? [], own, null);
  expect(source).toMatchObject({
    lines: [
      { words: ['No Offers', '64 ha'] },
      { words: ['C$900.10/ha', 'SAMPLE LAND LTD.', '64 ha'] },
    ],
    took: [{ value: 'Its result' }, { value: '1 parcel' }],
  });
});

it('says so when the production of some of the nearby wells did not load, though a month is known', () => {
  const answer = madeUpWells({ wells: [madeUpWell(1), madeUpWell(2)] });
  const loading = { phase: 'loading' } as const;
  const records = (failed: number) =>
    recordsOf({
      ...{ sites: loading, lists: loading, held: loading, land: loading, pipes: loading },
      ...{
        ground: loading,
        seen: null,
        layers: loading,
        samples: loading,
        modelled: false,
        sampled: false,
      },
      wells: {
        ...{ phase: 'ready', answer, failed },
        wells: wellsNear(madeUpWell(0).surface, answer),
        production: new Map([['00/01-00-000-00W0/0', madeUpYears([10, 5])]]),
      },
    });
  const month = (failed: number) =>
    records(failed).find((r) => r.name === 'Monthly production')?.upTo ?? '';
  expect(month(0)).toMatch(/^\w+ \d{4}$/);
  expect(anyFailed([], records(0))).toBe(false);
  expect(month(1)).toBe(`${month(0)}, not of every well`);
  expect(anyFailed([], records(1))).toBe(true);
});
