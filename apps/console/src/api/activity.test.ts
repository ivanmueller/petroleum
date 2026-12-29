import { describe, expect, it, vi } from 'vitest';

import { activityFromWorker, parseActivity } from './activity';

const list = (properties: Record<string, unknown>, latestListDate: string | null) => ({
  source: { name: 'Made up', latestListDate },
  located: {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [-118, 54] }, properties },
    ],
  },
  truncated: false,
});
const licences = (extra: Record<string, unknown> = {}) => ({
  ...list(
    {
      licenceNumber: 'X1',
      licensee: 'Sample Energy',
      terminatingZone: 'DEMO FM',
      drillingOperation: 'HORIZONTAL',
      substance: 'GAS',
      listDate: '2027-01-02',
      ...extra,
    },
    '2027-01-03',
  ),
  unlocated: 2,
});
const rigs = (extra: Record<string, unknown> = {}) => ({
  ...list(
    {
      licenceNumber: 'X1',
      licenseeName: 'Sample Energy',
      rigNumber: '900',
      contractorName: 'Placeholder Drilling',
      activityType: 'Drill to LD',
      targetZone: null,
      listDate: '2027-01-02',
      ...extra,
    },
    '2027-01-02',
  ),
  unlocated: [{ licenceNumber: 'X9' }],
});

describe('the regulator’s daily lists', () => {
  it('are read together, dated by the older of the two', () => {
    expect(parseActivity(licences(), rigs())).toEqual({
      licences: [
        {
          licenceNumber: 'X1',
          company: 'Sample Energy',
          zone: 'DEMO FM',
          drilling: 'HORIZONTAL',
          substance: 'GAS',
          day: '2027-01-02',
          at: [-118, 54],
        },
      ],
      rigs: [
        {
          licenceNumber: 'X1',
          company: 'Sample Energy',
          rigNumber: '900',
          contractor: 'Placeholder Drilling',
          activity: 'Drill to LD',
          zone: '',
          day: '2027-01-02',
          at: [-118, 54],
        },
      ],
      latest: '2027-01-02',
      unplaced: 3,
      truncated: false,
    });
  });

  it('are refused whole when a row is out of shape', () => {
    expect(parseActivity(licences({ licensee: null }), rigs())).toBeNull();
    expect(parseActivity(licences({ listDate: 'today' }), rigs())).toBeNull();
    expect(parseActivity(licences(), rigs({ targetZone: 7 }))).toBeNull();
    expect(parseActivity(licences(), rigs({ activityType: undefined }))).toBeNull();
    expect(parseActivity(licences(), null)).toBeNull();
  });

  it('keep the zone a rig’s well is licensed to, when it is known', () => {
    expect(parseActivity(licences(), rigs({ targetZone: 'DEMO FM' }))?.rigs[0]?.zone).toBe(
      'DEMO FM',
    );
  });

  it('are asked for with the token; a failure of either is a failure', async () => {
    const fetcher = vi.fn((url: string) =>
      Promise.resolve(new Response(JSON.stringify(url.includes('rigs') ? rigs() : licences()))),
    );
    const signal = new AbortController().signal;
    const token = () => Promise.resolve('token-a');
    expect(
      (await activityFromWorker(token, fetcher as unknown as typeof fetch)(signal))?.rigs,
    ).toHaveLength(1);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/petroleum/aer/licences?days=30',
      '/api/v1/petroleum/aer/rigs?days=30',
    ]);
    fetcher.mockResolvedValueOnce(new Response('{}', { status: 503 }));
    expect(await activityFromWorker(token, fetcher as unknown as typeof fetch)(signal)).toBeNull();
    expect(
      await activityFromWorker(
        () => Promise.resolve(null),
        fetcher as unknown as typeof fetch,
      )(signal),
    ).toBeNull();
  });
});
