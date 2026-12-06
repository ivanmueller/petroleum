import { describe, expect, it } from 'vitest';

import type { OilMonth, WellRow } from './answer';
import { madeUpSource } from './madeUp';
import { depthText, matches, normalise, oilOf, oilText, QUERY_MAX, tableRows } from './table';

const well = (uwi: string, over: Partial<WellRow> = {}): WellRow => ({
  uwi,
  licenceNumber: `X${uwi}`,
  wellName: null,
  licensee: 'Operator Alder',
  statusClass: 'producing',
  spudDate: '2020-05-01',
  totalDepthM: null,
  surface: [-114, 54],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});

const month = (oil: [string, number | null][]): OilMonth => ({
  month: '2026-10',
  unit: 'm3',
  preliminary: true,
  loadedOn: '2026-11-30',
  oil: new Map(oil),
});

describe('the table’s rows', () => {
  const wells = [
    well('100/00-01-001-01W0/00', { wellName: 'Made-up Alder 1' }),
    well('100/00-02-001-01W0/00', { statusClass: 'suspended', licensee: 'Operator Birch' }),
    well('100/00-03-001-01W0/00', { licensee: null }),
    // Not drawable: no surface location, so not on the map and not in the table.
    well('100/00-04-001-01W0/00', { surface: null }),
  ];

  it('are the drawable wells, in their order, as the map draws them', () => {
    const { layer, rows } = tableRows(wells, [], '');
    expect(layer.map((w) => w.uwi.slice(7, 9))).toEqual(['01', '02', '03']);
    expect(rows).toEqual(layer);
  });

  it('follow the layer’s filters before the search', () => {
    const { layer, rows } = tableRows(wells, [{ kind: 'status', values: ['suspended'] }], '');
    expect(layer.map((w) => w.licensee)).toEqual(['Operator Birch']);
    expect(rows).toEqual(layer);
    // The search narrows only what the filters let through.
    expect(
      tableRows(wells, [{ kind: 'status', values: ['suspended'] }], 'alder').rows,
    ).toHaveLength(0);
  });

  it('search the UWI, the licence, the well’s name and the operator, whatever the case', () => {
    expect(tableRows(wells, [], 'BIRCH').rows.map((w) => w.licensee)).toEqual(['Operator Birch']);
    expect(tableRows(wells, [], 'made-up alder').rows).toHaveLength(1);
    expect(tableRows(wells, [], 'x100/00-03').rows).toHaveLength(1);
    expect(tableRows(wells, [], '00-02-001').rows).toHaveLength(1);
    expect(tableRows(wells, [], 'operator').rows).toHaveLength(2);
  });

  it('take a query of spaces as no query, and compare in NFKC', () => {
    expect(tableRows(wells, [], '   ').rows).toHaveLength(3);
    // A full-width letter matches its plain form.
    expect(tableRows(wells, [], 'ＢＩＲＣＨ').rows).toHaveLength(1);
    expect(normalise('  Ａlder ')).toBe('alder');
  });

  it('skip the fields a well does not have', () => {
    const w = well('a', { licensee: null, wellName: null });
    expect(matches(w, 'null')).toBe(false);
    expect(matches(w, '')).toBe(true);
  });

  it('read no more of a query than the box takes', () => {
    const long = 'birch' + 'x'.repeat(QUERY_MAX);
    expect(tableRows(wells, [], long).rows).toHaveLength(0);
    expect(tableRows(wells, [], 'birch'.padEnd(QUERY_MAX + 5, ' ')).rows).toHaveLength(1);
  });
});

describe('the cells', () => {
  it('write a depth with the separators, and no depth as "—"', () => {
    expect(depthText(2345)).toBe('2,345');
    expect(depthText(1234.5)).toBe('1,234.5');
    expect(depthText(null)).toBe('—');
  });

  it('give a zero oil as 0, and no value or no line as unknown, never zero', () => {
    const m = month([
      ['a', 0],
      ['b', null],
      ['c', 1250],
    ]);
    expect(oilText(oilOf(well('a'), m))).toBe('0');
    expect(oilOf(well('b'), m)).toBeNull();
    expect(oilOf(well('d'), m)).toBeNull();
    expect(oilText(oilOf(well('c'), m))).toBe('1,250');
  });
});

describe('the whole layer of the made-up records (All)', () => {
  it('is every made-up well, in the shape of an answer', () => {
    const source = madeUpSource([well('a'), well('b')]);
    const all = source.allWells?.();
    expect(all?.wells.map((w) => w.uwi)).toEqual(['a', 'b']);
    expect(all?.truncated).toBe(false);
  });

  it('is cut at the route’s limit, and says so', () => {
    const all = madeUpSource([well('a'), well('b'), well('c')], 2).allWells?.();
    expect(all?.wells).toHaveLength(2);
    expect(all?.truncated).toBe(true);
  });
});
