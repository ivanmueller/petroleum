import { describe, expect, it } from 'vitest';

import { kilometres, type Point } from '../home/nearby';
import { madeUpMonths, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel, madeUpPast } from '../test/landSales';
import {
  boxAround,
  figuresOf,
  latestRate,
  linesOf,
  middleOfLines,
  scaleOf,
  shortUwi,
  soldNear,
  startOf,
  wellsNear,
} from './around';

const AT: Point = [-115, 53];
const wells = wellsNear(madeUpWell(0).surface, madeUpWells());
const [one] = wells;
if (!one) throw new Error('no well');

describe('the wells around a parcel (F-550)', () => {
  it('asks for a box that holds the whole circle of 10 km', () => {
    const { west, south, east, north } = boxAround(AT);
    for (const edge of [
      [west, 53],
      [east, 53],
      [-115, south],
      [-115, north],
    ] satisfies Point[]) {
      expect(kilometres(AT, edge)).toBeGreaterThanOrEqual(10);
      expect(kilometres(AT, edge)).toBeLessThan(10.3);
    }
  });

  it('keeps the producing wells within 10 km, the closest first', () => {
    expect(wells.map((w) => w.uwi.slice(3, 5))).toEqual(['01', '02', '03', '04', '05']);
    expect(wells.map((w) => w.type)).toEqual(['oil', 'oil', 'oil', 'oil', 'gas']);
    // A pool's own name; never the play's it was loaded for (F-558-8).
    expect(wells.map((w) => w.zone)).toEqual(['Demo A', 'Demo A', 'Demo A', 'Demo A', null]);
    expect(one.company).toBe('Sample Energy');
  });

  it('leaves out a service well in use, and names a play by its pool’s code (F-558-8)', () => {
    const answer = madeUpWells({
      wells: [
        madeUpWell(1, { statusType: 'Injection', fluid: 'Gas' }),
        madeUpWell(2, { poolCode: 728001, poolName: 'DUVERNY A' }),
      ],
    });
    const near = wellsNear(madeUpWell(0).surface, answer);
    expect(near.map((w) => [w.uwi.slice(3, 5), w.zone])).toEqual([['02', 'Duvernay']]);
  });

  it('calls only crude oil oil and only gas gas; anything else is neither', () => {
    const typed = (fluid: string | null) =>
      wellsNear(madeUpWell(0).surface, madeUpWells({ wells: [madeUpWell(1, { fluid })] }))[0]?.type;
    expect(typed('Gas')).toBe('gas');
    expect(typed('Coalbed methane-coals&oth lith')).toBe('gas');
    expect(typed('Water')).toBeNull();
    expect(typed('Crude bitumen')).toBeNull();
    expect(typed(null)).toBeNull();
  });

  it('shortens an identifier to the place it names', () => {
    expect(shortUwi('00/11-00-030-27W0/2')).toBe('11-00-030-27W0');
  });
});

describe('rates (F-550)', () => {
  it('are a calendar day’s, leap years too', () => {
    expect(latestRate(madeUpMonths('2026-10', [310]), 'oil')).toEqual({
      month: '2026-10',
      rate: 10,
      current: true,
    });
    expect(latestRate(madeUpMonths('2024-02', [290]), 'oil')?.rate).toBe(10);
  });

  it('a month not known or not read is passed over, never zero, and an older one is said to be', () => {
    const answer = madeUpMonths('2026-08', [310, 300, null]);
    expect(latestRate(answer, 'oil')).toEqual({ month: '2026-09', rate: 10, current: false });
    expect(latestRate({ ...answer, notRead: ['2026-09'] }, 'oil')?.month).toBe('2026-08');
    expect(latestRate(answer, 'gas')).toBeNull();
    // A known zero is a zero.
    expect(latestRate(madeUpMonths('2026-10', [0]), 'oil')?.rate).toBe(0);
  });

  it('a start is known only for a well spudded in the months loaded, all of them read', () => {
    const answer = madeUpMonths('2024-05', [0, 310]);
    expect(startOf(one, answer)).toEqual({ month: '2024-06', first: true });
    expect(startOf({ ...one, spudDate: '2021-12-31' }, answer)?.first).toBe(false);
    expect(startOf({ ...one, spudDate: null }, answer)?.first).toBe(false);
    expect(startOf(one, { ...answer, notRead: ['2024-04'] })?.first).toBe(false);
    const source = { ...answer.source, firstMonth: null };
    expect(startOf(one, { ...answer, source })?.first).toBe(false);
    expect(startOf(one, madeUpMonths('2024-05', [0, null]))).toBeNull();
    // An earlier month listed without its oil: not known, never a zero. The gas it never made says nothing.
    const unsure = startOf(one, madeUpMonths('2024-04', [0, null, 310]));
    expect(unsure).toEqual({ month: '2024-06', first: false });
  });
});

describe('the wells by month on production (F-550)', () => {
  const line = (uwi: string, rates: (number | null)[]) => ({ uwi, rates });

  it('sets each well’s first month at one, leaves a gap where a month is missing', () => {
    const answer = madeUpMonths('2026-05', [0, 300, null, 310, 310]);
    answer.months.splice(4, 1);
    const [found] = linesOf([one], new Map([[one.uwi, answer]]), 'oil');
    expect(found?.rates).toEqual([10, null, 10]);
  });

  it('leaves out a well whose start is not known, and one of another product', () => {
    const production = new Map([[one.uwi, madeUpMonths('2026-05', [310])]]);
    expect(linesOf([{ ...one, spudDate: '2010-01-01' }], production, 'oil')).toEqual([]);
    expect(linesOf([one], production, 'gas')).toEqual([]);
  });

  it('the middle goes on only while three wells are known', () => {
    const three = [line('a', [10, 9, 8]), line('b', [30, 20]), line('c', [20, 40, null, 5])];
    expect(middleOfLines(three)).toEqual([20, 20]);
    expect(middleOfLines(three.slice(0, 2))).toEqual([]);
  });
});

it('the parcels sold nearby, the newest first; never itself, nor one not sold', () => {
  const parcel = madeUpParcel(5, JAN_13, null, null);
  const past = madeUpPast();
  expect(soldNear(parcel, past).map(({ sold }) => sold.contractNo)).toEqual(['Y0101', 'Y0102']);
  const [first] = past;
  if (!first) throw new Error('no parcel');
  expect(soldNear(first, past).map(({ sold }) => sold.contractNo)).toEqual(['Y0102']);
});

describe('what the production chart says first', () => {
  it('leads with the highest month, not the first, then the twelfth and the last', () => {
    const middle = [68, 106, 92, 83, 80, 74, 69, 64, 60, 57, 55, 51, 50];
    expect(figuresOf(middle)).toEqual([
      { name: 'Peak, month 2', month: 2, rate: 106 },
      { name: 'Month 12', month: 12, rate: 51 },
      { name: 'Month 13', month: 13, rate: 50 },
    ]);
    expect(figuresOf([20, 18])).toEqual([
      { name: 'Peak, month 1', month: 1, rate: 20 },
      { name: 'Month 2', month: 2, rate: 18 },
    ]);
    expect(figuresOf([])).toEqual([]);
  });

  it('ends its scale at the first line over the highest well', () => {
    expect(scaleOf(145)).toEqual({ step: 50, steps: 3, top: 150 });
    expect(scaleOf(200)).toEqual({ step: 50, steps: 4, top: 200 });
    expect(scaleOf(0.3).top).toBeGreaterThanOrEqual(0.3);
  });
});
