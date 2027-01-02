import { describe, expect, it } from 'vitest';

import {
  isProducer,
  middleByMonth,
  monthPlus,
  playByMonth,
  ratesByMonth,
  wellTypeOf,
  commingledZones,
  zoneOfWellPool,
  type PlayWell,
  type WellMonths,
} from './wellMonths';

// Made-up wells and volumes only (F-558-8).

const DUVERNAY = 68;
const ALL = new Set(Array.from({ length: 90 }, (_, i) => i + 1));
const zone = (poolCode: number | null, poolName: string | null, present = ALL) =>
  zoneOfWellPool({ poolCode, poolName }, present);

/** Oil from a month on, 31 times the rates given; `null` a month with no oil given. */
const oil = (first: string, rates: (number | null)[], extra: Partial<WellMonths> = {}) => ({
  source: { firstMonth: '2022-01' },
  months: rates.map((rate, i) => ({
    ...{ month: monthPlus(first, i), gas: null, condensate: null },
    oil: rate === null ? null : rate * 31,
  })),
  notRead: [],
  ...extra,
});

describe('a well’s zone, by its own pool', () => {
  it('is its pool code’s play, whatever the name says', () => {
    expect(zone(728000, 'DUVERNAY A')).toBe(DUVERNAY);
    expect(zone(728899, 'DUVERNY A')).toBe(DUVERNAY);
    expect(zone(728001, null)).toBe(DUVERNAY);
    expect(zone(728001, 'CARDIUM A')).toBe(DUVERNAY);
  });
  it('is else its pool name’s', () => {
    expect(zone(1, 'DUVERNAY A')).toBe(DUVERNAY);
    expect(zone(728900, 'LEDUC A')).toBe(zone(null, 'LEDUC A'));
    expect(zone(null, 'LEDUC A')).not.toBeNull();
  });
  it('is not known when commingled, not given, or not under the land', () => {
    expect(zone(999660, 'COMMINGLED POOL 001')).toBeNull();
    expect(zone(999660, null)).toBeNull();
    expect(zone(null, null)).toBeNull();
    expect(zone(728001, 'DUVERNAY A', new Set([1]))).toBeNull();
  });
  it('is none for a commingled pool, even under a play’s code (F-569)', () => {
    expect(zone(728001, 'COMMINGLED POOL 001')).toBeNull();
  });
  it('is its formation’s for an undefined pool, which the AER’s list does not name (F-569-2)', () => {
    for (const [code, name] of [
      [176098, 'CARDIUM A'],
      [192098, 'DUNVEGAN A'],
      [216098, 'VIKING A'],
      [218098, 'VIKING A'],
      [230098, 'PADDY A'],
      [232098, 'CADOTTE A'],
      [264098, 'SPIRIT RIVER A'],
      [266098, 'NOTIKEWIN A'],
      [271598, 'FALHER A'],
      [280098, 'CLEARWATER A'],
      [281098, 'CLEARWATER A'],
      [300098, 'GLAUCONITIC A'],
      [304098, 'BLUESKY A'],
      [312098, 'OSTRACOD A'],
      [316098, 'OSTRACOD A'],
      [326098, 'GETHING A'],
      [328098, 'MCMURRAY A'],
      [336098, 'ELLERSLIE A'],
      [337098, 'ELLERSLIE A'],
      [444098, 'NORDEGG A'],
      [508098, 'CHARLIE LAKE A'],
      [520098, 'DOIG A'],
      [658098, 'WABAMUN A'],
      [696098, 'NISKU A'],
      [720098, 'LEDUC A'],
    ] as const) {
      expect(zone(code, null)).not.toBeNull();
      expect(zone(code, null)).toBe(zone(null, name));
    }
  });
  it('is not known for any other pool without a name', () => {
    // A defined pool, a formation of several zones, and a code that is no formation's.
    for (const code of [280001, 524098, 248098, 999998]) expect(zone(code, null)).toBeNull();
    // Commingled pools' own codes, whose two codes differ: never a formation's.
    for (const code of [800198, 809898, 950198, 960698, 999660])
      expect(zone(code, null)).toBeNull();
    // The play's own codes come first, as before; a name, when there is one, before the code.
    expect(zone(728098, null)).toBe(DUVERNAY);
    expect(zone(280098, 'SAMPLE A')).toBeNull();
    expect(zone(280098, 'COMMINGLED POOL 001')).toBeNull();
  });
  it('is the formation’s after a multi-field pool’s number (F-569)', () => {
    expect(zone(1, 'MFP8524 CARDIUM')).toBe(zone(1, 'CARDIUM A'));
    expect(zone(1, 'MFP8524 CARDIUM')).not.toBeNull();
  });
});

describe('the zones of a commingled pool (F-569)', () => {
  const POOL = 'COMMINGLED POOL 001';
  const [cardium, leduc] = [zone(null, 'CARDIUM A'), zone(null, 'LEDUC A')];
  it('are those of every pool it brings together, each once', () => {
    expect(commingledZones(POOL, ['LEDUC A', 'CARDIUM A', 'MFP8524 CARDIUM'], ALL)).toEqual({
      zones: [cardium, leduc],
      whole: true,
    });
    // Two pools of one zone: still commingled, its zone named.
    expect(commingledZones(POOL, ['CARDIUM A', 'CARDIUM B'], ALL)).toEqual({
      zones: [cardium],
      whole: true,
    });
  });
  it('are not all known when a pool is not placed, or none is listed', () => {
    for (const other of ['SAMPLE A', 'MANNVILLE A'])
      expect(commingledZones(POOL, ['CARDIUM A', other], ALL)).toEqual({
        zones: [cardium],
        whole: false,
      });
    expect(commingledZones(POOL, [], ALL)).toEqual({ zones: [], whole: false });
  });
  it('are not given for any other pool', () => {
    expect(commingledZones('CARDIUM A', ['CARDIUM A'], ALL)).toBeNull();
    expect(commingledZones(null, [], ALL)).toBeNull();
  });
});

it('a producer makes something now; a service well in use does not count', () => {
  expect(isProducer({ statusClass: 'producing', statusType: null })).toBe(true);
  expect(isProducer({ statusClass: 'producing', statusType: 'Injection' })).toBe(false);
  expect(isProducer({ statusClass: 'suspended', statusType: null })).toBe(false);
  expect(['Crude oil', 'Shale gas only', 'Water', null].map(wellTypeOf)).toEqual([
    'oil',
    'gas',
    null,
    null,
  ]);
});

describe('by month on production', () => {
  it('starts at the first month made, and leaves a gap where a month is missing', () => {
    const all = oil('2026-05', [0, 10, 0, 10]);
    const answer = { ...all, months: all.months.filter(({ month }) => month !== '2026-07') };
    // May is a zero before its start; June has 30 days.
    expect(ratesByMonth('2026-04-01', answer, 'oil')).toEqual([310 / 30, null, 10]);
  });
  it('is not known when it may have started before', () => {
    const made = oil('2026-05', [10]);
    expect(ratesByMonth('2021-12-31', made, 'oil')).toBeNull();
    expect(ratesByMonth(null, made, 'oil')).toBeNull();
    expect(ratesByMonth('2024-01-01', { ...made, notRead: ['2026-04'] }, 'oil')).toBeNull();
    expect(ratesByMonth('2024-01-01', { ...made, source: { firstMonth: null } }, 'oil')).toBeNull();
    expect(ratesByMonth('2024-01-01', oil('2026-03', [null, 10]), 'oil')).toBeNull();
    expect(ratesByMonth('2024-01-01', made, 'gas')).toBeNull();
  });
  it('has a middle only of three wells or more, and says of how many', () => {
    expect(
      middleByMonth([
        [10, 9, 8],
        [30, 20],
        [20, 40, null, 5],
      ]),
    ).toEqual([
      { wells: 3, middle: 20 },
      { wells: 3, middle: 20 },
    ]);
    expect(middleByMonth([[1], [2], [3], [10]])).toEqual([{ wells: 4, middle: 2.5 }]);
    expect(middleByMonth([[1], [2]])).toEqual([]);
  });
});

it('counts every well of a play: in the middle, or left out', () => {
  const well = (spudDate: string | null, answer: WellMonths | null): PlayWell => ({
    ...{ type: 'oil', spudDate, answer },
  });
  const wells = [
    ...[10, 20, 30].map((rate) => well('2024-01-01', oil('2026-05', [rate]))),
    // Spudded before the months loaded, or on no day given: never asked for, still counted.
    well('2015-01-01', null),
    well(null, null),
    // Nothing made, and an earlier month not read.
    well('2024-01-01', oil('2026-05', [0])),
    well('2024-01-01', oil('2026-05', [10], { notRead: ['2026-04'] })),
    { ...well('2015-01-01', null), type: 'gas' as const },
  ];
  expect(playByMonth(wells, 'oil')).toEqual({
    ...{ wells: 3, left: 4, months: [{ wells: 3, middle: 20 }] },
  });
  expect(playByMonth(wells, 'gas')).toEqual({ wells: 0, left: 1, months: [] });
});
