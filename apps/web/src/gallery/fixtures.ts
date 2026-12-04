import {
  ST37_STATUS_CLASSES,
  type Bbox,
  type MapLayerList,
  type St37StatusClass,
} from '@grain/domain';

import type { St37MapWell } from '../lib/st37Map';

/**
 * Made-up answers for the fixture view (F-451). Every record here is invented: no real well,
 * licence, company, parcel or person. Identifiers are shaped like the real ones and cannot be
 * one (section 00, meridian W0; licence numbers begin with X).
 */

const ORG = '00000000-0000-4000-8000-000000000001';

export const FIXTURE_ACCOUNT = {
  email: 'person@example.com',
  accessToken: 'fixture',
  signOut: () => undefined,
};

/** A fixed sequence, so every run draws the same records (mulberry32). */
function sequence(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OPERATORS = [
  'Example Resources Ltd.',
  'Sample Energy Corp.',
  'Placeholder Petroleum Inc.',
  'Fixture Oil & Gas Ltd.',
  'Made-Up Exploration Ltd.',
  'Specimen Energy Partners',
  'Demo Hydrocarbons Corp.',
  'Invented Operating Ltd.',
];
/** How often each status turns up among 100 wells, in the order of ST37_STATUS_CLASSES. */
const STATUS_SHARE = [46, 6, 3, 9, 12, 16, 8];
const AREA: Bbox = { west: -117.4, south: 54.2, east: -115.6, north: 55.1 };
const two = (n: number) => String(n).padStart(2, '0');
const round = (n: number) => Math.round(n * 1e5) / 1e5;

function madeUpWells(count: number): St37MapWell[] {
  const next = sequence(451);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const wells: St37MapWell[] = [];
  for (let i = 0; i < count; i += 1) {
    let roll = next() * 100;
    let statusClass: St37StatusClass = 'producing';
    for (const [at, share] of STATUS_SHARE.entries()) {
      roll -= share;
      if (roll < 0) {
        statusClass = ST37_STATUS_CLASSES[at] ?? 'producing';
        break;
      }
    }
    // The earlier names are picked more often, so the legend's counts differ.
    const licensee = OPERATORS[Math.floor(next() ** 2 * OPERATORS.length)] ?? null;
    const surface: [number, number] = [
      round(AREA.west + next() * (AREA.east - AREA.west)),
      round(AREA.south + next() * (AREA.north - AREA.south)),
    ];
    const drilled = statusClass !== 'licensed';
    const turn = next() * Math.PI * 2;
    const reach = 0.012 + next() * 0.02;
    const bottom: [number, number] = [
      round(surface[0] + Math.cos(turn) * reach * 1.7),
      round(surface[1] + Math.sin(turn) * reach),
    ];
    const heel: [number, number] = [
      round(surface[0] + Math.cos(turn) * reach * 0.25),
      round(surface[1] + Math.sin(turn) * reach * 0.25),
    ];
    const lsd = two(1 + (i % 16));
    const township = String(1 + Math.floor(i / 16)).padStart(3, '0');
    const year = 2008 + Math.floor(next() * 18);
    const date = `${String(year)}-${two(1 + Math.floor(next() * 12))}-${two(1 + Math.floor(next() * 28))}`;
    const depth = Math.round(2400 + next() * 1900);
    wells.push({
      uwi: `100/${lsd}-00-${township}-${two(1 + (i % 26))}W0/00`,
      licenceNumber: `X${String(100000 + i)}`,
      wellName: `${(licensee ?? 'Example').split(' ')[0]?.toUpperCase() ?? 'EXAMPLE'} HZ FIXTURE ${lsd}-00-${township}`,
      licensee,
      statusClass,
      statusFluid: drilled ? pick(['Crude oil', 'Gas', 'Water']) : null,
      statusType: drilled ? pick(['Flowing', 'Pumping', 'Gas lift']) : null,
      spudDate: drilled ? date : null,
      totalDepthM: drilled ? depth + 2100 : null,
      trueVerticalDepthM: drilled ? depth : null,
      surface,
      bottom: drilled ? bottom : surface,
      path: drilled ? [surface, heel, bottom] : null,
      licenceDate: date,
      plannedOperation: drilled ? null : 'Horizontal',
      plannedFormation: drilled ? null : 'Montney',
      plannedDepthM: drilled ? null : depth,
      plannedBottom: drilled ? null : bottom,
      formation: 'montney',
      fieldName: 'FIXTURE FIELD',
      poolCode: null,
      poolName: null,
    });
  }
  return wells;
}

const WELLS = madeUpWells(320);

function wellsAnswer(box: Bbox | null) {
  const totals: Partial<Record<St37StatusClass, number>> = {};
  for (const well of WELLS) totals[well.statusClass] = (totals[well.statusClass] ?? 0) + 1;
  const inBox = (well: St37MapWell) =>
    box === null ||
    (well.surface[0] >= box.west &&
      well.surface[0] <= box.east &&
      well.surface[1] >= box.south &&
      well.surface[1] <= box.north);
  return {
    source: {
      name: 'Made-up records (fixture)',
      loadedAt: '2026-12-01T12:00:00Z',
      sourceDate: '2026-11-30',
      area: AREA,
      licenceSource: null,
    },
    formations: [{ key: 'montney', name: 'Montney', area: AREA, totals, zones: [] }],
    truncated: false,
    wells: WELLS.filter(inBox),
  };
}

const LAYERS: MapLayerList = { layers: [] };

const SALES_SUMMARY = {
  offered: 0,
  sold: 0,
  bonus: '0.00',
  hectaresSold: '0.0000',
  averagePerHectare: null,
  highPerHectare: null,
  nextSale: null,
  sales: [],
  quarters: [],
};

const ME = {
  id: '00000000-0000-4000-8000-0000000000aa',
  firstName: 'Alex',
  lastName: 'Person',
  mustChangePassword: false,
  organizations: [{ id: ORG, name: 'Example Co.', role: 'admin' }],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** The made-up answer to one request of the app's own origin; a 404 for what has no fixture. */
export function fixtureAnswer(method: string, url: URL): Response {
  const path = url.pathname.replace(/^\/api\/v1/, '');
  if (method === 'GET' && url.pathname.startsWith('/api/v1/')) {
    if (path === '/health') return json({ status: 'ok' });
    if (path === '/me') return json(ME);
    if (path === '/petroleum/layers') return json(LAYERS);
    if (path === '/petroleum/land-sales/summary') return json(SALES_SUMMARY);
    if (path === '/petroleum/st37/wells') {
      const side = (name: string) => Number(url.searchParams.get(name) ?? Number.NaN);
      const box = {
        west: side('west'),
        south: side('south'),
        east: side('east'),
        north: side('north'),
      };
      return json(wellsAnswer(Object.values(box).every(Number.isFinite) ? box : null));
    }
  }
  console.info(`No fixture: ${method} ${url.pathname}`);
  return json({ error: 'No fixture for this request' }, 404);
}

/**
 * Which requests the fixture view answers itself: everything the app asks its own origin's API,
 * and the geology files, whose values are a publisher's and must not appear among made-up
 * records. These never reach the network, whatever the method or address.
 */
export function answeredHere(url: URL, origin: string): boolean {
  return (
    url.origin === origin &&
    (url.pathname === '/api' ||
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/geology/'))
  );
}

/** Puts the made-up answers in place of the network for the requests of answeredHere. */
export function installFixtures(target: typeof globalThis = globalThis): void {
  const real = target.fetch.bind(target);
  target.fetch = (input, init) => {
    const request = input instanceof Request ? input : null;
    const address =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(address, target.location.href);
    if (!answeredHere(url, target.location.origin)) return real(input, init);
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
    return Promise.resolve(fixtureAnswer(method, url));
  };
}
