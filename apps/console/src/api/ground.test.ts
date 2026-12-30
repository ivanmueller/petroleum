import { describe, expect, it, vi } from 'vitest';

import { aroundFromWorker } from './around';
import { parseHeld, parseLayers, parseSamples } from './ground';

// Made-up answers, in the shape of the Worker's routes.
const layers = {
  source: { name: 'x', rocks: 'x', model: 'x', loadedAt: null, sourceDate: '2026-11-02' },
  grid: { lonStep: 0.016, latStep: 0.009, x0: -7000, y0: 6000, columns: 2, rows: 1 },
  cells: 1,
  zones: [{ zone: 68, tops: [-2000, null], bases: [-2040.5, null] }],
};
const agreement = {
  id: 'M1',
  rights: 'png',
  agreementNumber: 'M0000001',
  status: 'ACTIVE',
  holder: 'SAMPLE ENERGY LTD.',
  zone: 'MADE-UP RIGHTS',
  expiryText: '2029/05/01',
  shape: [
    [
      [
        [-115, 53],
        [-114, 53],
        [-114, 54],
        [-115, 53],
      ],
    ],
  ],
};
const land = (items: unknown[], extra = {}) => ({
  source: {
    name: 'x',
    loads: [
      {
        layer: 'png_agreements',
        loadedAt: '2026-11-25T10:00:00.000Z',
        area: { west: -120, south: 49, east: -110, north: 60 },
        shapes: 1,
      },
    ],
  },
  agreements: { truncated: false, items },
  ...extra,
});
const sample = {
  sampleId: 1,
  run: 1,
  uwi: null,
  longitude: -115,
  latitude: 53,
  tocPct: '2.40',
  ro: 1.1,
  window: 'oil',
};
const samples = (list: unknown[]) => ({
  source: { name: 'x', loadedAt: null, sourceDate: '2024-11-30' },
  play: { key: 'duvernay', name: 'Duvernay' },
  samples: list,
});

describe('what Rights and geology reads', () => {
  it('reads the ground’s layers, and refuses a grid that does not fit its cells', () => {
    expect(parseLayers(layers)).toMatchObject({ date: '2026-11-02', cells: 1, columns: 2 });
    for (const wrong of [
      { grid: { ...layers.grid, columns: 3 } },
      { grid: { ...layers.grid, lonStep: 0 } },
      { cells: '1' },
      { zones: [{ zone: 68, tops: ['1', null], bases: [1, null] }] },
    ])
      expect(parseLayers({ ...layers, ...wrong })).toBeNull();
  });

  it('keeps only petroleum and natural gas agreements in force, and only a date that is one', () => {
    const items = [
      agreement,
      { ...agreement, id: 'M2', expiryText: 'INDEFINITE' },
      { ...agreement, id: 'M3', status: 'POSTED' },
      { ...agreement, id: 'M4', rights: 'oil_sands' },
    ];
    const held = parseHeld(land(items));
    expect(held?.agreements.map((a) => [a.id, a.ends])).toEqual([
      ['M1', '2029-05-01'],
      ['M2', 'INDEFINITE'],
    ]);
    expect(held?.area).toEqual({ west: -120, south: 49, east: -110, north: 60 });
    // Nothing loaded: no area, so nothing is known of who holds what.
    expect(parseHeld(land([], { source: { name: 'x', loads: [] } }))).toMatchObject({
      area: null,
      loadedAt: null,
    });
    expect(parseHeld(land([{ ...agreement, holder: 1 }]))).toBeNull();
    expect(parseHeld(land([{ ...agreement, shape: [[[['a', 1]]]] }]))).toBeNull();
    expect(parseHeld(land([], { agreements: null }))).toBeNull();
  });

  it('a sample run twice counts once, and a reading that is not reliable is not used', () => {
    const list = [
      sample,
      { ...sample, run: 2, tocPct: '9' },
      { ...sample, sampleId: 2, tocPct: null, window: null },
    ];
    expect(parseSamples(samples(list))?.samples).toEqual([
      { id: 1, from: 'outcrop 1', at: [-115, 53], carbon: 2.4, maturity: 1.1 },
      { id: 2, from: 'outcrop 2', at: [-115, 53], carbon: null, maturity: null },
    ]);
    expect(parseSamples(samples([{ ...sample, tocPct: 'x' }]))).toBeNull();
    expect(parseSamples(samples([{ ...sample, latitude: 153 }]))).toBeNull();
  });

  it('asks the three routes', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(layers)));
    const ask = aroundFromWorker(() => Promise.resolve('made-up-token'), fetcher);
    const { signal } = new AbortController();
    const box = { west: -115, south: 53, east: -114, north: 54 };
    const query = 'west=-115.00000&south=53.00000&east=-114.00000&north=54.00000';
    expect(await ask.layers(box, signal)).not.toBeNull();
    expect(await ask.held(box, signal)).toBeNull();
    expect(await ask.samples('duvernay', signal)).toBeNull();
    expect(fetcher.mock.calls.map(([to]) => to)).toEqual([
      `/api/v1/petroleum/formation-layers?${query}`,
      `/api/v1/petroleum/land?${query}&layers=agreements`,
      '/api/v1/petroleum/geology/samples?play=duvernay',
    ]);
  });
});
