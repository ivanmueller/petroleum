import { expect, it } from 'vitest';

import type { AroundWell } from '../api/around';
import { madeUpLists, madeUpWell, madeUpWells } from '../test/around';
import { gapsIn, gapsText, wellsOnTheWay } from './way';

const AT = madeUpWell(0).surface;
const TODAY = '2027-01-04';
const NONE = madeUpLists({ licences: [], rigs: [] });
const file = (statusClass: string, extra: Partial<AroundWell> = {}) =>
  madeUpWell(1, { licenceNumber: 'N000001', statusClass, path: null, ...extra });
const way = (wells: AroundWell[], lists = NONE) =>
  wellsOnTheWay(AT, madeUpWells({ wells }), lists, TODAY);

it('puts the lists together by licence, the closest first', () => {
  expect(way([])).toEqual([]);
  // The one for water and the one too far away are left out.
  expect(way([], madeUpLists()).map((w) => [w.licence, w.stage, w.news?.day])).toEqual([
    ['N000002', 0, '2027-01-03'],
    ['N000001', 1, '2027-01-02'],
  ]);
  // Two at one place stand in the order of their licences.
  const [one] = madeUpLists().licences;
  const same = ['N000009', 'N000008'].flatMap((id) => (one ? [{ ...one, licenceNumber: id }] : []));
  const found = way([], madeUpLists({ licences: same, rigs: [] }));
  expect(found.map((w) => w.licence)).toEqual(['N000008', 'N000009']);
});

it('takes how far along a well is from the file where it says more', () => {
  const drilled = way([file('awaiting', { spudDate: '2026-12-01' })], madeUpLists());
  expect(drilled[0]).toMatchObject({ licence: 'N000001', stage: 2 });
  expect(way([file('drilling', { spudDate: '2026-12-01' })])[0]).toMatchObject({
    stage: 1,
    news: { day: '2026-12-01', what: 'Spud' },
  });
  const licensed = { spudDate: null, licenceDate: '2026-06-01', planned: 'Mock Fm' };
  expect(way([file('licensed', licensed)])[0]).toMatchObject({ stage: 0 });
});

it('is being drilled where the file says so, even without the day it was spudded', () => {
  const undated = { spudDate: null, licenceDate: '2026-06-01' };
  expect(way([file('drilling', undated)])[0]).toMatchObject({ stage: 1 });
});

it('takes a rig listed without a place to its licence, whose place another source gives', () => {
  const rigs = madeUpLists().rigs.map((r) => ({ ...r, at: null }));
  const old = file('licensed', { spudDate: null, licenceDate: '2025-06-01' });
  expect(way([old], madeUpLists({ licences: [], rigs }))[0]).toMatchObject({ stage: 1 });
  expect(way([], madeUpLists({ rigs }))[1]).toMatchObject({ licence: 'N000001', stage: 1 });
  // With no place from any of them, nothing can be said of what it is near.
  expect(way([], madeUpLists({ licences: [], rigs }))).toEqual([]);
});

it('leaves out a well that produced or was closed, whatever the lists say', () => {
  for (const over of ['producing', 'inactive', 'suspended', 'abandoned'])
    expect(way([file(over)], madeUpLists()).map((w) => w.licence)).toEqual(['N000002']);
});

it('leaves out a licence more than a year old, unless a rig is listed at it', () => {
  const old = file('licensed', { spudDate: null, licenceDate: '2025-12-31' });
  expect(way([old])).toEqual([]);
  expect(way([old], madeUpLists({ licences: [] })).map((w) => w.stage)).toEqual([1]);
});

it('one company or date not given is not known, never made up', () => {
  const bare = { licensee: null, poolName: null, formation: null, spudDate: '2026-12-01' };
  expect(way([file('awaiting', { ...bare, licenceDate: null })])[0]).toMatchObject({
    company: null,
  });
});

it('names the stretches without a drilling list, not a long weekend', () => {
  expect(gapsIn(['2026-11-01', '2026-11-16', '2026-11-20', '2026-11-25'])).toEqual([
    { from: '2026-11-02', to: '2026-11-15' },
    { from: '2026-11-21', to: '2026-11-24' },
  ]);
  expect(gapsIn([])).toEqual([]);
});

it('says why a well stands where it does only from its own record, never that a rig was there', () => {
  const why = (statusClass: string, extra: Partial<AroundWell>) =>
    way([file(statusClass, extra)])[0];
  const found = way([], madeUpLists());
  expect(found[1]?.why).toMatch(/^A rig was listed/);
  expect(found[0]?.why).toBe('No rig is listed at it in the lists held');
  const spudded = { spudDate: '2026-12-01' };
  expect(why('drilling', spudded)).toMatchObject({
    ...{ stage: 1, why: 'Being drilled, in the list of wells' },
  });
  expect(why('licensed', spudded)).toMatchObject({
    ...{ stage: 1, why: 'Its drilling has a first day in the list of wells' },
  });
  expect(why('awaiting', spudded)?.why).toMatch(/^Drilled and waiting/);
});

it('names the gaps in words, the month once within one', () => {
  expect(gapsText([])).toBeNull();
  const two = gapsIn(madeUpLists().rigDays);
  expect(gapsText(two)?.replace(/\s/g, ' ')).toBe('Nov 2 to 15 or Nov 21 to Jan 1');
});
