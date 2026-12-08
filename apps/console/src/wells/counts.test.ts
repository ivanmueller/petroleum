import { describe, expect, it } from 'vitest';

import type { OilMonth, WellRow } from './answer';
import { drawable, oilTotal, statusCounts, symbolCounts, topOperators } from './counts';

const well = (uwi: string, patch: Partial<WellRow> = {}): WellRow => ({
  uwi,
  licenceNumber: `X${uwi}`,
  wellName: null,
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  spudDate: null,
  totalDepthM: null,
  surface: [-114, 54],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...patch,
});

const monthOf = (oil: [string, number | null][]): OilMonth => ({
  month: '2026-10',
  unit: 'm3',
  preliminary: true,
  loadedOn: '2026-11-30',
  oil: new Map(oil),
});

describe('the legend’s counts', () => {
  it('counts each status in the fixed order, only those present', () => {
    const wells = [
      well('a', { statusClass: 'licensed' }),
      well('b', { statusClass: 'producing' }),
      well('c', { statusClass: 'licensed' }),
    ];
    expect(statusCounts(wells)).toEqual([
      { status: 'producing', count: 1 },
      { status: 'licensed', count: 2 },
    ]);
  });

  it('a status the seven do not hold, or a location out of range, is never drawn', () => {
    const odd = well('x', { statusClass: 'unknown' as WellRow['statusClass'] });
    const nowhere = well('y', { surface: null });
    const far = well('z', { surface: [200, 10] });
    expect(drawable([odd, nowhere, far, well('a')]).map((w) => w.uwi)).toEqual(['a']);
  });

  it('the top four operators, ties by name', () => {
    const wells = ['D', 'C', 'B', 'A', 'E', 'E'].map((name, i) =>
      well(String(i), { licensee: name }),
    );
    expect(topOperators(wells)).toEqual([
      { name: 'E', count: 2 },
      { name: 'A', count: 1 },
      { name: 'B', count: 1 },
      { name: 'C', count: 1 },
    ]);
  });
});

describe('the oil total (F-456-5-D1-04)', () => {
  it('an unknown value is left out of the sum and counted apart, never as zero', () => {
    const wells = [well('a'), well('b'), well('c')];
    expect(
      oilTotal(
        wells,
        monthOf([
          ['a', 10],
          ['b', null],
        ]),
      ),
    ).toEqual({
      total: 10,
      known: 1,
      of: 3,
    });
  });

  it('when no value is known, there is no total', () => {
    expect(oilTotal([well('a')], monthOf([['a', null]]))).toEqual({ total: null, known: 0, of: 1 });
    expect(oilTotal([well('a')], monthOf([]))).toEqual({ total: null, known: 0, of: 1 });
  });

  it('a well with no line in the month is unknown, and counted as such (F-456-5-R1-02)', () => {
    expect(oilTotal([well('a'), well('b')], monthOf([['a', 10]]))).toEqual({
      total: 10,
      known: 1,
      of: 2,
    });
  });

  it('only the wells shown are added', () => {
    expect(
      oilTotal(
        [well('a')],
        monthOf([
          ['a', 5],
          ['b', 7],
        ]),
      ),
    ).toEqual({
      total: 5,
      known: 1,
      of: 1,
    });
  });
});

describe('symbolCounts (F-510-3b)', () => {
  it('counts each symbol of the wells given; a well its fields do not place is Not classified', () => {
    const counts = symbolCounts([
      well('a', { statusFluid: 'Crude Oil' }),
      well('b', { statusFluid: 'Crude Oil' }),
      well('c', { statusFluid: 'Gas', statusClass: 'suspended' }),
      well('d'),
    ]);
    expect([...counts.entries()]).toEqual([
      ['oil', 2],
      ['gas-suspended', 1],
      ['unclassified', 1],
    ]);
    expect(symbolCounts([]).size).toBe(0);
  });
});
