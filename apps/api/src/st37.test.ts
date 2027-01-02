import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from './db';
import { createApp } from './index';
import type { PetroleumFactory } from './petroleum-db';
import {
  clearSt37Zones,
  parseSt37Box,
  ST37_3D_MAX_NEARBY,
  ST37_3D_NEARBY_KM,
  ST37_3D_SCHEMA_VERSION,
  ST37_MAX_LEGS,
  ST37_MAX_WELLS,
  ST37_SCHEMA_VERSION,
  st37Answer,
  st37LicenceAnswer,
  st37LoadZones,
  st37Well3dAnswer,
} from './st37';
import {
  ST37_SNAPSHOT,
  st37Queries,
  type St37DeepLeg,
  type St37Load,
  type St37WellRow,
} from './st37-db';
import { ENV, fakeDatabase, mockAuthServer, USER_ID, VALID_TOKEN } from './testing/helpers';
import { fakePetroleum } from './testing/petroleum';

// The AER's ST37 wells on the oil and gas map (F-243 part 4). Made-up wells only.

const env = {
  ...ENV,
  DATABASE_URL: 'postgresql://app_api:x@db.example.test/postgres',
  PETROLEUM_DATABASE_URL: 'postgresql://petro_api:x@db.example.test/postgres',
};
const AUTH = { Authorization: `Bearer ${VALID_TOKEN}` };
const BOX = 'west=-114&south=53&east=-113&north=54';

const well = (uwi: string): St37WellRow => ({
  uwi,
  licenceNumber: '0509395',
  wellName: 'EXAMPLE HZ',
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  statusFluid: 'Crude oil',
  statusType: null,
  spudDate: '2023-09-03',
  totalDepthM: 5846,
  trueVerticalDepthM: 2233,
  surface: [-113.6, 53.3],
  bottom: [-113.62, 53.3],
  path: [
    [-113.6, 53.3],
    [-113.62, 53.3],
  ],
  licenceDate: null,
  plannedOperation: null,
  plannedFormation: null,
  plannedDepthM: null,
  plannedBottom: null,
  formation: 'duvernay',
  fieldCode: 990002,
  fieldName: 'EXAMPLE SOUTH',
  poolCode: 728001,
  poolName: 'EXAMPLE A',
});

let grain = fakeDatabase();
let petroleum = fakePetroleum();
const openDatabase = vi.fn<(url: string) => Database>(() => grain);
const openPetroleum = vi.fn<PetroleumFactory>(() => petroleum);

beforeEach(() => {
  grain = fakeDatabase();
  petroleum = fakePetroleum();
  petroleum.schemaVersion.mockResolvedValue(ST37_SCHEMA_VERSION);
  clearSt37Zones();
  openPetroleum.mockClear();
  mockAuthServer(Response.json({ id: USER_ID, email: 'adam@example.test' }));
});

describe('parseSt37Box', () => {
  it('reads a box in degrees', () => {
    expect(parseSt37Box({ west: '-114', south: '53', east: '-113', north: '54' })).toEqual({
      west: -114,
      south: 53,
      east: -113,
      north: 54,
    });
  });

  it('refuses a missing, inverted or impossible box', () => {
    for (const query of [
      { west: '-114', south: '53', east: '-113' },
      { west: '-113', south: '53', east: '-114', north: '54' },
      { west: '-200', south: '53', east: '-113', north: '54' },
      { west: 'x', south: '53', east: '-113', north: '54' },
    ]) {
      expect(typeof parseSt37Box(query)).toBe('string');
    }
  });
});

const DUVERNAY: St37Load = {
  id: '7',
  loadedAt: '2026-11-20T06:00:00.000Z',
  sourceDate: '2026-11-01',
  area: { west: -118.75, south: 51.57, east: -112.9, north: 55.28 },
  formation: 'duvernay',
  totals: { producing: 3, licensed: 2 },
};
/** Sixty made-up wells about 1 km apart: one zone. */
const DRILLED = Array.from({ length: 60 }, (_, i) => ({
  surface: [-116 + i * 0.015, 54] as const,
  bottom: [-116 + i * 0.015, 54.02] as const,
}));

describe('st37Answer', () => {
  it('names the source and cuts a full view', () => {
    const rows = Array.from({ length: ST37_MAX_WELLS + 1 }, (_, i) => well(`u${String(i)}`));
    const answer = st37Answer([], new Map(), rows);
    expect(answer.truncated).toBe(true);
    expect(answer.wells).toHaveLength(ST37_MAX_WELLS);
    expect(answer.source.name).toMatch(/Alberta Energy Regulator/);
    expect(answer.formations).toEqual([]);
    expect(answer.source.licenceSource).toBeNull();
    expect(answer.loads).toEqual([]);
  });

  it("dates each load it sends, newest first, the rectangle's with no formation (F-507-1)", () => {
    const older: St37Load = {
      ...DUVERNAY,
      id: '2',
      formation: null,
      loadedAt: '2026-10-02T08:00:00.000Z',
      sourceDate: null,
    };
    const answer = st37Answer([DUVERNAY, older], new Map(), [well('00/09-07-030-26W4/0')]);
    expect(answer.loads).toEqual([
      { formation: 'duvernay', loadedAt: DUVERNAY.loadedAt, sourceDate: DUVERNAY.sourceDate },
      // An undated file stays undated; never the newest load's date.
      { formation: null, loadedAt: '2026-10-02T08:00:00.000Z', sourceDate: null },
    ]);
    // The newest load still describes the copy, for the old map.
    expect(answer.source).toMatchObject({ loadedAt: DUVERNAY.loadedAt });
  });

  it('names each play loaded whole, with its area, its wells by status and its zones', () => {
    const other: St37Load = { ...DUVERNAY, id: '9', formation: 'example_play', totals: {} };
    const rectangle: St37Load = {
      ...DUVERNAY,
      id: '3',
      formation: null,
      area: { west: -114, south: 53, east: -113, north: 54 },
    };
    const zone = { wells: 50, ring: [] };
    const answer = st37Answer([other, DUVERNAY, rectangle], new Map([['duvernay', [zone]]]), []);
    expect(answer.formations).toEqual([
      // A play the code has no name for is shown by its key.
      expect.objectContaining({ key: 'example_play', name: 'example_play', zones: [] }),
      {
        key: 'duvernay',
        name: 'Duvernay',
        area: DUVERNAY.area,
        loadedAt: DUVERNAY.loadedAt,
        totals: { producing: 3, licensed: 2 },
        zones: [zone],
      },
    ]);
    // The rectangle beside the plays keeps its own area.
    expect(answer.source.area).toEqual(rectangle.area);
    expect(answer.source.licenceSource).toMatch(/Petrinex.*Government of Alberta/);
  });
});

describe('the wells read', () => {
  it('is one read-only snapshot, so no load can land between its statements (F-507-1)', async () => {
    expect(ST37_SNAPSHOT).toBe('isolation level repeatable read read only');
    const modes: unknown[] = [];
    const statements: string[] = [];
    const tx = (strings: TemplateStringsArray) => {
      statements.push(strings.join('?'));
      return Promise.resolve([]);
    };
    const sql = {
      begin: (mode: unknown, fn: (t: typeof tx) => unknown) => {
        modes.push(mode);
        return fn(tx);
      },
    };
    const db = st37Queries(sql as unknown as Parameters<typeof st37Queries>[0]);
    const ctx = { userId: 'u', organizationId: 'o', role: 'viewer', requestId: 'r' };
    expect(await db.st37Wells(ctx, { west: -1, south: -1, east: 1, north: 1 }, 10)).toEqual({
      loads: [],
      wells: [],
    });
    // Every statement of the answer, the member's settings first, inside that one transaction.
    expect(modes).toEqual([ST37_SNAPSHOT]);
    // The condition on the wells is a piece of three of them, not a statement (F-569-4).
    const piece = '(w.formation is not null or not w.near_parcel)';
    expect(statements.filter((s) => s === piece)).toHaveLength(3);
    // Nor are the wells' columns, and where they are read from, which the near answer shares (F-569-5).
    const whole = statements.filter((s) => /^\s*(select|with)\b/.test(s));
    expect(whole).toHaveLength(4);
    expect(statements).toHaveLength(4 + 3 + 2);

    statements.length = 0;
    modes.length = 0;
    expect(await db.st37NearWells(ctx, { west: -1, south: -1, east: 1, north: 1 }, 10)).toEqual({
      ...{ loads: [], wells: [], near: null, productionFrom: null },
    });
    expect(modes).toEqual([ST37_SNAPSHOT]);
    // The loads and their totals speak of the wells held alone; the wells are every one in the box.
    expect(statements.filter((s) => s === piece)).toHaveLength(2);
  });
});

describe('st37LoadZones', () => {
  beforeEach(() => {
    clearSt37Zones();
  });

  it("works a play's zones out once for a load, and again for its next load", async () => {
    const drilled = vi.fn(() => Promise.resolve(DRILLED));
    const first = await st37LoadZones(DUVERNAY, drilled);
    // The smallest area holding about four in five of the cluster's wells.
    expect(first).toHaveLength(1);
    expect(first[0]?.wells).toBeGreaterThan(40);
    expect(await st37LoadZones(DUVERNAY, drilled)).toBe(first);
    expect(drilled).toHaveBeenCalledTimes(1);
    expect(drilled).toHaveBeenCalledWith('duvernay');
    await st37LoadZones({ ...DUVERNAY, id: '8' }, drilled);
    expect(drilled).toHaveBeenCalledTimes(2);
  });

  it('gives a rectangle no zones and reads nothing for it', async () => {
    const drilled = vi.fn(() => Promise.resolve(DRILLED));
    expect(await st37LoadZones({ ...DUVERNAY, formation: null }, drilled)).toEqual([]);
    expect(drilled).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/petroleum/st37/wells', () => {
  const app = createApp(openDatabase, { petroleum: openPetroleum, petroleumReadyCacheMs: 0 });
  const viewer = () => {
    grain.memberships.mockResolvedValue([
      { organizationId: 'org-a', organizationName: 'Synthetic Org A', role: 'viewer' },
    ]);
  };

  it('refuses a non-member without opening the oil and gas database', async () => {
    grain.memberships.mockResolvedValueOnce([]);
    const res = await app.request(`/api/v1/petroleum/st37/wells?${BOX}`, { headers: AUTH }, env);
    expect(res.status).toBe(403);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('refuses a bad box before any database', async () => {
    const res = await app.request(
      '/api/v1/petroleum/st37/wells?west=1&south=2',
      { headers: AUTH },
      env,
    );
    expect(res.status).toBe(400);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('waits for its migration', async () => {
    viewer();
    petroleum.schemaVersion.mockResolvedValue(ST37_SCHEMA_VERSION - 1);
    const res = await app.request(`/api/v1/petroleum/st37/wells?${BOX}`, { headers: AUTH }, env);
    expect(res.status).toBe(503);
    expect(petroleum.st37Wells).not.toHaveBeenCalled();
  });

  it('gives the wells near a parcel only when asked for them, in so many words (F-569-5)', async () => {
    viewer();
    const near = {
      loadedAt: '2026-12-04T06:00:00.000Z',
      sourceDate: '2026-12-03',
      circles: [{ at: [-113.5, 53.5] as [number, number], km: 10.05 }],
    };
    const row = { ...well('00/09-07-030-26W4/2'), formation: null, nearParcel: true, pools: null };
    petroleum.st37NearWells.mockResolvedValue({
      ...{ loads: [DUVERNAY], wells: [row], near, productionFrom: '2022-01' },
    });
    petroleum.st37Wells.mockResolvedValue({ loads: [DUVERNAY], wells: [] });
    const ask = (query: string) =>
      app.request(`/api/v1/petroleum/st37/wells?${BOX}${query}`, { headers: AUTH }, env);

    const found = await ask('&near=1');
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({
      near,
      productionFrom: '2022-01',
      truncated: false,
      loads: [{ formation: 'duvernay' }],
      wells: [{ uwi: row.uwi, formation: null, nearParcel: true, pools: null }],
    });
    expect(petroleum.st37NearWells).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER_ID, organizationId: 'org-a', role: 'viewer' }),
      { west: -114, south: 53, east: -113, north: 54 },
      ST37_MAX_WELLS,
    );
    expect(petroleum.st37Wells).not.toHaveBeenCalled();

    petroleum.st37NearWells.mockClear();
    const plain = await ask('');
    expect(await plain.json()).not.toHaveProperty('near');
    expect(petroleum.st37NearWells).not.toHaveBeenCalled();
    for (const wrong of ['&near=', '&near=0', '&near=true'])
      expect((await ask(wrong)).status).toBe(400);
  });

  it('refuses the wells near a parcel as it refuses the others (F-569-5)', async () => {
    const ask = (headers: Record<string, string>) =>
      app.request(`/api/v1/petroleum/st37/wells?${BOX}&near=1`, { headers }, env);
    expect((await ask({})).status).toBe(401);
    grain.memberships.mockResolvedValueOnce([]);
    expect((await ask(AUTH)).status).toBe(403);
    viewer();
    petroleum.schemaVersion.mockResolvedValue(38);
    expect((await ask(AUTH)).status).toBe(503);
    expect(petroleum.st37NearWells).not.toHaveBeenCalled();
  });

  it('gives a viewer the wells in the box, asked as that member', async () => {
    viewer();
    petroleum.st37Wells.mockResolvedValue({
      loads: [DUVERNAY],
      wells: [well('00/09-07-030-26W4/0')],
    });
    petroleum.st37Drilled.mockResolvedValue(DRILLED);
    const res = await app.request(`/api/v1/petroleum/st37/wells?${BOX}`, { headers: AUTH }, env);
    expect(res.status).toBe(200);
    // The member's own browser may keep it, and asks before each use (F-263).
    expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
    const tag = res.headers.get('ETag') ?? '';
    expect(tag).toMatch(/^"[0-9a-f]{32}"$/);
    const body = await res.json<ReturnType<typeof st37Answer>>();
    // A browser holding these bytes is told so, also when the tag came back weak; the sign-in
    // and the membership were checked again first.
    for (const held of [tag, `W/${tag}`, `"other", W/${tag}`]) {
      const again = await app.request(
        `/api/v1/petroleum/st37/wells?${BOX}`,
        { headers: { ...AUTH, 'If-None-Match': held } },
        env,
      );
      expect(again.status).toBe(304);
      expect(await again.text()).toBe('');
    }
    const other = await app.request(
      `/api/v1/petroleum/st37/wells?${BOX}`,
      { headers: { ...AUTH, 'If-None-Match': '"something-else"' } },
      env,
    );
    expect(other.status).toBe(200);
    expect(body.truncated).toBe(false);
    expect(body.wells).toEqual([well('00/09-07-030-26W4/0')]);
    expect(body.source).toMatchObject({ sourceDate: '2026-11-01' });
    expect(body.loads).toEqual([
      { formation: 'duvernay', loadedAt: DUVERNAY.loadedAt, sourceDate: '2026-11-01' },
    ]);
    // The play's zones, worked out from its drilled wells, read as the same member.
    expect(body.formations.map((f) => [f.key, f.zones.length])).toEqual([['duvernay', 1]]);
    expect(petroleum.st37Drilled).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', role: 'viewer' }),
      'duvernay',
    );
    expect(petroleum.st37Wells).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', role: 'viewer' }),
      { west: -114, south: 53, east: -113, north: 54 },
      ST37_MAX_WELLS,
    );
  });
});

// Every leg of one licence, for the well's panel (F-452). Made-up wells only.
describe('st37LicenceAnswer', () => {
  it('gives every leg, and says when a licence holds more than it gives', () => {
    const legs = [well('00/01-01-001-01W4/0'), well('02/01-01-001-01W4/0')];
    expect(st37LicenceAnswer('0509395', legs)).toEqual({
      licence: '0509395',
      truncated: false,
      legs,
    });
    const many = Array.from({ length: ST37_MAX_LEGS + 1 }, (_, i) =>
      well(`00/01-01-001-01W4/${String(i)}`),
    );
    const cut = st37LicenceAnswer('0509395', many);
    expect(cut.truncated).toBe(true);
    expect(cut.legs).toHaveLength(ST37_MAX_LEGS);
  });
});

describe('GET /api/v1/petroleum/st37/licence', () => {
  const app = createApp(openDatabase, { petroleum: openPetroleum, petroleumReadyCacheMs: 0 });
  const path = '/api/v1/petroleum/st37/licence?licence=0509395';
  const viewer = () => {
    grain.memberships.mockResolvedValue([
      { organizationId: 'org-a', organizationName: 'Synthetic Org A', role: 'viewer' },
    ]);
  };

  it('refuses the signed-out without any database', async () => {
    const res = await app.request(path, {}, env);
    expect(res.status).toBe(401);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('refuses a non-member without opening the oil and gas database', async () => {
    grain.memberships.mockResolvedValueOnce([]);
    const res = await app.request(path, { headers: AUTH }, env);
    expect(res.status).toBe(403);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('refuses what is not a licence before any database', async () => {
    for (const bad of ['', 'abc', '0509395;drop', '1234567890'])
      expect(
        (
          await app.request(
            `/api/v1/petroleum/st37/licence?licence=${encodeURIComponent(bad)}`,
            { headers: AUTH },
            env,
          )
        ).status,
      ).toBe(400);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('waits for its migration', async () => {
    viewer();
    petroleum.schemaVersion.mockResolvedValue(ST37_SCHEMA_VERSION - 1);
    const res = await app.request(path, { headers: AUTH }, env);
    expect(res.status).toBe(503);
    expect(petroleum.st37Licence).not.toHaveBeenCalled();
  });

  it('gives a viewer every leg of the licence, asked as that member', async () => {
    viewer();
    const legs = [well('00/09-07-030-26W4/0'), well('02/09-07-030-26W4/0')];
    petroleum.st37Licence.mockResolvedValue(legs);
    const res = await app.request(path, { headers: AUTH }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ licence: '0509395', truncated: false, legs });
    expect(petroleum.st37Licence).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', role: 'viewer' }),
      '0509395',
      ST37_MAX_LEGS,
    );
  });
});

// A well under the ground, in 3D (F-261). Made-up wells only.
const MAIN = '00/09-07-030-26W4/0';
const deepLeg = (uwi: string, extra: Partial<St37DeepLeg> = {}): St37DeepLeg => ({
  uwi,
  licenceNumber: '0509395',
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  surveyed: true,
  own: true,
  surface: [-113.6, 53.3],
  kbElevationM: 904.1,
  groundElevationM: 898.5,
  points: [
    [-113.6, 53.3, 904.1],
    [-113.6, 53.3, -1300],
    [-113.62, 53.3, -1355.8],
  ],
  ...extra,
});

describe('st37Well3dAnswer', () => {
  it('gives the well, its legs and the wells nearby, without the legs that have no depths', () => {
    const answer = st37Well3dAnswer(MAIN, '2026-11-22T06:00:00.000Z', [
      deepLeg(MAIN, { kbElevationM: null }),
      deepLeg('02/09-07-030-26W4/0', { points: null, kbElevationM: 905 }),
      deepLeg('00/01-08-030-26W4/0', { own: false, licenceNumber: '0509400' }),
    ]);
    expect(answer?.well).toEqual({
      uwi: MAIN,
      licenceNumber: '0509395',
      surface: [-113.6, 53.3],
      // The leg asked for has none: another leg of the well gives it.
      kbElevationM: 905,
      groundElevationM: 898.5,
    });
    expect(answer?.legs.map((leg) => [leg.uwi, leg.own])).toEqual([
      [MAIN, true],
      ['00/01-08-030-26W4/0', false],
    ]);
    expect(answer?.nearbyKm).toBe(ST37_3D_NEARBY_KM);
    expect(answer?.truncated).toBe(false);
    expect(answer?.source.name).toContain('Alberta Energy Regulator');
  });

  it('says when more wells lie nearby than it holds, and nothing for a well not loaded', () => {
    const many = Array.from({ length: ST37_3D_MAX_NEARBY + 1 }, (_, i) =>
      deepLeg(`n${String(i)}`, { own: false, licenceNumber: `9${String(i)}` }),
    );
    const answer = st37Well3dAnswer(MAIN, null, [deepLeg(MAIN), ...many]);
    expect(answer?.truncated).toBe(true);
    expect(answer?.legs).toHaveLength(1 + ST37_3D_MAX_NEARBY);
    expect(st37Well3dAnswer(MAIN, null, [])).toBeNull();
    expect(st37Well3dAnswer(MAIN, null, many)).toBeNull();
  });
});

describe('GET /api/v1/petroleum/st37/well-3d', () => {
  const app = createApp(openDatabase, { petroleum: openPetroleum, petroleumReadyCacheMs: 0 });
  const path = `/api/v1/petroleum/st37/well-3d?uwi=${encodeURIComponent(MAIN)}`;
  const viewer = () => {
    grain.memberships.mockResolvedValue([
      { organizationId: 'org-a', organizationName: 'Synthetic Org A', role: 'viewer' },
    ]);
    petroleum.schemaVersion.mockResolvedValue(ST37_3D_SCHEMA_VERSION);
  };

  it('refuses a non-member without opening the oil and gas database', async () => {
    grain.memberships.mockResolvedValueOnce([]);
    const res = await app.request(path, { headers: AUTH }, env);
    expect(res.status).toBe(403);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('refuses what is not a well identifier before any database', async () => {
    const res = await app.request(
      '/api/v1/petroleum/st37/well-3d?uwi=x%27%3B--',
      { headers: AUTH },
      env,
    );
    expect(res.status).toBe(400);
    expect(openPetroleum).not.toHaveBeenCalled();
  });

  it('waits for its migration', async () => {
    viewer();
    petroleum.schemaVersion.mockResolvedValue(ST37_3D_SCHEMA_VERSION - 1);
    const res = await app.request(path, { headers: AUTH }, env);
    expect(res.status).toBe(503);
    expect(petroleum.st37Well3d).not.toHaveBeenCalled();
  });

  it('says so when the well is not loaded', async () => {
    viewer();
    const res = await app.request(path, { headers: AUTH }, env);
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('gives a viewer the well with its depths, asked as that member', async () => {
    viewer();
    petroleum.st37Well3d.mockResolvedValue({
      loadedAt: '2026-11-22T06:00:00.000Z',
      legs: [deepLeg(MAIN), deepLeg('00/01-08-030-26W4/0', { own: false })],
    });
    const res = await app.request(path, { headers: AUTH }, env);
    expect(res.status).toBe(200);
    // Kept by the member's own browser, asked about before each use (F-263).
    expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
    const body = await res.json<NonNullable<ReturnType<typeof st37Well3dAnswer>>>();
    expect(body.legs).toHaveLength(2);
    expect(body.legs[0]?.points[2]).toEqual([-113.62, 53.3, -1355.8]);
    expect(petroleum.st37Well3d).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', role: 'viewer' }),
      MAIN,
      ST37_3D_NEARBY_KM,
      ST37_3D_MAX_NEARBY,
    );
  });
});
