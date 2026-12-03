import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from './db';
import { createApp } from './index';
import { layerRoutes, type LayerBackend } from './map-layers';
import type { MapLayerSource } from './map-layers-db';
import { type PetroleumFactory } from './petroleum-db';
import { ENV, fakeDatabase, USER_ID, VALID_TOKEN } from './testing/helpers';
import { fakePetroleum } from './testing/petroleum';

// F-433: the oil and gas map's layers from other services stay off until their section is
// reviewed (`AGENTS.md`, rule 10). The app as deployed, with no test option, never reaches a
// map service, even for an organization's admin. Every service, address and value is synthetic.

let db = fakeDatabase();
let petroleum = fakePetroleum();
const openDatabase = vi.fn<(url: string) => Database>(() => db);
const openPetroleum = vi.fn<PetroleumFactory>(() => petroleum);
/** As the Worker is deployed: no option switches remote layers on. */
const app = createApp(openDatabase, { petroleum: openPetroleum, petroleumLayersDeadlineMs: 40 });

const PETRO_URL = 'postgresql://petro_api.ref:secret@db.example.test:5432/postgres';
const WITH_PETROLEUM = { ...ENV, PETROLEUM_DATABASE_URL: PETRO_URL };
const AUTH = { Authorization: `Bearer ${VALID_TOKEN}`, 'Content-Type': 'application/json' };
const LAYER = '00000000-0000-4000-8000-0000000a1a01';
const VERSION = '2026-11-19 01:02:03.000004+00';
const SERVICE = 'https://services.example.com/rest/services/Land/MapServer/8';

const source: MapLayerSource = {
  id: LAYER,
  organizationId: 'org-a',
  kind: 'arcgis_features',
  url: SERVICE,
  wmsLayers: null,
  idField: 'OBJECTID',
  colourField: null,
  alsoFields: [],
  onlyField: null,
  onlyValues: [],
  definitionExpression: null,
  tileLevels: null,
};

const details = {
  name: 'Agreements',
  sourceName: 'Synthetic publisher',
  termsUrl: 'https://example.com/terms',
  termsNote: 'Open licence.',
  colour: '#2f6baa',
  colourField: null,
  colours: [],
};

/** Every fetch but the sign-in check: none may happen. */
let serviceCalls: string[] = [];

beforeEach(() => {
  serviceCalls = [];
  db.memberships.mockResolvedValue([
    { organizationId: 'org-a', organizationName: 'Synthetic Org A', role: 'org_admin' },
  ]);
  petroleum.layerSource.mockResolvedValue(source);
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      if (input.includes('/auth/v1/user')) {
        return Promise.resolve(Response.json({ id: USER_ID, email: 'adam@example.test' }));
      }
      serviceCalls.push(input);
      return Promise.resolve(Response.json({ name: 'Synthetic', fields: [] }));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  db = fakeDatabase();
  petroleum = fakePetroleum();
  openDatabase.mockClear();
  openPetroleum.mockClear();
});

function send(path: string, method = 'GET', body?: unknown) {
  return app.request(
    `/api/v1/petroleum/layers${path}`,
    { method, headers: AUTH, ...(body !== undefined && { body: JSON.stringify(body) }) },
    WITH_PETROLEUM,
  );
}

describe('remote layers are off in the Worker as deployed (F-433)', () => {
  it.each([
    [
      'POST',
      '/inspect',
      { url: SERVICE, field: null, alsoFields: [], onlyField: null, onlyValues: [] },
    ],
    ['POST', '/arcgis-item', { url: 'https://www.arcgis.com/home/item.html?id=abc' }],
    ['GET', `/${LAYER}/features/5/5/10`, undefined],
    ['GET', `/${LAYER}/details/7`, undefined],
    ['GET', `/${LAYER}/count`, undefined],
    ['GET', `/${LAYER}/pages/0`, undefined],
    ['GET', `/${LAYER}/legend`, undefined],
    ['GET', `/${LAYER}/tiles/5/5/10`, undefined],
  ] as const)('%s %s is not offered, and no service is asked', async (method, path, body) => {
    const res = await send(path, method, body);
    // Checking an address says why it cannot be added; a kept layer's reads are not offered.
    expect(res.status).toBe(method === 'POST' ? 422 : 404);
    if (method === 'POST') {
      const answer = await res.json<{ error: { message: string } }>();
      expect(answer.error.message).toMatch(/switched off/);
    }
    expect(serviceCalls).toEqual([]);
    expect(petroleum.layerSource).not.toHaveBeenCalled();
  });

  it('refuses adding a live layer before the database or a service is reached', async () => {
    const res = await send('', 'POST', {
      ...details,
      source: 'web',
      url: SERVICE,
      wmsLayers: null,
    });
    expect(res.status).toBe(422);
    expect(openPetroleum).not.toHaveBeenCalled();
    expect(serviceCalls).toEqual([]);
    expect(petroleum.createLayer).not.toHaveBeenCalled();
  });

  it('refuses a change that would read the service, and saves one that would not', async () => {
    const body = { ...details, version: VERSION, wmsLayers: null, mapVisible: true };
    const coloured = await send(`/${LAYER}`, 'PATCH', {
      ...body,
      colourField: 'STATUS',
      colours: [['Active', '#e6194b']],
    });
    expect(coloured.status).toBe(422);
    expect(petroleum.updateLayer).not.toHaveBeenCalled();

    const renamed = await send(`/${LAYER}`, 'PATCH', { ...body, name: 'Agreements, renamed' });
    expect(renamed.status).toBe(200);
    expect(petroleum.updateLayer).toHaveBeenCalled();
    expect(serviceCalls).toEqual([]);
  });

  it('still lists and removes a layer already kept', async () => {
    expect((await send('')).status).toBe(200);
    const removed = await send(`/${LAYER}/remove`, 'POST', { version: VERSION });
    expect(removed.status).toBe(200);
    expect(petroleum.removeLayer).toHaveBeenCalled();
    expect(serviceCalls).toEqual([]);
  });
});

describe('the switch itself (F-433)', () => {
  const backend = (features: Partial<LayerBackend['features']>): LayerBackend => ({
    features: {
      files: false,
      wms: false,
      arcgisMaps: false,
      overviews: false,
      defaultChangeable: true,
      remote: false,
      ...features,
    },
    run: () => Promise.reject(new Error('never reached')),
  });

  it('refuses WMS layers while remote layers are off', () => {
    expect(() => layerRoutes(backend({ wms: true }))).toThrow();
    expect(() => layerRoutes(backend({ wms: true, remote: true }))).not.toThrow();
  });

  it('keeps the map import and overview reads off while remote layers are off, whatever their own flags', async () => {
    const routes = layerRoutes(backend({ arcgisMaps: true, overviews: true }));
    for (const [method, path] of [
      ['POST', '/arcgis-item'],
      ['GET', `/${LAYER}/count`],
      ['GET', `/${LAYER}/pages/0`],
    ] as const) {
      const res = await routes.request(
        path,
        method === 'POST' ? { method, body: '{}' } : { method },
      );
      expect(res.status).toBe(method === 'POST' ? 422 : 404);
    }
    expect(serviceCalls).toEqual([]);
  });
});
