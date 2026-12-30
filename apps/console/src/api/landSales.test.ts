import { describe, expect, it, vi } from 'vitest';

import { madeUpLandSales, madeUpPast } from '../test/landSales';
import { landSalesFromWorker, parseLandSales } from './landSales';

const { loadedAt, lastSale, parcels } = madeUpLandSales();
const body = (extra: Record<string, unknown> = {}) => ({
  source: { name: 'Made up', loadedAt, lastSale, firstSale: null, area: null },
  truncated: false,
  documents: {
    '2027-01-13': { notice: 'https://content2.energy.alberta.ca/made-up.pdf', results: null },
    '2026-12-30': { notice: null, results: 'https://content2.energy.alberta.ca/results.pdf' },
    '2027-01-27': {
      notice: 'https://elsewhere.example/notice.pdf',
      results: 'https://elsewhere.example/r.pdf',
    },
  },
  parcels,
  ...extra,
});
const reply = (status: number, content: unknown) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify(content), { status })));
const signal = new AbortController().signal;
const token = () => Promise.resolve('token-a');

describe('the land sales answer', () => {
  it('is read whole, linking only the department’s own notices and results', () => {
    const answer = parseLandSales(body());
    expect(answer?.parcels).toEqual(parcels);
    expect([...(answer?.notices.keys() ?? [])]).toEqual(['2027-01-13']);
    expect([...(answer?.results.keys() ?? [])]).toEqual(['2026-12-30']);
  });

  it('is refused whole when one parcel is not in the contract’s shape', () => {
    for (const wrong of [
      { hectares: 256 },
      { hectares: '-1' },
      { dollarsPerHectare: '1e3' },
      { centre: [1] },
      { saleDate: 'soon' },
      { land: null },
      { inexact: 'no' },
      { shape: [[[['x', 1]]]] },
      { tractRights: [1] },
    ])
      expect(
        parseLandSales(body({ parcels: [parcels[0], { ...parcels[1], ...wrong }] })),
        JSON.stringify(wrong),
      ).toBeNull();
    expect(parseLandSales(body({ source: { loadedAt: 'x', lastSale: null } }))).toBeNull();
    expect(parseLandSales(null)).toBeNull();
  });

  it('is empty, not refused, when nothing is loaded', () => {
    expect(
      parseLandSales(body({ source: { loadedAt: null, lastSale: null }, parcels: [] })),
    ).toMatchObject({ loadedAt: null, parcels: [] });
  });
});

describe('asking the Worker', () => {
  it('asks for all of Alberta from a day on, with the token, uncached', async () => {
    const fetcher = reply(200, body());
    const result = await landSalesFromWorker(token, fetcher)('2027-01-04', signal);
    expect(result.kind).toBe('ok');
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      '/api/v1/petroleum/land-sales?west=-121&south=48&east=-109&north=61&since=2027-01-04',
    );
    expect(init).toMatchObject({ cache: 'no-store', headers: { Authorization: 'Bearer token-a' } });
  });

  it('asks for the past sales as dots, between two days', async () => {
    const fetcher = reply(200, body({ parcels: madeUpPast() }));
    const result = await landSalesFromWorker(token, fetcher)('2022-01-04', signal, '2027-01-04');
    expect(result.kind === 'ok' && result.answer.parcels).toEqual(madeUpPast());
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe(
      '/api/v1/petroleum/land-sales/dots?since=2022-01-04&until=2027-01-04',
    );
  });

  it('asks nothing without a token', async () => {
    const fetcher = reply(200, body());
    const ask = landSalesFromWorker(() => Promise.resolve(null), fetcher);
    expect(await ask('2027-01-04', signal)).toEqual({ kind: 'failed' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('tells a refusal from a failure', async () => {
    const at = (fetcher: typeof fetch) => landSalesFromWorker(token, fetcher)('2027-01-04', signal);
    expect(await at(reply(403, {}))).toEqual({ kind: 'no-access' });
    expect(await at(reply(403, { error: { code: 'MFA_REQUIRED' } }))).toEqual({
      kind: 'second-factor',
    });
    expect(await at(reply(503, {}))).toEqual({ kind: 'failed' });
    expect(await at(reply(200, { parcels: 'none' }))).toEqual({ kind: 'failed' });
    expect(await at(vi.fn(() => Promise.reject(new TypeError('offline'))))).toEqual({
      kind: 'failed',
    });
  });
});
