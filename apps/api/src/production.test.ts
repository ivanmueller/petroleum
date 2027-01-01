import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from './db';
import { createApp } from './index';
import type { PetroleumFactory } from './petroleum-db';
import {
  parseUwi,
  PRODUCTION_SCHEMA_VERSION,
  productionAnswer,
  productionNotReadAnswer,
} from './production';
import { heldMonths } from './production-db';
import { ENV, fakeDatabase, mockAuthServer, USER_ID, VALID_TOKEN } from './testing/helpers';
import { fakePetroleum } from './testing/petroleum';

// Monthly production by well (F-252 step 3). Made-up volumes only.

const env = {
  ...ENV,
  DATABASE_URL: 'postgresql://app_api:x@db.example.test/postgres',
  PETROLEUM_DATABASE_URL: 'postgresql://petro_api:x@db.example.test/postgres',
};
const AUTH = { Authorization: `Bearer ${VALID_TOKEN}` };
const UWI = '00/11-23-030-27W4/2';
const WELL = `/api/v1/petroleum/production/well?uwi=${encodeURIComponent(UWI)}`;
const FORMATION = '/api/v1/petroleum/production/formation?formation=duvernay';
const WELLS = `/api/v1/petroleum/production/wells?uwi=${encodeURIComponent(UWI)}`;
const BY_MONTH = '/api/v1/petroleum/production/by-month?formation=duvernay';
const NOT_READ = '/api/v1/petroleum/production/not-read';
const LOAD = {
  loadedAt: '2026-11-20T22:00:00.000Z',
  formation: 'duvernay',
  firstMonth: '2022-01',
  lastMonth: '2026-09',
  revision: '7',
};

let grain = fakeDatabase();
let petroleum = fakePetroleum();
const openDatabase = vi.fn<(url: string) => Database>(() => grain);
const openPetroleum = vi.fn<PetroleumFactory>(() => petroleum);

beforeEach(() => {
  grain = fakeDatabase();
  petroleum = fakePetroleum();
  petroleum.schemaVersion.mockResolvedValue(PRODUCTION_SCHEMA_VERSION);
  openPetroleum.mockClear();
  mockAuthServer(Response.json({ id: USER_ID, email: 'adam@example.test' }));
});

// F-331-D1-01: the months a chart and the royalty estimate count as held, once loads only add.
describe('heldMonths', () => {
  it('runs from the first loaded month the windows reach without a gap, to the latest', () => {
    expect(heldMonths([])).toBeNull();
    // The window moves on at the year's turn: 2022 stays held.
    expect(
      heldMonths([
        { first: '2022-01', last: '2026-10' },
        { first: '2023-01', last: '2027-01' },
      ]),
    ).toEqual({ first: '2022-01', last: '2027-01' });
    // Windows that only touch are one run; a month never loaded breaks it.
    expect(
      heldMonths([
        { first: '2015-01', last: '2019-12' },
        { first: '2021-01', last: '2025-06' },
        { first: '2025-07', last: '2025-12' },
      ]),
    ).toEqual({ first: '2021-01', last: '2025-12' });
    // A later load that stopped short (its last files not published yet) shortens nothing.
    expect(
      heldMonths([
        { first: '2022-01', last: '2026-10' },
        { first: '2022-01', last: '2026-08' },
      ]),
    ).toEqual({ first: '2022-01', last: '2026-10' });
  });
});

describe('parseUwi', () => {
  it('takes a well identifier and refuses anything else', () => {
    expect(parseUwi(` ${UWI} `)).toEqual({ uwi: UWI });
    for (const raw of [undefined, '', 'abc', "00/11-23-030-27W4/2'; --", '100112303027W402']) {
      expect(parseUwi(raw)).toMatch(/well identifier/);
    }
  });
});

describe('productionAnswer', () => {
  it('names the source, its units and the months the load covers', () => {
    const answer = productionAnswer(LOAD, []);
    expect(answer.source.name).toMatch(/Petrinex.*Government of Alberta/);
    expect(answer.source).toMatchObject({ firstMonth: '2022-01', lastMonth: '2026-09' });
    expect(answer.units).toEqual({ oil: 'm3', gas: 'e3m3', water: 'm3', condensate: 'm3' });
    expect(productionAnswer(null, []).source.loadedAt).toBeNull();
  });

  // F-338, F-338-D1-01: the months not read, and the newest load, in every answer.
  it('names the newest load and the months not read', () => {
    const answer = productionAnswer(LOAD, [], ['2026-03']);
    expect(answer.source.revision).toBe('7');
    expect(answer.notRead).toEqual(['2026-03']);
    expect(productionAnswer(null, []).source.revision).toBeNull();
    expect(productionAnswer(null, []).notRead).toEqual([]);
  });
});

describe('GET /api/v1/petroleum/production', () => {
  const app = createApp(openDatabase, { petroleum: openPetroleum, petroleumReadyCacheMs: 0 });
  const viewer = () => {
    grain.memberships.mockResolvedValue([
      { organizationId: 'org-a', organizationName: 'Synthetic Org A', role: 'viewer' },
    ]);
  };

  it('refuses a non-member without opening the oil and gas database', async () => {
    for (const path of [WELL, FORMATION, NOT_READ, WELLS, BY_MONTH]) {
      grain.memberships.mockResolvedValueOnce([]);
      const res = await app.request(path, { headers: AUTH }, env);
      expect(res.status).toBe(403);
    }
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('refuses a bad well identifier before any database', async () => {
    const res = await app.request(
      '/api/v1/petroleum/production/well?uwi=nope',
      { headers: AUTH },
      env,
    );
    expect(res.status).toBe(400);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('waits for its migration', async () => {
    viewer();
    petroleum.schemaVersion.mockResolvedValue(PRODUCTION_SCHEMA_VERSION - 1);
    const res = await app.request(WELL, { headers: AUTH }, env);
    expect(res.status).toBe(503);
    expect(petroleum.wellProduction).not.toHaveBeenCalled();
    const list = await app.request(NOT_READ, { headers: AUTH }, env);
    expect(list.status).toBe(503);
    expect(petroleum.productionNotRead).not.toHaveBeenCalled();
  });

  it('refuses the production routes without sign-in, before any database', async () => {
    for (const path of [WELL, FORMATION, NOT_READ, WELLS, BY_MONTH]) {
      const res = await app.request(path, {}, env);
      expect(res.status).toBe(401);
    }
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it("refuses another organization's production", async () => {
    viewer();
    for (const path of [WELL, FORMATION, NOT_READ, WELLS, BY_MONTH]) {
      const join = path.includes('?') ? '&' : '?';
      const res = await app.request(`${path}${join}organization_id=org-b`, { headers: AUTH }, env);
      expect(res.status).toBe(403);
    }
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  // F-558-8: many wells in one answer, and a play by month on production.
  it('gives each well asked for its own answer, in the order asked', async () => {
    viewer();
    const other = '00/12-23-030-27W4/0';
    const months = [
      { month: '2026-08', oil: 310.5, gas: null, water: null, condensate: null, hours: 744 },
    ];
    petroleum.wellsProduction.mockResolvedValue({
      revision: '7',
      wells: [
        { uwi: other, load: LOAD, months, notRead: ['2026-07'] },
        { uwi: UWI, load: null, months: [], notRead: [] },
      ],
    });
    const query = [other, UWI].map((u) => `uwi=${encodeURIComponent(u)}`).join('&');
    const res = await app.request(
      `/api/v1/petroleum/production/wells?${query}`,
      { headers: AUTH },
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
    const body = await res.json<{
      revision: string;
      wells: { uwi: string; months: unknown[] }[];
    }>();
    expect(body.revision).toBe('7');
    expect(body.wells.map((w) => [w.uwi, w.months.length])).toEqual([
      [other, 1],
      [UWI, 0],
    ]);
    expect(body.wells[0]).toMatchObject({
      uwi: other,
      ...productionAnswer(LOAD, months, ['2026-07']),
    });
    expect(petroleum.wellsProduction).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', role: 'viewer' }),
      [other, UWI],
    );
  });

  it('refuses no well, too many, one twice, one malformed and a hostile address, before any database', async () => {
    const well = (n: number) =>
      `uwi=${encodeURIComponent(`00/${String(n).padStart(2, '0')}-23-030-27W4/0`)}`;
    const many = (n: number) => Array.from({ length: n }, (_, i) => well(i)).join('&');
    for (const query of [
      '',
      many(51),
      `${well(1)}&${well(1)}`,
      `${well(1)}&uwi=nope`,
      `${well(1)}&x=${'a'.repeat(5000)}`,
    ]) {
      const res = await app.request(
        `/api/v1/petroleum/production/wells?${query}`,
        { headers: AUTH },
        env,
      );
      expect(res.status).toBe(400);
    }
    expect(openPetroleum).not.toHaveBeenCalled();
    viewer();
    const most = `/api/v1/petroleum/production/wells?${many(50)}&organization_id=org-a`;
    expect((await app.request(most, { headers: AUTH }, env)).status).toBe(200);
  });

  it('gives a play by month on production, naming no well, and refuses what is not a play', async () => {
    viewer();
    const line = { wells: 4, left: 7, months: [{ wells: 4, middle: 10 }] };
    petroleum.playMonths.mockResolvedValue({
      load: { loadedAt: LOAD.loadedAt, revision: '7' },
      oil: line,
      gas: { wells: 0, left: 0, months: [] },
    });
    const res = await app.request(BY_MONTH, { headers: AUTH }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      source: { revision: '7' },
      formation: 'duvernay',
      units: { oil: 'm3/d', gas: 'e3m3/d' },
      oil: line,
    });
    // More than the limit is an error, never a middle of part of them.
    petroleum.playMonths.mockResolvedValue('too-many');
    expect((await app.request(BY_MONTH, { headers: AUTH }, env)).status).toBe(503);
    for (const play of ['', 'montney', 'constructor', '__proto__']) {
      const no = await app.request(
        `/api/v1/petroleum/production/by-month?formation=${play}`,
        { headers: AUTH },
        env,
      );
      expect(no.status).toBe(400);
    }
  });

  // F-338: the map's list of the well-months not read.
  it('gives a member the well-months not read, asked as that member', async () => {
    viewer();
    petroleum.productionNotRead.mockResolvedValue({
      load: { loadedAt: LOAD.loadedAt, revision: '7', notRead: 2 },
      total: 3,
      items: [{ uwi: UWI, month: '2026-03' }],
    });
    const res = await app.request(NOT_READ, { headers: AUTH }, env);
    expect(res.status).toBe(200);
    // Never kept by the browser, not even to ask again with a tag (F-338-2-D1-05).
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('ETag')).toBeNull();
    const body = await res.json<ReturnType<typeof productionNotReadAnswer>>();
    expect(body).toMatchObject({
      source: { loadedAt: LOAD.loadedAt, revision: '7' },
      latestLoadNotRead: 2,
      total: 3,
      items: [{ uwi: UWI, month: '2026-03' }],
    });
    expect(body.source.name).toMatch(/Petrinex/);
    expect(petroleum.productionNotRead).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', role: 'viewer' }),
    );
  });

  it("gives a viewer a well's months, asked as that member", async () => {
    viewer();
    const months = [
      { month: '2026-08', oil: 310.5, gas: 120.25, water: null, condensate: null, hours: 744 },
    ];
    petroleum.wellProduction.mockResolvedValue({ load: LOAD, months, notRead: ['2026-07'] });
    const res = await app.request(WELL, { headers: AUTH }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
    const body = await res.json<ReturnType<typeof productionAnswer>>();
    expect(body.months).toEqual(months);
    expect(body.notRead).toEqual(['2026-07']);
    expect(body.source.revision).toBe('7');
    expect(body.source.lastMonth).toBe('2026-09');
    expect(petroleum.wellProduction).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', role: 'viewer' }),
      UWI,
    );
  });

  it("gives the formation's total by month", async () => {
    viewer();
    const months = [
      { month: '2026-08', oil: 1000, gas: 5000, water: 300, condensate: 50, wells: 12 },
    ];
    petroleum.formationProduction.mockResolvedValue({ load: LOAD, months, notRead: ['2026-07'] });
    const res = await app.request(FORMATION, { headers: AUTH }, env);
    expect(res.status).toBe(200);
    const body = await res.json<ReturnType<typeof productionAnswer>>();
    expect(body.months).toEqual(months);
    expect(body.notRead).toEqual(['2026-07']);
    expect(petroleum.formationProduction).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a' }),
      'duvernay',
    );
  });

  it('refuses a total without the key of a play', async () => {
    for (const query of ['', '?formation=Not%20A%20Key']) {
      const res = await app.request(
        `/api/v1/petroleum/production/formation${query}`,
        { headers: AUTH },
        env,
      );
      expect(res.status).toBe(400);
    }
    expect(openPetroleum).not.toHaveBeenCalled();
  });
});
