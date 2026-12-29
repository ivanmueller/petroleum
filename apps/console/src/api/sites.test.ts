import { describe, expect, it, vi } from 'vitest';

import { madeUpSites } from '../test/landSales';
import { parseSites, sitesFromWorker } from './sites';

const body = (extra: Record<string, unknown> = {}) => {
  const { loadedAt, fileDate, area, oil, bitumen, gas } = madeUpSites();
  return { load: { loadedAt, fileDate, area }, oil, bitumen, gas, ...extra };
};
const signal = new AbortController().signal;

describe('the active oil and gas sites (F-542)', () => {
  it('reads the answer, and says when no list is loaded', () => {
    expect(parseSites(body())).toEqual(madeUpSites());
    expect(parseSites({ load: null, oil: [], bitumen: [], gas: [] })).toBe('none');
  });

  it('refuses an answer out of shape whole', () => {
    const { load } = body();
    for (const bad of [
      null,
      body({ oil: [[1]] }),
      body({ gas: undefined }),
      body({ bitumen: [['-118', '54']] }),
      body({ load: { ...load, loadedAt: 'soon' } }),
      body({ load: { ...load, fileDate: '2 Dec' } }),
      body({ load: { ...load, area: { west: 1 } } }),
    ])
      expect(parseSites(bad)).toBeNull();
  });

  it('asks with the token of the moment and keeps nothing; a refusal or no session is null', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body())));
    expect(await sitesFromWorker(() => Promise.resolve('t'), fetcher)(signal)).toEqual(
      madeUpSites(),
    );
    expect(fetcher).toHaveBeenCalledWith('/api/v1/petroleum/facilities/producing', {
      headers: { Authorization: 'Bearer t' },
      cache: 'no-store',
      signal,
    });
    expect(await sitesFromWorker(() => Promise.resolve(null), fetcher)(signal)).toBeNull();
    fetcher.mockResolvedValueOnce(Response.json({}, { status: 403 }));
    expect(await sitesFromWorker(() => Promise.resolve('t'), fetcher)(signal)).toBeNull();
    fetcher.mockRejectedValueOnce(new Error('offline'));
    expect(await sitesFromWorker(() => Promise.resolve('t'), fetcher)(signal)).toBeNull();
  });
});
