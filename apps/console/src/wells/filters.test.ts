import { describe, expect, it } from 'vitest';

import type { WellRow } from './answer';
import {
  applyFilters,
  backwards,
  emptyFilter,
  filterText,
  operatorOptions,
  poolFor,
  removeFilter,
  setFilter,
  spudCounts,
  spudYear,
  statusOptions,
  yearOptions,
  type WellFilter,
} from './filters';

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

const wells = [
  well('a', { spudDate: '2019-01-01' }),
  well('b', { spudDate: '2020-06-30', statusClass: 'suspended', licensee: 'Operator Birch' }),
  well('c', { spudDate: '2025-12-31', licensee: null }),
  well('d', { spudDate: null, statusClass: 'licensed' }),
];
const uwis = (ws: WellRow[]) => ws.map((w) => w.uwi);

describe('the spud year', () => {
  it('is read only from a real calendar date (F-456-6-D1-04)', () => {
    expect(spudYear({ spudDate: '2024-02-29' })).toBe(2024);
    expect(spudYear({ spudDate: '2025-02-29' })).toBeNull();
    expect(spudYear({ spudDate: '2025-13-01' })).toBeNull();
    expect(spudYear({ spudDate: '2025-04-31' })).toBeNull();
    expect(spudYear({ spudDate: '2025-1-01' })).toBeNull();
    expect(spudYear({ spudDate: '2025-01-01T00:00' })).toBeNull();
    expect(spudYear({ spudDate: '' })).toBeNull();
    expect(spudYear({ spudDate: null })).toBeNull();
  });
});

describe('the filters', () => {
  it('pass every well when there are none, or when each is empty', () => {
    expect(uwis(applyFilters([], wells))).toEqual(['a', 'b', 'c', 'd']);
    const empty = (['spud', 'status', 'operator'] as const).map(emptyFilter);
    expect(uwis(applyFilters(empty, wells))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keep a year or a range, and leave out a well with no spud year once a bound is set', () => {
    const f = (from: number | null, to: number | null): WellFilter => ({ kind: 'spud', from, to });
    expect(uwis(applyFilters([f(2020, 2020)], wells))).toEqual(['b']);
    expect(uwis(applyFilters([f(2019, 2025)], wells))).toEqual(['a', 'b', 'c']);
    expect(uwis(applyFilters([f(null, 2019)], wells))).toEqual(['a']);
    expect(uwis(applyFilters([f(2021, null)], wells))).toEqual(['c']);
  });

  it('keep nothing for a range that runs backwards, and say it runs backwards', () => {
    const f: WellFilter = { kind: 'spud', from: 2025, to: 2019 };
    expect(backwards(f)).toBe(true);
    expect(applyFilters([f], wells)).toEqual([]);
    expect(backwards({ kind: 'spud', from: 2019, to: 2025 })).toBe(false);
  });

  it('keep the ticked statuses and operators, a missing operator as its own choice', () => {
    expect(uwis(applyFilters([{ kind: 'status', values: ['suspended'] }], wells))).toEqual(['b']);
    expect(uwis(applyFilters([{ kind: 'operator', values: [null] }], wells))).toEqual(['c']);
    expect(
      uwis(
        applyFilters([{ kind: 'operator', values: ['Operator Alder', 'Operator Birch'] }], wells),
      ),
    ).toEqual(['a', 'b', 'd']);
  });

  it('all have to pass', () => {
    const fs: WellFilter[] = [
      { kind: 'spud', from: 2019, to: 2025 },
      { kind: 'operator', values: ['Operator Alder'] },
    ];
    expect(uwis(applyFilters(fs, wells))).toEqual(['a']);
  });

  it('hold one filter of each kind', () => {
    let fs = setFilter([], emptyFilter('status'));
    fs = setFilter(fs, { kind: 'status', values: ['producing'] });
    expect(fs).toEqual([{ kind: 'status', values: ['producing'] }]);
    fs = setFilter(fs, emptyFilter('spud'));
    expect(fs.map((f) => f.kind)).toEqual(['status', 'spud']);
    expect(removeFilter(fs, 'status').map((f) => f.kind)).toEqual(['spud']);
  });
});

describe('the summaries', () => {
  it('say the board’s words', () => {
    expect(filterText(emptyFilter('spud'))).toBe('Any');
    expect(filterText({ kind: 'spud', from: 2025, to: 2025 })).toBe('2025');
    expect(filterText({ kind: 'spud', from: 2019, to: 2025 })).toBe('2019 to 2025');
    expect(filterText({ kind: 'spud', from: null, to: 2020 })).toBe('Up to 2020');
    expect(filterText({ kind: 'spud', from: 2020, to: null })).toBe('2020 to now');
    expect(filterText(emptyFilter('status'))).toBe('Any');
    expect(filterText({ kind: 'operator', values: ['B', null] })).toBe('B, No operator named');
    expect(
      filterText({ kind: 'status', values: ['abandoned', 'producing', 'suspended', 'drilling'] }),
    ).toMatch(/^Producing or injecting, .+ and 2 more$/);
  });
});

describe('the counts of the options', () => {
  it('are taken over the wells the other filters let through', () => {
    const fs: WellFilter[] = [
      { kind: 'status', values: ['suspended'] },
      { kind: 'operator', values: ['Operator Alder'] },
    ];
    // The status counts ignore the status filter but keep the operator one.
    const pool = poolFor('status', fs, wells);
    expect(uwis(pool)).toEqual(['a', 'd']);
    const counts = Object.fromEntries(statusOptions(pool).map((o) => [o.value, o.count]));
    expect(counts).toMatchObject({ producing: 1, licensed: 1, suspended: 0 });
    expect(statusOptions(pool)).toHaveLength(7);
  });

  it('keep a chosen operator the view lacks, at 0, and a missing operator last', () => {
    const opts = operatorOptions(wells, ['Operator Zed']);
    expect(opts.map((o) => [o.name, o.count])).toEqual([
      ['Operator Alder', 2],
      ['Operator Birch', 1],
      ['Operator Zed', 0],
      ['No operator named', 1],
    ]);
  });

  it('count the wells a spud filter keeps, and those with no year', () => {
    expect(spudCounts({ kind: 'spud', from: 2020, to: null }, wells)).toEqual({
      kept: 2,
      of: 4,
      noYear: 1,
    });
  });
});

describe('the years offered', () => {
  it('run from this year down to 1900 whatever is in view (F-456-6-D1-02)', () => {
    const years = yearOptions(2026, [], []);
    expect(years[0]).toBe(2026);
    expect(years.at(-1)).toBe(1900);
    expect(years).toHaveLength(127);
    expect(years).toContain(2019);
  });

  it('add a year received or chosen outside that range, newest first', () => {
    const years = yearOptions(2026, [well('x', { spudDate: '2027-01-01' })], [1890]);
    expect(years[0]).toBe(2027);
    expect(years.at(-1)).toBe(1890);
  });
});
