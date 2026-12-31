import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from './db';
import { createApp } from './index';
import {
  GROUND_ROADS_MAX,
  GROUND_SCHEMA_VERSION,
  groundAnswer,
  parseGroundBox,
  reservesReach,
  squareSpan,
} from './petro-ground';
import type { GroundRows } from './petro-ground-db';
import type { PetroleumFactory } from './petroleum-db';
import { ENV, fakeDatabase, mockAuthServer, USER_ID, VALID_TOKEN } from './testing/helpers';
import { fakePetroleum } from './testing/petroleum';

// The ground routes (F-557-5): roads, cleared sites and reserves around a parcel, and the satellite
// picture; membership first. Made-up places only.

let db = fakeDatabase();
let petroleum = fakePetroleum();
const openDatabase = vi.fn<(url: string) => Database>(() => db);
const openPetroleum = vi.fn<PetroleumFactory>(() => petroleum);
const app = createApp(openDatabase, { petroleum: openPetroleum, petroleumReadyCacheMs: 0 });
const WITH_PETROLEUM = {
  ...ENV,
  PETROLEUM_DATABASE_URL: 'postgresql://petro_api.ref:secret@db.example.test:5432/postgres',
};
const AUTH = { Authorization: `Bearer ${VALID_TOKEN}` };
const BOX = '-117.500000,54.300000,-117.300000,54.400000';
const PATHS = ['/api/v1/petroleum/ground', '/api/v1/petroleum/ground/pictures'];
const ROWS: GroundRows = {
  load: { loadedAt: '2026-12-31T00:00:00.000Z', parcels: 3, wellsDate: '2026-12-30' },
  squares: [{ x: 1422, y: 2613, seen: '2026-08-16', read_share: 0.97 }],
  roads: [
    {
      ...{ source: 'picture', kind: null, seen: '2026-08-16', breaks: [] },
      path: [-11740000, 5435000, -11739000, 5436000],
    },
  ],
  sites: [{ seen: '2026-08-16', lon: -117.4, lat: 54.35, hectares: 1.4, wells: 0 }],
  reserves: [
    {
      ...{ code: '00001', name: 'Example Reserve', nation: 'Example Nation', rings: [] },
      path: [-11740000, 5435000, -11739000, 5435000, -11739000, 5436000],
    },
  ],
};
const get = (path: string, headers: Record<string, string> = AUTH) =>
  app.request(path, { headers }, WITH_PETROLEUM);

beforeEach(() => {
  mockAuthServer(Response.json({ id: USER_ID, email: 'adam@example.test' }));
  petroleum.schemaVersion.mockResolvedValue(GROUND_SCHEMA_VERSION);
});
afterEach(() => {
  vi.unstubAllGlobals();
  db = fakeDatabase();
  petroleum = fakePetroleum();
  openPetroleum.mockClear();
});

describe('what is asked for', () => {
  it('takes a small box in Alberta and nothing else', () => {
    expect(parseGroundBox(BOX)).toEqual({ west: -117.5, south: 54.3, east: -117.3, north: 54.4 });
    expect(parseGroundBox(undefined)).toMatch(/^bbox must be west/);
    expect(parseGroundBox('-117,54,-116,54.1')).toMatch(/at most/);
    expect(parseGroundBox('-105.2,54,-105,54.1')).toMatch(/Alberta/);
  });
  it('names the squares a box touches, and reaches 50 km past it for reserves', () => {
    const box = { west: -117.5, south: 54.3, east: -117.3, north: 54.4 };
    expect(squareSpan(box)).toEqual({ west: 1422, east: 1426, north: 2614, south: 2618 });
    const reach = reservesReach(box);
    expect((reach.north - 54.4) * 111.2).toBeCloseTo(50, 5);
    expect((box.west - reach.west) * 111.2 * Math.cos((54.4 * Math.PI) / 180)).toBeCloseTo(50, 5);
  });
});

describe('groundAnswer', () => {
  it('gives places and shapes, and says when roads were left out', () => {
    const answer = groundAnswer(ROWS);
    expect(answer.squares).toEqual([{ x: 1422, y: 2613, seen: '2026-08-16', read: 0.97 }]);
    expect(answer.sites[0]).toEqual({
      ...{ seen: '2026-08-16', at: [-117.4, 54.35], hectares: 1.4, wells: 0 },
    });
    expect(answer.reserves[0]?.shape[0]?.[0]).toHaveLength(4);
    expect(answer.truncated).toBe(false);
    const [road] = ROWS.roads;
    expect(groundAnswer({ ...ROWS, roads: road ? [road, road] : [] }, 1)).toMatchObject({
      truncated: true,
      roads: [road],
    });
  });
  it('is refused whole when a reserve does not unpack', () => {
    const [reserve] = ROWS.reserves;
    if (!reserve) throw new Error('no reserve');
    expect(() => groundAnswer({ ...ROWS, reserves: [{ ...reserve, rings: [1, 9] }] })).toThrow();
  });
});

describe('GET /api/v1/petroleum/ground and /ground/pictures', () => {
  it('sends a member the ground around a box, kept until it changes', async () => {
    petroleum.ground.mockResolvedValueOnce(ROWS);
    const res = await get(`${PATHS[0] ?? ''}?bbox=${BOX}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
    expect(await res.json()).toEqual(JSON.parse(JSON.stringify(groundAnswer(ROWS))));
    const [ctx, , span, , limit] = petroleum.ground.mock.calls[0] ?? [];
    expect(ctx).toMatchObject({ userId: USER_ID, organizationId: 'org-a' });
    expect(span).toEqual({ west: 1422, east: 1426, north: 2614, south: 2618 });
    expect(limit).toBe(GROUND_ROADS_MAX + 1);
  });
  it('sends a member the pictures', async () => {
    const squares = [{ x: 1422, y: 2613, seen: '2026-08-16', jpeg: '/9j/' }];
    petroleum.groundPictures.mockResolvedValueOnce(squares);
    const res = await get(`${PATHS[1] ?? ''}?bbox=${BOX}`);
    expect(await res.json()).toEqual({ squares });
  });
  it.each(PATHS)('%s refuses a bad box, a stranger and an old database', async (path) => {
    expect((await get(`${path}?bbox=1,2,3`)).status).toBe(400);
    expect((await get(`${path}?bbox=${BOX}`, {})).status).toBe(401);
    db.memberships.mockResolvedValueOnce([]);
    expect((await get(`${path}?bbox=${BOX}`)).status).toBe(403);
    expect(openPetroleum).not.toHaveBeenCalled();
    petroleum.schemaVersion.mockResolvedValue(GROUND_SCHEMA_VERSION - 1);
    const res = await get(`${path}?bbox=${BOX}`);
    expect(res.status).toBe(503);
    expect(petroleum.ground).not.toHaveBeenCalled();
    expect(petroleum.groundPictures).not.toHaveBeenCalled();
  });
});
