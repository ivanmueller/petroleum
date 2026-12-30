import { expect, it } from 'vitest';

import type { AroundWell } from '../api/around';
import { madeUpLists, madeUpWell, madeUpWells } from '../test/around';
import { gapsIn, wellsOnTheWay } from './way';

const AT = madeUpWell(0).surface;
const TODAY = '2027-01-04';
const NONE = madeUpLists({ licences: [], rigs: [] });
const file = (statusClass: string, extra: Partial<AroundWell> = {}) =>
  madeUpWell(1, { licenceNumber: 'N000001', statusClass, path: null, ...extra });
const way = (wells: AroundWell[], lists = NONE) =>
  wellsOnTheWay(AT, madeUpWells({ wells }), lists, TODAY);

it('puts the lists together by licence: the furthest along first, then the newest', () => {
  const list = way([]);
  expect(list).toEqual([]);
  const found = way([], madeUpLists());
  // The one for water and the one too far away are left out.
  expect(found.map((w) => [w.licence, w.stage, w.news?.day])).toEqual([
    ['N000001', 1, '2027-01-02'],
    ['N000002', 0, '2027-01-03'],
  ]);
  expect(found[0]?.found).toEqual({ licences: true, rigs: true, file: false });
});

it('takes how far along a well is from the file where it says more', () => {
  const drilled = way([file('awaiting', { spudDate: '2026-12-01' })], madeUpLists());
  expect(drilled[0]).toMatchObject({ licence: 'N000001', stage: 2, zone: 'Demo' });
  expect(way([file('drilling', { spudDate: '2026-12-01' })])[0]).toMatchObject({
    stage: 1,
    news: { day: '2026-12-01', what: 'Spud' },
  });
  const licensed = { spudDate: null, licenceDate: '2026-06-01', planned: 'Mock Fm' };
  expect(way([file('licensed', licensed)])[0]).toMatchObject({ stage: 0, zone: 'Mock' });
});

it('is being drilled where the file says so, even without the day it was spudded', () => {
  const undated = { spudDate: null, licenceDate: '2026-06-01' };
  expect(way([file('drilling', undated)])[0]).toMatchObject({ stage: 1 });
});

it('takes a rig listed without a place to its licence, whose place another source gives', () => {
  const rigs = madeUpLists().rigs.map((r) => ({ ...r, at: null }));
  const old = file('licensed', { spudDate: null, licenceDate: '2025-06-01' });
  expect(way([old], madeUpLists({ licences: [], rigs }))[0]).toMatchObject({ stage: 1 });
  expect(way([], madeUpLists({ rigs }))[0]).toMatchObject({ licence: 'N000001', stage: 1 });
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

it('one company, zone or date not given is not known, never made up', () => {
  const bare = { licensee: null, poolName: null, formation: null, spudDate: '2026-12-01' };
  expect(way([file('awaiting', { ...bare, licenceDate: null })])[0]).toMatchObject({
    company: null,
    zone: null,
  });
});

it('names the stretches without a drilling list, not a long weekend', () => {
  expect(gapsIn(['2026-11-01', '2026-11-16', '2026-11-20', '2026-11-25'])).toEqual([
    { from: '2026-11-02', to: '2026-11-15' },
    { from: '2026-11-21', to: '2026-11-24' },
  ]);
  expect(gapsIn([])).toEqual([]);
});
