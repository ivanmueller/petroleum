import type { AroundWell, AroundWells, AskAround, NearSites } from '../api/around';
import { addMonths, type ProductionAnswer } from '../wells/production';
import { JAN_13, madeUpParcel } from './landSales';

// Made-up wells beside X0005, in the shape of the Worker's answers: section 00 and meridian W0, so
// none can be a real well's.

const [X, Y] = madeUpParcel(5, JAN_13, null, null).shape[0]?.[0]?.[0] ?? [0, 0];

export const madeUpWell = (id: number, extra: Partial<AroundWell> = {}): AroundWell => {
  const surface: [number, number] = [X + 0.05 + id * 0.01, Y + 0.03];
  return {
    uwi: `00/${String(id).padStart(2, '0')}-00-000-00W0/0`,
    licensee: 'SAMPLE ENERGY LTD.',
    statusClass: 'producing',
    fluid: 'Crude oil',
    spudDate: '2024-01-15',
    surface,
    path: [surface, [surface[0] + 0.02, surface[1] + 0.01]],
    poolName: 'DEMO A',
    formation: 'demo',
    ...extra,
  };
};

/** Three oil wells that started in the months loaded, an older one, a gas well, and two not counted. */
export const madeUpWells = (extra: Partial<AroundWells> = {}): AroundWells => ({
  plays: new Map([['demo', 'Demo']]),
  rectangle: false,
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

/** An oil and a gas site beside X0005, and one too far away. */
export const madeUpNearSites = (extra: Partial<NearSites> = {}): NearSites => ({
  fileDate: '2026-12-20',
  area: { west: -120, south: 49, east: -110, north: 60 },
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

export const answeringAround = (extra: Partial<AskAround> = {}): AskAround => ({
  wells: () => Promise.resolve(madeUpWells()),
  production: (uwi) => Promise.resolve(PRODUCTION[uwi] ?? null),
  sites: () => Promise.resolve(madeUpNearSites()),
  ...extra,
});
