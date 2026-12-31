import { describe, expect, it } from 'vitest';

import type { HeldAgreement } from '../api/ground';
import { madeUpHeld } from '../test/around';
import { JAN_13, JAN_27, madeUpParcel } from '../test/landSales';
import {
  kmBetween,
  kmToLine,
  landAround,
  mostHeld,
  offeredHere,
  onScale,
  runsOut,
  takesIn,
  widened,
} from './holders';
import { aroundSource, endsText, tookSource } from './sources';

const PNG = 'PETROLEUM AND NATURAL GAS';
const DEEP = madeUpParcel(5, JAN_13, null, null, {
  zone: `${PNG} BELOW THE BASE OF THE CARDIUM FM(D3) TO BASEMENT`,
});
const [x, y] = DEEP.shape[0]?.[0]?.[0] ?? [0, 0];
const square = (west: number, south: number, w = 0.02, h = 0.02): HeldAgreement['shape'] => [
  [
    [
      [west, south],
      [west + w, south],
      [west + w, south + h],
      [west, south + h],
      [west, south],
    ],
  ],
];
const agreement = (
  id: string,
  west: number,
  extra: Partial<HeldAgreement> = {},
): HeldAgreement => ({
  id,
  number: id,
  holder: 'SAMPLE ENERGY LTD.',
  zone: `${PNG} FROM SURFACE TO BASEMENT`,
  ends: 'INDEFINITE',
  shape: square(west, y),
  ...extra,
});
/** The parcel's east edge. */
const EAST = x + 0.1;
const around = (agreements: HeldAgreement[], parcel = DEEP, extra = {}) =>
  landAround(parcel, madeUpHeld([x, y], { agreements, ...extra }));

describe('kmToLine', () => {
  const one = square(0, 60, 0.1, 0.1);
  it('is from the edge to the line’s nearest place, whichever part or side that is on', () => {
    // North of it: 0.05° of latitude is 5.56 km, straight above the corner the line passes.
    const over: [number, number][] = [
      [-1, 60.15],
      [1, 60.15],
    ];
    const far: [number, number][] = [
      [3, 60],
      [3, 61],
    ];
    const near = kmToLine(one, [far, over]);
    expect(near?.km).toBeCloseTo(5.56, 2);
    expect(near?.at[1]).toBeCloseTo(60.15, 6);
    expect(near?.at[0]).toBeGreaterThanOrEqual(-0.001);
    expect(near?.at[0]).toBeLessThanOrEqual(0.101);
    expect(kmToLine(one, [])).toBeNull();
    expect(kmToLine([], [over])).toBeNull();
  });
  it('is 0 for one that crosses, or lies whole inside; a line bent around the parcel is not inside it', () => {
    const through = kmToLine(one, [
      [
        [-1, 60.05],
        [1, 60.05],
      ],
    ]);
    expect(through?.km).toBe(0);
    expect(through?.at[1]).toBeCloseTo(60.05, 6);
    expect(
      kmToLine(one, [
        [
          [0.02, 60.02],
          [0.03, 60.02],
        ],
      ])?.km,
    ).toBe(0);
    const bent = kmToLine(one, [
      [
        [-0.1, 59.9],
        [0.2, 59.9],
        [0.2, 60.2],
        [-0.1, 60.2],
      ],
    ]);
    expect(bent?.km).toBeGreaterThan(5);
  });
});

describe('kmBetween', () => {
  it('is from edge to edge, whichever way round, and 0 where they overlap or cross', () => {
    const [one, two] = [square(0, 60, 1, 1), square(1.1, 60, 1, 1)];
    // A tenth of a degree of longitude at 60 degrees north; the north edge is a little nearer.
    expect(kmBetween(one, two)).toBeCloseTo(5.56, 1);
    expect(kmBetween(two, one)).toBeCloseTo(kmBetween(one, two) ?? 0, 5);
    expect(kmBetween(one, square(0.4, 60.4, 0.1, 0.1))).toBe(0);
    expect(kmBetween(square(0.4, 60.4, 0.1, 0.1), one)).toBe(0);
    // A cross: neither has a corner in the other.
    expect(kmBetween(square(0, 60.4, 1, 0.1), square(0.4, 60, 0.1, 1))).toBe(0);
    expect(kmBetween(one, [])).toBeNull();
  });

  it('is 0 where one lies whole around any piece of the other, not the first alone', () => {
    const pieces = [...square(0, 60, 0.01, 0.01), ...square(0.1, 60, 0.01, 0.01)];
    const over = square(0.09, 59.99, 0.04, 0.04);
    expect([kmBetween(pieces, over), kmBetween(over, pieces)]).toEqual([0, 0]);
  });
});

describe('takesIn', () => {
  const rights = (words: string) => onScale([`${PNG} ${words}`]);
  const offered = rights('BELOW THE BASE OF THE CARDIUM FM TO THE BASE OF THE VIKING FM');
  it.each([
    ['FROM SURFACE TO BASEMENT', 'all'],
    ['BELOW THE TOP OF THE VIKING FM TO BASEMENT', 'part'],
    ['FROM SURFACE TO THE BASE OF THE CARDIUM FM', 'none'],
    ['BELOW THE BASE OF THE VIKING FM TO BASEMENT', 'none'],
    ['IN THE MADE-UP FM', null],
  ])('%s: %s', (words, much) => {
    expect(takesIn(offered, rights(words))).toBe(much);
  });

  it('is not settled where the two meet only inside a zone neither has whole', () => {
    expect(takesIn(rights('IN THE NISKU FM'), rights('IN THE NISKU FM'))).toBeNull();
    expect(takesIn(null, offered)).toBeNull();
  });
});

describe('landAround', () => {
  it('lists what is within 2 km in the zones offered: touching first, then the closest', () => {
    const found = around([
      agreement('FAR', EAST + 0.05),
      agreement('NEAR', EAST + 0.02),
      agreement('NEXT', EAST + 0.0003),
      agreement('SOON', EAST, { ends: '2027-05-31' }),
      agreement('SHALLOW', EAST, { zone: `${PNG} FROM SURFACE TO THE BASE OF THE CARDIUM FM` }),
      agreement('UNREAD', EAST + 0.01, { zone: `${PNG} IN THE MADE-UP FM` }),
    ]);
    // Two that touch: the one that runs out first.
    expect(found?.holdings.map((h) => [h.agreement.id, h.settled])).toEqual([
      ['SOON', true],
      ['NEXT', true],
      ['UNREAD', false],
      ['NEAR', true],
    ]);
    expect(found).toMatchObject({ otherZones: 1, read: true, whole: true });
    if (!found) throw new Error('none');
    const source = aroundSource(found, null, '2027-01-04');
    expect(source.kind === 'worked' && source.steps.map((s) => s.value)).toEqual([
      '5',
      '1',
      '1',
      '1',
      '1',
    ]);
  });

  it('leaves what lies over the parcel to the same land', () => {
    expect(around([agreement('OVER', x)])?.holdings).toEqual([]);
  });

  it('lists every depth where the notice’s words are not read, and says so', () => {
    const odd = { ...DEEP, zone: 'MADE-UP RIGHTS' };
    const shallow = { zone: `${PNG} FROM SURFACE TO THE BASE OF THE CARDIUM FM` };
    expect(around([agreement('A', EAST, shallow)], odd)).toMatchObject({
      read: false,
      otherZones: 0,
      holdings: [{ settled: false }],
    });
  });

  it('never says nobody where the land loaded does not reach', () => {
    const short = { west: -121, south: 48, east: EAST + 0.001, north: 61 };
    expect(around([], DEEP, { area: short })?.whole).toBe(false);
    expect(around([], DEEP, { truncated: true })?.whole).toBe(false);
    expect(around([], DEEP, { area: null })).toBeNull();
    expect(around([], DEEP, { area: { ...short, east: x - 1 } })).toBeNull();
  });

  it('asks for as much land as it lists', () => {
    const wide = widened({ west: 0, south: 60, east: 1, north: 61 }, 2);
    expect(kmBetween(square(0, 60, 1, 1), square(wide.east, 60, 1, 1))).toBeGreaterThanOrEqual(
      1.99,
    );
  });
});

it('offeredHere: the other parcels on offer over the same land, the soonest first', () => {
  const here = (id: number, day: string, extra = {}) =>
    madeUpParcel(id, day, null, null, { shape: DEEP.shape, ...extra });
  const coming = [
    DEEP,
    here(12, JAN_27),
    here(13, JAN_13),
    here(14, JAN_13, { status: 'ACCEPTED' }),
    here(15, JAN_13, { shape: square(EAST, y) }),
  ];
  expect(offeredHere(DEEP, coming).map((p) => p.id)).toEqual(['13', '12']);
});

it('runsOut: the time left within a year, past after it, and nothing where there is no day', () => {
  const today = '2027-01-04';
  expect(
    ['2027-01-04', '2027-01-05', '2027-06-05', '2028-01-04', '2028-01-05', '2026-12-31'].map(
      (day) => runsOut(day, today)?.text ?? null,
    ),
  ).toEqual(['Today', '1 day', '5 months', '12 months', null, 'Past']);
  expect([runsOut('INDEFINITE', today), runsOut(null, today)]).toEqual([null, null]);
  expect(['INDEFINITE', 'MULTIPLE', null].map(endsText)).toEqual([
    'No end date',
    'Several dates',
    '– not given',
  ]);
});

it('tookSource counts what each price took in, and says what is not settled', () => {
  const sold = [1, 2, 3].map((id) => ({ sold: madeUpParcel(id, JAN_13, null, null), km: 1 }));
  const source = tookSource(sold, ['all', 'none', null]);
  expect(source?.kind === 'worked' && source.steps).toEqual([
    { name: 'Included', value: '1' },
    { name: 'In part', value: '0' },
    { name: 'Not included', value: '1' },
    { name: 'Not settled', value: '1' },
  ]);
  expect(tookSource([], [])).toBeNull();
});

describe('mostHeld', () => {
  const held = (...holders: (string | null)[]) =>
    mostHeld(
      around(holders.map((holder, i) => agreement(`M${String(i)}`, EAST, { holder })))?.holdings ??
        [],
    );
  it('is who holds the most, and everyone who holds as many', () => {
    const [a, b] = ['MOCK ALPHA LTD.', 'MOCK BETA LTD.'];
    expect(held(a, b, b)).toMatchObject({ leases: 2, companies: [expect.stringMatching(/beta/i)] });
    expect(held(b, a)?.companies.map((c) => c.toUpperCase().slice(5, 9))).toEqual(['ALPH', 'BETA']);
  });
  it('never counts agreements with no holder given as one company’s', () => {
    expect(held(null, null, 'MOCK ALPHA LTD.')).toMatchObject({ leases: 1 });
    expect(held(null, null)).toBeNull();
  });
});
