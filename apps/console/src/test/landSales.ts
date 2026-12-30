import type { Activity, AskActivity } from '../api/activity';
import type { AskLandSales, LandSales, SaleParcel } from '../api/landSales';
import type { AskSites, Sites } from '../api/sites';

// Made-up sale notices for the home page's tests, in the shape of the Worker's answer: contract
// numbers from X, section 00 and meridian W0, so none can be a real parcel's. Their squares stand in
// the open country the map opens on.

export const madeUpParcel = (
  id: number,
  saleDate: string,
  region: string | null,
  hectares: string | null,
  extra: Partial<SaleParcel> = {},
): SaleParcel => {
  const x = -118 + ((id * 7) % 11) * 0.6;
  const y = 53 + ((id * 5) % 7) * 0.4;
  return {
    id: String(id),
    saleDate,
    contractNo: `X${String(id).padStart(4, '0')}`,
    contractType: id % 2 ? 'LICENCE' : 'LEASE',
    region,
    hectares,
    zone: `MADE-UP RIGHTS FROM SURFACE TO BASE OF SAMPLE ZONE ${String(id)}`,
    tractRights: null,
    land: `W0 00 000 00 ${String(id)}`,
    inexact: false,
    status: null,
    restrictions: null,
    reversionZones: null,
    dollarsPerHectare: null,
    bonus: null,
    buyers: null,
    centre: null,
    shape: [
      [
        [
          [x, y],
          [x + 0.1, y],
          [x + 0.1, y + 0.06],
          [x, y + 0.06],
          [x, y],
        ],
      ],
    ],
    ...extra,
  };
};

export const JAN_13 = '2027-01-13';
export const JAN_27 = '2027-01-27';

export const madeUpLandSales = (extra: Partial<LandSales> = {}): LandSales => ({
  loadedAt: '2027-01-02T04:30:00.000Z',
  lastSale: JAN_27,
  truncated: false,
  notices: new Map([[JAN_13, 'https://content2.energy.alberta.ca/made-up/notice.pdf']]),
  results: new Map([['2026-12-30', 'https://content2.energy.alberta.ca/made-up/results.pdf']]),
  parcels: [
    madeUpParcel(1, JAN_13, 'NORTHERN', '256.0000'),
    madeUpParcel(2, JAN_13, 'PLAINS', '1024.5000', {
      inexact: true,
      restrictions: 'AB CD',
      tractRights: ['MADE-UP TRACT ONE', 'MADE-UP TRACT TWO'],
    }),
    madeUpParcel(3, JAN_13, 'NORTHERN', null),
    madeUpParcel(4, JAN_13, 'FOOTHILLS', '128.0000'),
    madeUpParcel(5, JAN_13, 'NORTHERN', '8192.0000'),
    madeUpParcel(6, JAN_13, 'PLAINS', '64.0000'),
    madeUpParcel(7, JAN_13, 'NORTHERN', '512.0000'),
    madeUpParcel(8, JAN_27, 'PLAINS', '320.0000'),
    madeUpParcel(9, JAN_27, 'PLAINS', '640.0000'),
  ],
  ...extra,
});

export const answering =
  (answer: LandSales = madeUpLandSales()): AskLandSales =>
  (_since, _signal, until) =>
    Promise.resolve({
      kind: 'ok',
      answer: until === undefined ? answer : { ...answer, parcels: madeUpPast() },
    });

/** The last sale held, with its shapes: two sold, one not. */
export const madeUpLastSale = (): SaleParcel[] => [
  madeUpParcel(21, '2026-12-30', 'PLAINS', '256.0000', {
    status: 'ACCEPTED',
    dollarsPerHectare: '300.25',
    bonus: '76864.00',
    buyers: 'SAMPLE LAND LTD.',
  }),
  madeUpParcel(22, '2026-12-30', 'NORTHERN', '64.0000', {
    status: 'ACCEPTED',
    dollarsPerHectare: '900.00',
    bonus: '57600.00',
    buyers: 'Placeholder Land',
  }),
  madeUpParcel(23, '2026-12-30', 'PLAINS', '128.0000', { status: 'NO OFFERS' }),
];

/** Past parcels sold in the open country of the made-up coming ones: beside X0005 and X0002. */
export const madeUpPast = (): SaleParcel[] => {
  const beside = (id: number, of: number, price: string | null, saleDate: string) => {
    const [x, y] = madeUpParcel(of, saleDate, null, null).shape[0]?.[0]?.[0] ?? [0, 0];
    return madeUpParcel(id, saleDate, null, '256.0000', {
      contractNo: `Y${String(id).padStart(4, '0')}`,
      status: price === null ? 'NO OFFERS' : 'ACCEPTED',
      dollarsPerHectare: price,
      shape: [],
      centre: [x + 0.05, y + 0.03],
    });
  };
  return [
    beside(101, 5, '600.00', '2026-12-30'),
    beside(102, 5, '200.00', '2024-05-01'),
    beside(103, 2, '900.00', '2023-05-01'),
    beside(104, 7, null, '2026-12-30'),
  ];
};

export const madeUpActivity = (extra: Partial<Activity> = {}): Activity => {
  const [x, y] = madeUpParcel(5, JAN_13, null, null).shape[0]?.[0]?.[0] ?? [0, 0];
  const at: [number, number] = [x + 0.05, y + 0.05];
  return {
    licences: [
      {
        licenceNumber: 'X1',
        company: 'Sample Energy',
        day: '2027-01-02',
        at,
        zone: 'DEMO FM',
        drilling: 'HORIZONTAL',
        substance: 'GAS',
      },
      {
        licenceNumber: 'X1',
        company: 'Sample Energy',
        day: '2027-01-01',
        at,
        zone: 'DEMO FM',
        drilling: 'HORIZONTAL',
        substance: 'GAS',
      },
      {
        licenceNumber: 'X2',
        company: 'Northfield Demo',
        day: '2026-12-10',
        at,
        zone: '',
        drilling: 'HORIZONTAL',
        substance: 'GAS',
      },
      {
        licenceNumber: 'X3',
        company: 'Far Demo',
        day: '2027-01-02',
        at: [-110, 50],
        zone: '',
        drilling: 'HORIZONTAL',
        substance: 'GAS',
      },
    ],
    rigs: [
      {
        licenceNumber: 'X1',
        company: 'Sample Energy',
        day: '2027-01-03',
        at,
        rigNumber: '900',
        contractor: 'Placeholder Drilling',
        activity: 'Drill to LD',
        zone: 'DEMO FM',
      },
    ],
    latest: '2027-01-03',
    unplaced: 0,
    truncated: false,
    ...extra,
  };
};

export const answeringActivity =
  (activity: Activity | null = madeUpActivity()): AskActivity =>
  () =>
    Promise.resolve(activity);

/** Two oil sites and a gas site beside X0005; the area loaded leaves out the parcels furthest east. */
export const madeUpSites = (extra: Partial<Sites> = {}): Sites => {
  const [x, y] = madeUpParcel(5, JAN_13, null, null).shape[0]?.[0]?.[0] ?? [0, 0];
  return {
    loadedAt: '2026-12-20T04:30:00.000Z',
    fileDate: '2026-12-02',
    area: { west: -119, south: 52, east: -112.5, north: 57 },
    oil: [
      [x + 0.05, y + 0.04],
      [x + 0.06, y + 0.05],
      [-114, 50],
    ],
    bitumen: [],
    gas: [[x + 0.07, y + 0.03]],
    ...extra,
  };
};

export const answeringSites =
  (sites: Sites | 'none' | null = madeUpSites()): AskSites =>
  () =>
    Promise.resolve(sites);
