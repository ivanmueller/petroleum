import { expect, it, vi } from 'vitest';

import { aroundFromWorker } from './around';
import { parseLists } from './lists';

const list = (latestListDate: string | null, ...rows: Record<string, unknown>[]) => ({
  source: { latestListDate },
  located: {
    features: rows.map((properties) => ({ geometry: { coordinates: [-118, 54] }, properties })),
  },
  truncated: false,
  unlocated: 1,
});
const licence = {
  ...{ licenceNumber: 'X1', licensee: 'Sample Energy', terminatingZone: 'DEMO FM' },
  ...{ drillingOperation: 'HORIZONTAL', substance: 'GAS', wellType: 'PRODUCTION' },
  listDate: '2027-01-02',
};
const rig = {
  ...{ licenceNumber: 'X1', licenseeName: 'Sample Energy', rigNumber: '900', targetZone: null },
  ...{ contractorName: 'Placeholder Drilling', activityType: 'Drill to LD' },
  listDate: '2027-01-02',
};
const licences = list('2027-01-03', licence, { ...licence, listDate: '2026-11-09' });
const unplaced = { ...rig, licenceNumber: 'X2' };
const rigs = {
  ...list('2027-01-02', rig),
  unlocated: [unplaced],
  listDates: ['2027-01-02', '2026-12-30'],
};

it('keeps each list’s own days and what a licensed well is for', () => {
  expect(parseLists(licences, rigs)).toMatchObject({
    licences: [{ licenceNumber: 'X1', type: 'PRODUCTION' }, { day: '2026-11-09' }],
    rigs: [
      { licenceNumber: 'X1', rigNumber: '900', zone: '', at: [-118, 54] },
      { licenceNumber: 'X2', at: null },
    ],
    licencesFrom: '2026-11-09',
    licencesTo: '2027-01-03',
    rigsTo: '2027-01-02',
    rigDays: ['2026-12-30', '2027-01-02'],
    unplaced: 2,
  });
});

it('refuses them whole when one is out of shape', () => {
  expect(parseLists(null, rigs)).toBeNull();
  expect(parseLists(list('2027-01-03', { ...licence, wellType: null }), rigs)).toBeNull();
  expect(parseLists(licences, { ...rigs, listDates: undefined })).toBeNull();
  expect(parseLists(licences, { ...rigs, unlocated: [{ licenceNumber: 'X2' }] })).toBeNull();
  expect(parseLists(licences, { ...rigs, listDates: ['Jan 2'] })).toBeNull();
  expect(
    parseLists(licences, { ...list('2027-01-02', { ...rig, targetZone: 1 }), listDates: [] }),
  ).toBeNull();
});

it('asks for the last 90 days of both, with the person’s token; one refused is null', async () => {
  const fetcher = vi.fn<typeof fetch>((url) =>
    Promise.resolve(Response.json((url as string).includes('rigs') ? rigs : licences)),
  );
  const ask = aroundFromWorker(() => Promise.resolve('t'), fetcher);
  const { signal } = new AbortController();
  expect((await ask.lists(signal))?.licences).toHaveLength(2);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/petroleum/aer/licences?days=90',
    '/api/v1/petroleum/aer/rigs?days=90',
  ]);
  fetcher.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect(await ask.lists(signal)).toBeNull();
});
