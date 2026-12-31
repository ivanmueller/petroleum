import { expect, it } from 'vitest';

import type { ProductionAnswer } from '../wells/production';
import { madeUpWell, madeUpWells, madeUpYears } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import { firstYearOf, quantile, yearsOf, zonesOffered } from './firstYear';
import type { WellsState } from './useAround';

const BBL = 6.2898;
const PNG = 'PETROLEUM AND NATURAL GAS ';
const parcel = madeUpParcel(5, JAN_13, null, '256', { zone: `${PNG}IN THE DUVERNAY FM(D9)` });
const state = (
  answers: readonly ProductionAnswer[],
  pools: readonly string[] = [],
  spud = '2022-06-01',
): WellsState => {
  const answer = madeUpWells({
    wells: answers.map((_, i) =>
      madeUpWell(i + 1, { poolName: pools[i] ?? 'DUVERNAY A', spudDate: spud }),
    ),
  });
  const at = madeUpWell(0).surface;
  const wells = wellsNear(at, answer);
  const production = new Map(
    answers.map((a, i) => [`00/${String(i + 1).padStart(2, '0')}-00-000-00W0/0`, a]),
  );
  return { phase: 'ready', answer, wells, production, failed: 0 };
};

it('takes the first twelve months a day, the middle well, and its spread', () => {
  const first = firstYearOf(
    parcel,
    state([madeUpYears([10, 5, 4]), madeUpYears([20, 8, 6]), madeUpYears([30, 9, 3])]),
  );
  expect(first?.read).toBe(3);
  expect(first?.middle).toBeCloseTo(20 * BBL, 6);
  expect(first?.low).toBeCloseTo(15 * BBL, 6);
  expect(first?.high).toBeCloseTo(25 * BBL, 6);
  // 50, 60 and 70 per cent less; then 20, 25 and 66.7.
  expect(first?.second).toEqual({ pct: expect.closeTo(60, 6) as number, of: 3 });
  expect(first?.after).toEqual({ pct: expect.closeTo(25, 6) as number, of: 3 });
});

it('gives no middle under three wells, and no fall from wells too young for one', () => {
  const first = firstYearOf(parcel, state([madeUpYears([10, 5]), madeUpYears([20, 8])]));
  expect(first).toMatchObject({ middle: null, low: null, high: null, second: null, after: null });
  expect(first?.wells).toHaveLength(2);
  const young = firstYearOf(parcel, state([1, 2, 3].map((n) => madeUpYears([n]))));
  expect(young?.middle).toBeCloseTo(2 * BBL, 6);
  expect(young?.second).toBeNull();
});

it('counts only wells in a zone offered, and the Duvernay’s alone where it is offered', () => {
  const answers = [1, 2, 3, 4].map((n) => madeUpYears([n]));
  const mixed = state(answers, ['DUVERNAY A', 'VIKING B', 'NOT A ZONE KNOWN', 'DUVERNAY B']);
  expect(firstYearOf(parcel, mixed)?.read).toBe(2);
  const all = { ...parcel, zone: `${PNG}FROM SURFACE TO BASEMENT` };
  expect(firstYearOf(all, mixed)?.read).toBe(2);
  const viking = { ...parcel, zone: `${PNG}IN THE VIKING FM(D5)` };
  expect(firstYearOf(viking, mixed)?.read).toBe(1);
  // A tract's lines, as loaded.
  const lines = { ...parcel, tractRights: [`${PNG}FROM SURFACE; TO THE BASE OF THE VIKING FM`] };
  expect(firstYearOf(lines, mixed)?.read).toBe(1);
  // Words not settled: nothing is taken for offered.
  expect(zonesOffered({ ...parcel, zone: 'MADE-UP RIGHTS' })).toBeNull();
  expect(firstYearOf({ ...parcel, zone: 'MADE-UP RIGHTS' }, mixed)).toBeNull();
});

it('leaves out a well that may have started before the months loaded', () => {
  expect(firstYearOf(parcel, state([madeUpYears([10])], [], '2015-06-01'))?.wells).toHaveLength(0);
});

it('ends at a month not known, and never counts it as zero', () => {
  const whole = madeUpYears([10, 5]);
  expect(yearsOf(whole, '2023-01')).toHaveLength(2);
  const without = (change: Partial<ProductionAnswer>) =>
    yearsOf({ ...whole, ...change }, '2023-01').length;
  expect(without({ notRead: ['2024-03'] })).toBe(1);
  expect(without({ months: whole.months.filter((m) => m.month !== '2023-05') })).toBe(0);
  expect(
    without({ months: whole.months.map((m) => (m.month === '2024-03' ? { ...m, oil: null } : m)) }),
  ).toBe(1);
});

it('adds condensate to oil, and has nothing for a well that made neither', () => {
  const both = madeUpYears([10]);
  const months = both.months.map((m) => ({ ...m, condensate: (m.oil ?? 0) / 2 }));
  expect(yearsOf({ ...both, months }, '2023-01')[0]).toBeCloseTo(15 * BBL, 6);
  const dry = both.months.map((m) => ({ ...m, oil: null, gas: 100 }));
  expect(yearsOf({ ...both, months: dry }, '2023-01')).toEqual([]);
});

it('says no fall when the middle well made more', () => {
  expect(
    firstYearOf(parcel, state([1, 2, 3].map((n) => madeUpYears([n, 2 * n]))))?.second,
  ).toBeNull();
});

it('finds a share of the way up a list', () => {
  expect(quantile([3, 1, 2, 4], 0.25)).toBeCloseTo(1.75);
  expect(quantile([], 0.5)).toBeNull();
});
