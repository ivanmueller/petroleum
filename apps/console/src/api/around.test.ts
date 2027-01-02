import { describe, expect, it, vi } from 'vitest';

import {
  aroundFromWorker,
  parseAroundWells,
  parseNearSites,
  parsePlayMonths,
  parseProduction,
  parseProductions,
} from './around';

const well = {
  uwi: '00/01-00-000-00W0/0',
  licenceNumber: 'M000001',
  licenceDate: '2023-12-01',
  plannedFormation: 'Demo Fm',
  licensee: 'Sample Energy',
  statusClass: 'producing',
  statusFluid: 'Crude oil',
  spudDate: '2024-01-15',
  surface: [-115, 53],
  path: [
    [-115, 53],
    [-115.1, 53.1],
  ],
  poolCode: 1,
  poolName: null,
  statusType: null,
  formation: 'demo',
  nearParcel: false,
  pools: null,
};
const BOX = { west: -116, south: 52, east: -114, north: 54 };
const wells = {
  formations: [{ key: 'demo', name: 'Demo', zones: [] }],
  loads: [{ formation: 'demo', loadedAt: '2026-12-01T00:00:00Z', sourceDate: '2026-11-04' }],
  truncated: false,
  wells: [well],
  near: null,
  productionFrom: null,
};
const production = {
  source: {
    name: 'Made-up',
    loadedAt: '2026-12-10T00:00:00Z',
    firstMonth: '2022-01',
    lastMonth: '2026-11',
    revision: '5',
  },
  units: { oil: 'm3', gas: 'e3m3', water: 'm3', condensate: 'm3' },
  months: [{ month: '2026-11', oil: 1, gas: null, water: 0, condensate: null, hours: 720 }],
  notRead: ['2026-10'],
};
const sites = {
  load: {
    loadedAt: '2026-12-01T00:00:00Z',
    fileDate: '2026-11-30',
    area: { west: -120, south: 49, east: -110, north: 60 },
  },
  sites: [{ id: 'X1', name: 'MOCK BATTERY 1', operator: null, gathers: 'oil', at: [-115, 53] }],
  plants: [{ id: 'X2', name: null, operator: 'MOCK LTD.', at: [-115, 53.1] }],
};
const signal = new AbortController().signal;

describe('the answers around a parcel (F-550)', () => {
  it('reads the wells with the plays loaded and each play’s own date', () => {
    const read = parseAroundWells(wells, BOX);
    expect(read?.wells[0]).toMatchObject({ fluid: 'Crude oil', surface: [-115, 53] });
    expect([...(read?.dates ?? [])]).toEqual([['demo', '2026-11-04']]);
    expect(read?.rectangle).toBe(false);
    expect(read?.area).toBeNull();
  });

  it('reads the circles loaded whole, and the date of the wells in them (F-569-5b)', () => {
    const circles = [{ at: [-115, 53], km: 10.05 }];
    const near = { loadedAt: '2026-12-04T00:00:00Z', sourceDate: '2026-12-03', circles };
    const mixed = { ...well, formation: null, nearParcel: true, pools: ['DEMO A', 'DEMO B'] };
    const read = parseAroundWells(
      { ...wells, near, productionFrom: '2022-01', wells: [well, mixed] },
      BOX,
    );
    expect(read).toMatchObject({ asked: BOX, near: circles, productionFrom: '2022-01' });
    expect(read?.wells[1]?.pools).toEqual(['DEMO A', 'DEMO B']);
    expect([...(read?.dates.values() ?? [])]).toEqual(['2026-11-04', '2026-12-03']);
    // Circles elsewhere alone: nothing here is of that list.
    const away = parseAroundWells({ ...wells, near: { ...near, circles: [] } }, BOX);
    expect(away?.near).toEqual([]);
    expect(away?.dates.size).toBe(1);
    for (const wrong of [
      { near: undefined },
      { near: { ...near, circles: [{ at: [-115, 53], km: 0 }] } },
      { near: { ...near, sourceDate: 'yesterday' } },
      { productionFrom: '2022' },
      { wells: [{ ...well, pools: 'DEMO A' }] },
      { wells: [{ ...well, nearParcel: null }] },
    ])
      expect(parseAroundWells({ ...wells, ...wrong }, BOX)).toBeNull();
  });

  it('says where the rectangle loaded lies, and nothing of one out of shape', () => {
    const area = { west: -120, south: 49, east: -110, north: 60 };
    const areaOf = (said: unknown) =>
      parseAroundWells({ ...wells, source: { area: said } }, BOX)?.area;
    expect(areaOf(area)).toEqual(area);
    expect(areaOf(null)).toBeNull();
    expect(areaOf({ ...area, west: '-120' })).toBeNull();
    expect(areaOf({ ...area, east: -121 })).toBeNull();
  });

  it('a line that cannot be drawn is none; the well stays', () => {
    const read = parseAroundWells({ ...wells, wells: [{ ...well, path: [[-115, 253]] }] }, BOX);
    expect(read?.wells[0]?.path).toBeNull();
  });

  it.each([
    ['a well with no place', { ...wells, wells: [{ ...well, surface: null }] }],
    ['a well with a date out of shape', { ...wells, wells: [{ ...well, spudDate: 'May 1' }] }],
    ['a pool code that is no whole number', { ...wells, wells: [{ ...well, poolCode: '1' }] }],
    ['no word of what it serves', { ...wells, wells: [{ ...well, statusType: undefined }] }],
    ['no word of a cut answer', { ...wells, truncated: undefined }],
    ['no loads', { ...wells, loads: undefined }],
  ])('refuses the wells whole: %s', (_, body) => {
    expect(parseAroundWells(body, BOX)).toBeNull();
  });

  it('reads a well’s months, and refuses other units or a volume that is no number', () => {
    expect(parseProduction(production)).toMatchObject({ notRead: ['2026-10'] });
    const units = { ...production.units, oil: 'bbl' };
    expect(parseProduction({ ...production, units })).toBeNull();
    const months = [{ ...production.months[0], oil: '1' }];
    expect(parseProduction({ ...production, months })).toBeNull();
  });

  // F-558-8: many wells in one answer, and a play by month on production.
  it('reads the wells asked for, each its own; one missing, out of order or of another load refuses all', () => {
    const [a, b] = ['00/01-00-000-00W0/0', '00/02-00-000-00W0/0'];
    const rows = [a, b].map((uwi) => ({ uwi, ...production }));
    const body = { revision: '5', wells: rows };
    const read = parseProductions(body, [a, b]);
    expect([...(read?.keys() ?? [])]).toEqual([a, b]);
    expect(read?.get(b)?.months).toHaveLength(1);
    expect(parseProductions(body, [b, a])).toBeNull();
    expect(parseProductions({ ...body, wells: rows.slice(1) }, [a, b])).toBeNull();
    expect(parseProductions({ ...body, revision: '6' }, [a, b])).toBeNull();
    expect(parseProductions({ ...body, wells: [rows[0], { uwi: b }] }, [a, b])).toBeNull();
  });

  it('reads a play by month on production, and refuses another play, unit or a middle of too few', () => {
    const line = { wells: 4, left: 2, months: [{ wells: 4, middle: 10.5 }] };
    const body = {
      source: { name: 'Made-up', loadedAt: null, revision: '5' },
      formation: 'demo',
      units: { oil: 'm3/d', gas: 'e3m3/d' },
      oil: line,
      gas: { wells: 0, left: 1, months: [] },
    };
    expect(parsePlayMonths(body, 'demo')).toMatchObject({ revision: '5', oil: line });
    expect(parsePlayMonths(body, 'other')).toBeNull();
    expect(parsePlayMonths({ ...body, units: { ...body.units, oil: 'bbl/d' } }, 'demo')).toBeNull();
    for (const months of [[{ wells: 2, middle: 1 }], [{ wells: 5, middle: 1 }], [{ wells: 4 }]])
      expect(parsePlayMonths({ ...body, oil: { ...line, months } }, 'demo')).toBeNull();
    expect(parsePlayMonths({ ...body, gas: { ...body.gas, left: -1 } }, 'demo')).toBeNull();
  });

  it('asks for many wells in one request', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({})));
    const ask = aroundFromWorker(() => Promise.resolve('made-up-token'), fetcher);
    await ask.productions(['A', 'B'], signal);
    await ask.playMonths('demo', signal);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/petroleum/production/wells?uwi=A&uwi=B',
      '/api/v1/petroleum/production/by-month?formation=demo',
    ]);
  });

  it('reads the producing sites, says when none is loaded, and refuses one out of shape', () => {
    expect(parseNearSites(sites)).toEqual({
      fileDate: '2026-11-30',
      area: sites.load.area,
      sites: sites.sites,
      plants: [{ ...sites.plants[0], gathers: 'plant' }],
    });
    expect(parseNearSites({ load: null, sites: [], plants: [] })).toBe('none');
    for (const wrong of [{ gathers: 'water' }, { at: [-115, 253] }, { name: 1 }])
      expect(parseNearSites({ ...sites, sites: [{ ...sites.sites[0], ...wrong }] })).toBeNull();
    expect(parseNearSites({ ...sites, plants: [{ id: 'X2' }] })).toBeNull();
    expect(parseNearSites({ ...sites, plants: undefined })).toBeNull();
    expect(parseNearSites({ ...sites, load: { loadedAt: 'x' } })).toBeNull();
  });

  it('asks the Worker with the person’s token, never cached; a refusal is null', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(production)));
    const ask = aroundFromWorker(() => Promise.resolve('made-up-token'), fetcher);
    expect(await ask.production('00/01-00-000-00W0/0', signal)).not.toBeNull();
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/petroleum/production/well?uwi=00%2F01-00-000-00W0%2F0',
      { headers: { Authorization: 'Bearer made-up-token' }, cache: 'no-store', signal },
    );
    fetcher.mockImplementation(() => Promise.resolve(new Response(null, { status: 503 })));
    expect(await ask.wells({ west: -115, south: 53, east: -114, north: 54 }, signal)).toBeNull();
    expect(fetcher.mock.lastCall?.[0]).toBe(
      '/api/v1/petroleum/st37/wells?west=-115.00000&south=53.00000&east=-114.00000&north=54.00000&near=1',
    );
    const box = { west: -115, south: 53, east: -114, north: 54 };
    expect(await ask.sites(box, signal)).toBeNull();
    expect(fetcher.mock.lastCall?.[0]).toBe(
      '/api/v1/petroleum/facilities/producing/near?west=-115.00000&south=53.00000&east=-114.00000&north=54.00000',
    );
    fetcher.mockClear();
    const signedOut = aroundFromWorker(() => Promise.resolve(null), fetcher);
    expect(await signedOut.sites(box, signal)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
