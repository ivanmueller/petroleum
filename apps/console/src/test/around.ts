import type { AroundWell, AroundWells, AskAround, NearSites } from '../api/around';
import { addMonths, type ProductionAnswer } from '../wells/production';
import type { GroundLayers, HeldLand, RockSamples } from '../api/ground';
import type { OnGround } from '../api/onGround';
import type { NearPipes } from '../api/pipelines';
import type { DailyLists } from '../api/lists';
import type { OilPrices } from '../api/prices';
import { JAN_13, madeUpParcel } from './landSales';

// Made-up wells beside X0005, in the shape of the Worker's answers: section 00 and meridian W0, so
// none can be a real well's.

const [X, Y] = madeUpParcel(5, JAN_13, null, null).shape[0]?.[0]?.[0] ?? [0, 0];

export const madeUpWell = (id: number, extra: Partial<AroundWell> = {}): AroundWell => {
  const surface: [number, number] = [X + 0.05 + id * 0.01, Y + 0.03];
  return {
    uwi: `00/${String(id).padStart(2, '0')}-00-000-00W0/0`,
    licenceNumber: `M${String(id).padStart(6, '0')}`,
    licenceDate: '2023-12-01',
    planned: null,
    licensee: 'SAMPLE ENERGY LTD.',
    statusClass: 'producing',
    fluid: 'Crude oil',
    spudDate: '2024-01-15',
    surface,
    path: [surface, [surface[0] + 0.02, surface[1] + 0.01]],
    poolCode: 1,
    poolName: 'DEMO A',
    statusType: null,
    formation: 'demo',
    nearParcel: false,
    pools: null,
    ...extra,
  };
};

/** Three oil wells that started in the months loaded, an older one, a gas well, and two not counted. */
export const madeUpWells = (extra: Partial<AroundWells> = {}): AroundWells => ({
  plays: new Map([['demo', 'Demo']]),
  rectangle: false,
  asked: { west: X - 1, south: Y - 1, east: X + 1, north: Y + 1 },
  near: null,
  productionFrom: '2022-01',
  area: null,
  dates: new Map([['demo', '2026-11-04']]),
  truncated: false,
  wells: [
    madeUpWell(4, { spudDate: '2015-06-01', licensee: 'NORTHFIELD DEMO INC.' }),
    madeUpWell(1),
    madeUpWell(2),
    madeUpWell(3),
    madeUpWell(5, { fluid: 'Shale gas only', poolName: null }),
    madeUpWell(6, { statusClass: 'abandoned' }),
    madeUpWell(50),
  ],
  ...extra,
});

/** Production from a first month on: 31 times the rates given in a 31-day month, in m3 or e3m3. */
export const madeUpMonths = (
  first: string,
  volumes: readonly (number | null)[],
  product: 'oil' | 'gas' = 'oil',
  extra: Partial<ProductionAnswer> = {},
): ProductionAnswer => ({
  source: {
    name: 'Made-up production',
    loadedAt: '2026-12-10T16:20:00.000Z',
    firstMonth: '2022-01',
    lastMonth: '2026-10',
    revision: '5',
  },
  units: { oil: 'm3', gas: 'e3m3', water: 'm3', condensate: 'm3' },
  months: volumes.map((volume, i) => ({
    month: addMonths(first, i),
    oil: product === 'oil' ? volume : null,
    gas: product === 'gas' ? volume : null,
    water: null,
    condensate: null,
    hours: null,
  })),
  notRead: [],
  ...extra,
});

const PRODUCTION: Record<string, ProductionAnswer> = {
  '00/01-00-000-00W0/0': madeUpMonths('2026-08', [310, 300, 620]),
  '00/02-00-000-00W0/0': madeUpMonths('2026-07', [620, 620, 600, 310]),
  '00/03-00-000-00W0/0': madeUpMonths('2026-08', [930, 900, 930]),
  '00/04-00-000-00W0/0': madeUpMonths('2022-01', [310, 280]),
  '00/05-00-000-00W0/0': madeUpMonths('2026-09', [1500, 3100], 'gas'),
};

/** An oil and a gas site and a gas plant beside X0005, and one too far away. */
export const madeUpNearSites = (extra: Partial<NearSites> = {}): NearSites => ({
  fileDate: '2026-12-20',
  area: { west: -120, south: 49, east: -110, north: 60 },
  plants: [
    { id: 'M4', name: 'MOCK GAS PLANT', operator: null, gathers: 'plant', at: [X + 0.06, Y] },
  ],
  sites: [
    { ...{ id: 'M2', name: 'MOCK BATTERY 2', gathers: 'gas' }, operator: null, at: [X + 0.07, Y] },
    {
      ...{ id: 'M1', name: 'MOCK BATTERY 1', gathers: 'oil' },
      operator: 'SAMPLE ENERGY LTD.',
      at: [X + 0.05, Y],
    },
    { ...{ id: 'M3', name: 'MOCK BATTERY 3', gathers: 'oil' }, operator: null, at: [X + 1, Y] },
  ],
  ...extra,
});

/** A made-up column at every point of a box around a place: the ground 800 m up, each zone level. */
export const madeUpLayers = (
  [x, y]: [number, number],
  extra: Partial<GroundLayers> = {},
): GroundLayers => {
  const [columns, rows] = [9, 9];
  const all = (n: number) => Array.from({ length: columns * rows }, () => n);
  const tops = new Map([
    [6, 800],
    [16, 300],
    [28, -600],
    [39, -900],
    [45, -1000],
    [53, -1250],
    [64, -1400],
    [68, -2200],
    [69, -2240],
    [90, -2900],
  ]);
  const edges = [...tops.values(), -4000];
  return {
    date: '2026-11-02',
    lonStep: 0.016,
    latStep: 0.009,
    x0: Math.floor(x / 0.016),
    y0: Math.floor(y / 0.009),
    columns,
    rows,
    cells: columns * rows,
    zones: [...tops].map(([zone, top], i) => ({
      zone,
      tops: all(top),
      bases: all(edges[i + 1] ?? -4000),
    })),
    ...extra,
  };
};

const PNG = 'PETROLEUM AND NATURAL GAS';
const square = (x: number, y: number, w: number, h: number): HeldLand['agreements'][0]['shape'] => [
  [
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ],
  ],
];
/** One agreement over the whole parcel above the Viking, one over half of it, and one only beside it. */
export const madeUpHeld = ([x, y]: [number, number], extra: Partial<HeldLand> = {}): HeldLand => ({
  loadedAt: '2026-12-10T16:20:00.000Z',
  area: { west: -121, south: 48, east: -109, north: 61 },
  truncated: false,
  agreements: [
    {
      id: 'M1',
      number: 'M0000001',
      holder: 'PLACEHOLDER PETROLEUM LTD.',
      zone: `${PNG} FROM SURFACE TO THE BASE OF THE CARDIUM FM(D3)`,
      ends: '2029-05-01',
      shape: square(x - 0.01, y - 0.01, 0.12, 0.08),
    },
    {
      id: 'M2',
      number: 'M0000002',
      holder: 'NORTHFIELD DEMO INC.',
      zone: `${PNG} IN THE LEDUC FM(D9)`,
      ends: 'INDEFINITE',
      shape: square(x - 0.01, y - 0.01, 0.06, 0.08),
    },
    {
      id: 'M3',
      number: 'M0000003',
      holder: 'MOCK RIVER RESOURCES LTD.',
      zone: `${PNG} FROM SURFACE TO BASEMENT`,
      ends: '2028-01-01',
      shape: square(x + 0.1, y, 0.1, 0.06),
    },
  ],
  ...extra,
});

/** Eight samples beside a place and as many far away; one nearby without a reliable maturity. */
export const madeUpSamples = ([x, y]: [number, number]): RockSamples => ({
  date: '2024-11-30',
  play: 'Duvernay',
  samples: Array.from({ length: 16 }, (_, i) => ({
    id: i + 1,
    from: `00/${String(i % 4).padStart(2, '0')}-00-000-00W0/0`,
    at: [x + (i < 8 ? 0.05 : 5), y + 0.01 * i] as [number, number],
    carbon: 1 + (i % 8) * 0.5,
    maturity: i === 0 ? null : 0.8 + i * 0.05,
  })),
});

/** Beside X0005: a rig on one licence, one only licensed, one for water, and one too far away. */
export const madeUpLists = (extra: Partial<DailyLists> = {}): DailyLists => {
  const licence = (id: string, day: string, at: [number, number], type = 'PRODUCTION') => ({
    ...{ licenceNumber: id, company: 'PLACEHOLDER PETROLEUM LTD.', zone: 'DEMO FM', day, at, type },
    ...{ drilling: 'HORIZONTAL', substance: 'CRUDE OIL' },
  });
  return {
    licences: [
      licence('N000001', '2026-12-20', [X + 0.03, Y]),
      licence('N000002', '2027-01-03', [X + 0.04, Y]),
      licence('N000003', '2027-01-02', [X + 0.04, Y], 'DISPOSAL'),
      licence('N000004', '2027-01-02', [X + 2, Y]),
    ],
    rigs: [
      {
        ...{ licenceNumber: 'N000001', company: 'PLACEHOLDER PETROLEUM LTD.', zone: 'DEMO FM' },
        ...{ rigNumber: '900', contractor: 'Placeholder Drilling', activity: 'Drill to LD' },
        ...{ day: '2027-01-02', at: [X + 0.031, Y] },
      },
    ],
    licencesFrom: '2026-11-09',
    licencesTo: '2027-01-03',
    rigsTo: '2027-01-02',
    rigDays: ['2026-10-31', '2026-11-01', '2026-11-16', '2026-11-20', '2027-01-02'],
    unplaced: 0,
    truncated: false,
    ...extra,
  };
};

/** Beside X0005: a gas line and a water line. */
export const madeUpPipes = (): NearPipes => ({
  fileDate: '2026-12-18',
  truncated: false,
  area: { west: -120, south: 49, east: -110, north: 60 },
  lines: (['gas', 'water'] as const).map((carries, i) => ({
    id: i + 1,
    carries,
    kind: carries,
    status: 'Operating',
    substance: carries === 'gas' ? 'Sour Natural Gas' : 'Salt Water',
    mm: carries === 'gas' ? 219.1 : null,
    licensee: carries === 'gas' ? 'NORTHFIELD DEMO LTD.' : null,
    line: `X000${String(i + 1)}-1`,
    parts: [
      [
        [X - 0.02, Y + 0.01 * i],
        [X + 0.2, Y + 0.01 * i],
      ],
    ],
  })),
});

/** Around X0005: every square read, a mapped road beside it, one on no map across it, two sites, a reserve. */
export const madeUpGround = (extra: Partial<OnGround> = {}): OnGround => {
  const n = 2 ** 13;
  const x = Math.floor(((X + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan((Y * Math.PI) / 180)) / Math.PI) / 2) * n);
  const line = (dy: number): [number, number][][] => [
    [
      [X - 0.05, Y + dy],
      [X + 0.15, Y + dy],
    ],
  ];
  return {
    loadedAt: '2026-12-31T16:00:00.000Z',
    wellsDate: '2026-12-03',
    squares: Array.from({ length: 144 }, (_, i) => ({
      ...{ x: x - 6 + (i % 12), y: y - 6 + Math.floor(i / 12) },
      ...{ seen: '2026-08-16', read: 1 },
    })),
    roads: [
      { source: 'map', kind: 'gravel', seen: '2020-05-01', parts: line(-0.01) },
      { source: 'picture', kind: null, seen: '2026-08-16', parts: line(0.005) },
    ],
    truncated: false,
    sites: [
      { seen: '2026-08-16', at: [X + 0.004, Y + 0.004], hectares: 1.8, wells: 0 },
      { seen: '2026-07-15', at: [X - 0.02, Y], hectares: 2.4, wells: 3 },
    ],
    reserves: [
      {
        name: 'Made-up Reserve 1',
        nation: 'Made-up First Nation',
        shape: square(X + 0.3, Y, 0.05, 0.05),
      },
    ],
    ...extra,
  };
};

/** Whole years of a made-up well from January 2023, each year at its own rate a day, in m3. */
export const madeUpYears = (rates: readonly number[], extra: Partial<ProductionAnswer> = {}) =>
  madeUpMonths(
    '2023-01',
    rates.flatMap((rate, y) =>
      Array.from(
        { length: 12 },
        (_, m) => rate * new Date(Date.UTC(2023 + y, m + 1, 0)).getUTCDate(),
      ),
    ),
    'oil',
    extra,
  );

/** Two made-up months of light oil, the newest C$80 a barrel to the cent. */
export const madeUpPrices = (): OilPrices => ({
  months: [
    {
      month: '2026-10',
      price: '471.74',
      source: 'https://training.energy.gov.ab.ca/made-up-10.pdf',
    },
    {
      month: '2026-11',
      price: '503.18',
      source: 'https://training.energy.gov.ab.ca/made-up-11.pdf',
    },
  ],
});

export const answeringAround = (extra: Partial<AskAround> = {}): AskAround => ({
  wells: () => Promise.resolve(madeUpWells()),
  production: (uwi) => Promise.resolve(PRODUCTION[uwi] ?? null),
  productions: (uwis) =>
    Promise.resolve(
      new Map(uwis.flatMap((uwi) => (PRODUCTION[uwi] ? [[uwi, PRODUCTION[uwi]] as const] : []))),
    ),
  playMonths: () =>
    Promise.resolve({
      revision: '5',
      oil: { wells: 0, left: 0, months: [] },
      gas: { wells: 0, left: 0, months: [] },
    }),
  sites: () => Promise.resolve(madeUpNearSites()),
  layers: () => Promise.resolve(madeUpLayers([X, Y])),
  held: () => Promise.resolve(madeUpHeld([X, Y])),
  landMap: () =>
    Promise.resolve({
      ...madeUpHeld([X, Y]),
      notCrown: [],
      notCrownAt: '2026-12-11T10:00:00.000Z',
    }),
  pipes: () => Promise.resolve(madeUpPipes()),
  onGround: () => Promise.resolve(madeUpGround()),
  pictures: () => Promise.resolve([]),
  conditions: () => Promise.resolve({ conditions: [], closed: null }),
  samples: () => Promise.resolve(madeUpSamples([X, Y])),
  lists: () => Promise.resolve(madeUpLists()),
  prices: () => Promise.resolve(madeUpPrices()),
  ...extra,
});
