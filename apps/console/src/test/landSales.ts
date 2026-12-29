import type { AskLandSales, LandSales, SaleParcel } from '../api/landSales';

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
  () =>
    Promise.resolve({ kind: 'ok', answer });
