import { expect, it } from 'vitest';

import { madeUpParcel } from '../test/landSales';
import { pricesNear } from './prices';
import type { Took } from './sources';

/** Newest first, as the page has them. */
const sold = (...prices: [day: string, price: string | null][]) =>
  prices.map(([day, price], i) => ({
    sold: madeUpParcel(i + 1, day, null, null, { status: 'ACCEPTED', dollarsPerHectare: price }),
    km: 1,
  }));
const none = (n: number): Took[] => Array.from({ length: n }, () => 'none');

it('says the middle, the middle of those with the same zones, and the newest day’s', () => {
  const list = sold(
    ['2026-12-16', '400'],
    ['2026-12-16', '200'],
    ['2026-01-07', null],
    ['2025-01-08', '100'],
  );
  const prices = pricesNear(list, ['part', 'all', 'all', null]);
  expect(prices).toMatchObject({
    middle: 200,
    // The one with no price is not among them.
    same: { many: 1, middle: 200, unsettled: true },
    latest: { day: '2026-12-16', many: 2, middle: 300 },
    over: [],
  });
  expect(prices?.sales.map((s) => [s.price, s.took])).toEqual([
    [100, null],
    [200, 'all'],
    [400, 'part'],
  ]);
});

it('a price far over the rest leaves the scale to the others, and is written out', () => {
  const list = sold(['2026-03-01', '9000'], ['2026-02-01', '100'], ['2026-01-01', '120']);
  const prices = pricesNear(list, none(3));
  expect(prices).toMatchObject({ middle: 120, over: [9000], scale: { top: 150 } });
  expect(prices?.same).toEqual({ many: 0, middle: null, unsettled: false });
  // At four times the middle it is still drawn in its place.
  expect(
    pricesNear(sold(['2026-03-01', '400'], ['2026-02-01', '100'], ['2026-01-01', '100']), none(3)),
  ).toMatchObject({ over: [], scale: { top: 400 } });
});

it('one price alone, or none, has no middle to draw', () => {
  expect(pricesNear(sold(['2026-03-01', '400'], ['2026-02-01', null]), none(2))).toBeNull();
  expect(pricesNear([], [])).toBeNull();
});

it('prices of nothing still have a scale', () => {
  expect(
    pricesNear(sold(['2026-03-01', '0'], ['2026-02-01', '0']), none(2))?.scale.top,
  ).toBeGreaterThan(0);
});
