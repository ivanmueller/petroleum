import { describe, expect, it } from 'vitest';

import type { WellRow } from './answer';
import {
  applyFilters,
  backwards,
  calendarDate,
  emptyFilter,
  filterText,
  operatorOptions,
  poolFor,
  removeFilter,
  setFilter,
  setFilterOff,
  albertaToday,
  presetStart,
  resolveFilters,
  spudCounts,
  spudDate,
  statusOptions,
  type SpudFilter,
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

describe('the spud date', () => {
  it('is read only from a real calendar date (F-456-6-D1-04, F-499-1-D1-04)', () => {
    expect(spudDate({ spudDate: '2024-02-29' })).toBe('2024-02-29');
    expect(spudDate({ spudDate: '2025-02-29' })).toBeNull();
    expect(spudDate({ spudDate: '2025-13-01' })).toBeNull();
    expect(spudDate({ spudDate: '2025-04-31' })).toBeNull();
    expect(spudDate({ spudDate: '2025-1-01' })).toBeNull();
    expect(spudDate({ spudDate: '2025-01-01T00:00' })).toBeNull();
    expect(spudDate({ spudDate: '' })).toBeNull();
    expect(spudDate({ spudDate: null })).toBeNull();
    expect(calendarDate('10000-01-01')).toBeNull();
    expect(calendarDate('0099-01-01')).toBe('0099-01-01');
  });

  it('takes today from Alberta’s calendar, whatever the browser’s zone (F-499-1-R1-01)', () => {
    // 03:00 UTC on 8 Dec is still 7 Dec in Alberta (UTC-7).
    expect(albertaToday(new Date('2026-12-08T03:00:00Z'))).toBe('2026-12-07');
    expect(albertaToday(new Date('2026-12-08T07:00:00Z'))).toBe('2026-12-08');
    // Summer time, UTC-6.
    expect(albertaToday(new Date('2026-07-01T05:59:00Z'))).toBe('2026-06-30');
    expect(albertaToday(new Date('2026-07-01T06:00:00Z'))).toBe('2026-07-01');
  });
});

const spud = (over: Partial<SpudFilter> = {}): SpudFilter => ({
  kind: 'spud',
  from: null,
  to: null,
  preset: null,
  noNull: true,
  ...over,
});

describe('the presets', () => {
  it('hold as many days as they say, today one of them (F-499-1-R1-02)', () => {
    expect(presetStart('today', '2026-03-01')).toBe('2026-03-01');
    expect(presetStart('7d', '2026-03-01')).toBe('2026-02-23');
    expect(presetStart('30d', '2024-03-01')).toBe('2024-02-01');
    expect(presetStart('90d', '2026-01-15')).toBe('2025-10-18');
    const days = (from: string, to: string) =>
      (Date.parse(`${to}T00:00Z`) - Date.parse(`${from}T00:00Z`)) / 86_400_000 + 1;
    for (const [key, n] of [
      ['7d', 7],
      ['30d', 30],
      ['90d', 90],
    ] as const)
      expect(days(presetStart(key, '2026-12-08'), '2026-12-08')).toBe(n);
  });

  it('count calendar months back, a shorter month ending at its last day', () => {
    expect(presetStart('6m', '2026-08-31')).toBe('2026-02-28');
    expect(presetStart('6m', '2024-08-31')).toBe('2024-02-29');
    expect(presetStart('9m', '2026-03-15')).toBe('2025-06-15');
    expect(presetStart('1y', '2024-02-29')).toBe('2023-02-28');
    expect(presetStart('1y', '2026-12-31')).toBe('2025-12-31');
  });

  it('are turned into dates for one day, and only the spud filter changes', () => {
    const fs: WellFilter[] = [spud({ preset: '7d' }), { kind: 'status', values: ['producing'] }];
    expect(resolveFilters(fs, '2026-03-01')).toEqual([
      spud({ from: '2026-02-23', to: '2026-03-01' }),
      { kind: 'status', values: ['producing'] },
    ]);
    expect(resolveFilters(fs, '2026-03-02')[0]).toEqual(
      spud({ from: '2026-02-24', to: '2026-03-02' }),
    );
  });
});

describe('the filters', () => {
  it('pass every well when there are none, or when each is empty', () => {
    expect(uwis(applyFilters([], wells))).toEqual(['a', 'b', 'c', 'd']);
    const empty = (['spud', 'status', 'operator'] as const).map(emptyFilter);
    expect(uwis(applyFilters(empty, wells))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keep a day or a range, and leave out a well with no spud date once one is set', () => {
    const f = (from: string | null, to: string | null) => spud({ from, to });
    expect(uwis(applyFilters([f('2020-06-30', '2020-06-30')], wells))).toEqual(['b']);
    expect(uwis(applyFilters([f('2019-01-01', '2025-12-31')], wells))).toEqual(['a', 'b', 'c']);
    expect(uwis(applyFilters([f(null, '2019-01-01')], wells))).toEqual(['a']);
    expect(uwis(applyFilters([f('2020-07-01', null)], wells))).toEqual(['c']);
  });

  it('keep a well with no spud date when asked to (F-499)', () => {
    const f = spud({ from: '2020-07-01', noNull: false });
    expect(uwis(applyFilters([f], wells))).toEqual(['c', 'd']);
    // With no range, the box changes nothing: every well is kept.
    expect(uwis(applyFilters([spud({ noNull: true })], wells))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keep the wells of a preset, counted from the day given', async () => {
    const { passes } = await import('./filters');
    const f = spud({ preset: '30d' });
    expect(passes(f, well('x', { spudDate: '2026-01-02' }), '2026-01-31')).toBe(true);
    expect(passes(f, well('x', { spudDate: '2026-01-01' }), '2026-01-31')).toBe(false);
    expect(passes(f, well('x', { spudDate: '2026-02-01' }), '2026-01-31')).toBe(false);
    expect(passes(f, well('x', { spudDate: null }), '2026-01-31')).toBe(false);
  });

  it('keep nothing for a range that runs backwards, wells with no date too (F-499-1-D1-03)', () => {
    const f = spud({ from: '2025-01-01', to: '2019-01-01', noNull: false });
    expect(backwards(f)).toBe(true);
    expect(applyFilters([f], wells)).toEqual([]);
    expect(backwards(spud({ from: '2019-01-01', to: '2025-01-01' }))).toBe(false);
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
      spud({ from: '2019-01-01', to: '2025-12-31' }),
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
    expect(filterText(spud({ from: '2025-11-07', to: '2025-11-07' }))).toBe('7 Nov 2025');
    expect(filterText(spud({ from: '2019-01-01', to: '2025-12-31' }))).toBe(
      '1 Jan 2019 to 31 Dec 2025',
    );
    expect(filterText(spud({ to: '2020-03-09' }))).toBe('To 9 Mar 2020');
    expect(filterText(spud({ from: '2020-03-09' }))).toBe('From 9 Mar 2020');
    expect(filterText(spud({ preset: '6m' }))).toBe('Last 6 months');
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

  it('count the wells a spud filter keeps, and those with no date', () => {
    expect(spudCounts(spud({ from: '2020-01-01' }), wells, '2026-01-01')).toEqual({
      kept: 2,
      of: 4,
      noDate: 1,
    });
  });
});

describe('a filter turned off by its eye (F-502-1)', () => {
  const wells = [
    well('1', { statusClass: 'producing' }),
    well('2', { statusClass: 'suspended' }),
    well('3', { statusClass: 'abandoned' }),
  ];
  const status: WellFilter = { kind: 'status', values: ['suspended'] };
  const today = '2026-12-08';

  it('applies to nothing once resolved, and narrows again once on', () => {
    const off = setFilterOff([status], 'status', true);
    expect(off[0]).toEqual({ kind: 'status', values: ['suspended'], off: true });
    expect(resolveFilters(off, today)).toEqual([]);
    expect(applyFilters(resolveFilters(off, today), wells)).toHaveLength(3);
    const on = setFilterOff(off, 'status', false);
    expect(on[0]).toEqual(status);
    expect(applyFilters(resolveFilters(on, today), wells).map((w) => w.uwi)).toEqual(['2']);
  });

  it('a filter made before the eye reads as on', () => {
    expect(resolveFilters([status], today)).toEqual([status]);
  });

  it('a change of its choices keeps it off; only its eye turns it on', () => {
    const off = setFilterOff([status], 'status', true);
    const changed = setFilter(off, { kind: 'status', values: ['abandoned'] });
    expect(changed[0]).toEqual({ kind: 'status', values: ['abandoned'], off: true });
    // A new filter given as off is still added on: its eye is set only by setFilterOff.
    expect(setFilter([], { kind: 'status', values: [], off: true })[0]).toEqual({
      kind: 'status',
      values: [],
    });
  });

  it('a kind not held, or already so, gives the same list back', () => {
    const list = [status];
    expect(setFilterOff(list, 'operator', true)).toBe(list);
    expect(setFilterOff(list, 'status', false)).toBe(list);
  });

  it('the spud preset of an off filter is not resolved, and the others are', () => {
    const spud: WellFilter = { kind: 'spud', from: null, to: null, preset: '7d', noNull: true };
    const list = setFilterOff([spud, status], 'spud', true);
    expect(resolveFilters(list, today)).toEqual([status]);
    expect(removeFilter(list, 'spud')).toEqual([status]);
  });
});
