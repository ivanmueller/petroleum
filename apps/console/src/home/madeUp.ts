// The home page's made-up records (F-539), those of the approved board
// (docs/design/console/home-1798509787-42cb.dc.html). Invented names, places and figures, marked as
// made up on the page; no real parcel, company or price is among them.

import type { Change, HomeRecords, Parcel, Point, Sale } from './model';

const AREAS = [
  { key: 'sample-lake', name: 'Sample Lake', at: { x: 190, y: 118 } },
  { key: 'demo-creek', name: 'Demo Creek', at: { x: 258, y: 222 } },
  { key: 'placeholder-hills', name: 'Placeholder Hills', at: { x: 392, y: 92 } },
] as const;

type Key = (typeof AREAS)[number]['key'];

const JAN_13 = 'sale-2027-01-13';
const JAN_27 = 'sale-2027-01-27';
const FEB_10 = 'sale-2027-02-10';

const parcel = (
  id: string,
  area: Key,
  sale: string,
  zone: string,
  value: number,
  unit: Parcel['wells']['unit'],
  land: number | null,
  points: number,
  dx: number,
  dy: number,
): Parcel => {
  const at = AREAS.find((a) => a.key === area)?.at ?? { x: 0, y: 0 };
  return {
    id,
    area,
    sale,
    zone,
    wells: { value, unit },
    land,
    points,
    at: { x: at.x + dx, y: at.y + dy },
  };
};

const PARCELS: readonly Parcel[] = [
  parcel('DEMO-014', 'sample-lake', JAN_13, 'Montney', 412, 'bbl/d', 491_520, 87, -17, -13),
  parcel('DEMO-022', 'demo-creek', JAN_27, 'Duvernay', 5_140, 'mcf/d', 455_680, 80, -14, -12),
  parcel('DEMO-031', 'demo-creek', JAN_13, 'Duvernay', 4_820, 'mcf/d', 737_280, 77, 15, 9),
  parcel('DEMO-009', 'sample-lake', JAN_13, 'Cardium', 168, 'bbl/d', 53_760, 72, 16, 12),
  parcel('DEMO-047', 'placeholder-hills', FEB_10, 'Clearwater', 143, 'bbl/d', 236_800, 68, -15, -9),
  parcel('DEMO-052', 'placeholder-hills', FEB_10, 'Clearwater', 121, 'bbl/d', null, 61, 14, 12),
  parcel('DEMO-018', 'sample-lake', JAN_13, 'Montney', 296, 'bbl/d', 163_840, 57, 17, -14),
  parcel('DEMO-036', 'demo-creek', FEB_10, 'Duvernay', 3_910, 'mcf/d', 348_160, 55, -12, 10),
  parcel('DEMO-024', 'demo-creek', JAN_27, 'Duvernay', 3_640, 'mcf/d', 291_840, 52, 16, -10),
  parcel('DEMO-011', 'sample-lake', JAN_27, 'Cardium', 131, 'bbl/d', 48_640, 49, 2, 2),
  parcel('DEMO-044', 'placeholder-hills', JAN_13, 'Clearwater', 104, 'bbl/d', 122_880, 46, 3, 0),
  parcel('DEMO-027', 'demo-creek', JAN_27, 'Duvernay', 2_980, 'mcf/d', 204_800, 44, 4, 14),
  parcel('DEMO-006', 'sample-lake', JAN_13, 'Cardium', 97, 'bbl/d', 38_400, 41, -16, 14),
  parcel('DEMO-039', 'demo-creek', FEB_10, 'Duvernay', 2_410, 'mcf/d', null, 38, 15, -11),
  parcel('DEMO-033', 'demo-creek', JAN_13, 'Duvernay', 1_870, 'mcf/d', 89_600, 33, -15, -11),
];

const change = (
  id: string,
  area: Key,
  kind: Change['kind'],
  title: string,
  detail: string,
  day: string,
  companies: readonly string[] = [],
): Change => ({ id, area, kind, title, detail, day, companies });

const CHANGES: readonly Change[] = [
  change(
    'c1',
    'sample-lake',
    'parcel',
    'DEMO-014 posted next to your land',
    '768 ha, all Montney rights, sale of Jan 13',
    '2027-01-02',
  ),
  change(
    'c2',
    'sample-lake',
    'licence',
    'Sample Energy licensed 3 Montney wells',
    'Closest is 0.8 miles from your land',
    '2027-01-03',
    ['Sample Energy'],
  ),
  change(
    'c3',
    'sample-lake',
    'expiring',
    'Rights beside your land expire in 5 months',
    'Placeholder Petroleum, 512 ha',
    '2027-01-01',
  ),
  change(
    'c4',
    'demo-creek',
    'rig',
    'A rig moved in 2 miles from DEMO-031',
    'Rig 900, Sample Energy',
    '2027-01-03',
    ['Sample Energy'],
  ),
  change(
    'c5',
    'demo-creek',
    'licence',
    'Northfield Demo licensed its first well here',
    'Duvernay, new to this area',
    '2027-01-02',
    ['Northfield Demo'],
  ),
  change(
    'c6',
    'placeholder-hills',
    'result',
    'Two parcels sold in the last sale',
    'Middle price C$640/ha, one had no offers',
    '2026-12-29',
  ),
];

const EARLIER: readonly Change[] = [
  change(
    'e1',
    'sample-lake',
    'rig',
    'A rig left DEMO-018',
    'Rig 411, Sample Energy',
    '2026-12-27',
    ['Sample Energy'],
  ),
  change(
    'e2',
    'demo-creek',
    'result',
    'DEMO-019 sold next to your land',
    'C$580/ha, 512 ha',
    '2026-12-24',
  ),
  change(
    'e3',
    'demo-creek',
    'expiring',
    'A licence near DEMO-022 expires in 30 days',
    'Northfield Demo',
    '2026-12-23',
    ['Northfield Demo'],
  ),
  change(
    'e4',
    'placeholder-hills',
    'licence',
    'Placeholder Petroleum licensed 2 wells',
    'Clearwater, 3 miles from DEMO-047',
    '2026-12-22',
  ),
];

/** The west edge of the made-up province at a height of the map. */
function westEdge(y: number): number {
  const corners = [
    { x: 129, y: -10 },
    { x: 129, y: 198 },
    { x: 160, y: 238 },
    { x: 196, y: 277 },
    { x: 228, y: 318 },
    { x: 253, y: 339 },
    { x: 287, y: 373 },
    { x: 310, y: 410 },
  ];
  for (const [i, to] of corners.entries()) {
    const from = corners[i - 1];
    if (from && y <= to.y) return from.x + ((to.x - from.x) * (y - from.y)) / (to.y - from.y);
  }
  return 310;
}

const HUBS: readonly Point[] = [
  { x: 165, y: 60 },
  { x: 230, y: 160 },
  { x: 300, y: 230 },
  { x: 330, y: 300 },
  { x: 400, y: 260 },
  { x: 420, y: 60 },
  { x: 350, y: 150 },
  { x: 380, y: 340 },
];

/** Parcels scattered inside the outline and outside the areas, the same for a seed every time. */
export function scatter(seed: number, wanted: number): Point[] {
  let state = seed;
  const next = () => (state = (state * 16_807) % 2_147_483_647) / 2_147_483_647;
  const out: Point[] = [];
  // The bound is never met by the made-up sales; it only keeps a bad count from never ending.
  for (let tries = 0; out.length < wanted && tries < 100_000; tries += 1) {
    const hub = HUBS[Math.floor(next() * HUBS.length)] ?? { x: 300, y: 200 };
    const x = hub.x + (next() + next() + next() - 1.5) * 90;
    const y = hub.y + (next() + next() + next() - 1.5) * 70;
    if (y < 12 || y > 388 || x > 455 || x < westEdge(y) + 10) continue;
    if (AREAS.some((a) => Math.abs(x - a.at.x) < 46 && Math.abs(y - a.at.y) < 44)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 7)) continue;
    out.push({ x, y });
  }
  return out;
}

const sale = (id: string, day: string, daysLeft: number, total: number, nth: number): Sale => ({
  id,
  day,
  daysLeft,
  total,
  others: scatter((nth + 3) * 7_919, total - PARCELS.filter((p) => p.sale === id).length),
});

export const MADE_UP_HOME: HomeRecords = {
  madeUp: true,
  areas: AREAS,
  companies: ['Sample Energy', 'Northfield Demo'],
  sales: [
    sale(JAN_13, '2027-01-13', 9, 112, 0),
    sale(JAN_27, '2027-01-27', 23, 96, 1),
    sale(FEB_10, '2027-02-10', 37, 104, 2),
  ],
  parcels: PARCELS,
  changes: CHANGES,
  earlier: EARLIER,
  since: '2026-12-28',
  earlierSince: '2026-12-21',
  recent: ['DEMO-014', 'DEMO-022'],
  views: [{ sale: FEB_10, area: 'placeholder-hills' }],
  dates: {
    saleNotices: '2027-01-02',
    licencesAndRigs: '2027-01-03',
    production: 'Oct 2026',
    updated: 'Jan 4, 6:35 a.m.',
  },
};
