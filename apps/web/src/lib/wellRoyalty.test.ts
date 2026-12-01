import { describe, expect, it } from 'vitest';

import type { PricePoint, PricesAnswer } from '../components/Prices';
import type { ProductionAnswer } from '../components/Production';
import {
  blockText,
  blockedReasons,
  cStarProppant,
  historyFrom,
  keptPrices,
  lastMonthsTotals,
  wellMonths,
  wellRoyalty,
} from './wellRoyalty';

// A well's estimated Crown royalty (F-285 part 4). Made-up wells, volumes and prices only.

const SOURCE = {
  name: 'Petrinex',
  loadedAt: '2026-11-20T22:00:00.000Z',
  firstMonth: '2022-01',
  lastMonth: '2026-08',
};

const answer = (months: ProductionAnswer['months']): ProductionAnswer => ({
  source: SOURCE,
  months,
});

const series = (key: string, unit: string, points: [string, string][]) => ({
  key,
  name: key,
  unit,
  points: points.map(([month, price]): [string, string, number] => [month, price, 0]),
});
const PRICES: PricesAnswer = {
  load: null,
  sources: ['https://www.alberta.ca/'],
  series: [
    series('oil_light_par', '$/m3', [
      ['2026-06', '389.61'],
      ['2026-07', '389.61'],
    ]),
    series('methane_isc_par', '$/GJ', [['2026-06', '6.00']]),
    series('gas_reference', '$/GJ', [
      ['2026-06', '6.00'],
      ['2026-07', '6.00'],
    ]),
    series('pentanes_plus_par', '$/m3', [['2026-06', '600.00']]),
  ],
};

const OLD_WELL = { spudDate: '2012-05-01', totalDepthM: 1800, trueVerticalDepthM: 1700 };
const NEW_WELL = { spudDate: '2023-09-03', totalDepthM: 5846, trueVerticalDepthM: 2233 };

describe('the well and its months', () => {
  // F-341-D1-01: a leg that produced without hours (withheld by Petrinex) leaves the well's hours
  // unknown that month, whichever leg comes first; a leg that did not produce changes nothing.
  it('leaves the hours unknown when a leg that produced has none', () => {
    const known = {
      month: '2026-06',
      oil: null,
      gas: 60,
      water: null,
      condensate: null,
      hours: 200,
    };
    const masked = {
      month: '2026-06',
      oil: null,
      gas: 60,
      water: null,
      condensate: null,
      hours: null,
    };
    for (const legs of [
      [answer([known]), answer([masked])],
      [answer([masked]), answer([known])],
    ]) {
      expect(wellMonths(legs).get('2026-06')).toEqual({
        oil: null,
        gas: 120,
        condensate: null,
        hours: null,
      });
    }
    const idle = {
      month: '2026-06',
      oil: null,
      gas: null,
      water: null,
      condensate: null,
      hours: null,
    };
    expect(wellMonths([answer([known]), answer([idle])]).get('2026-06')?.hours).toBe(200);
    // F-341-R1-02: a leg that reported 0 without hours (withheld) leaves them unknown too.
    const zero = {
      month: '2026-06',
      oil: null,
      gas: 0,
      water: null,
      condensate: null,
      hours: null,
    };
    expect(wellMonths([answer([known]), answer([zero])]).get('2026-06')?.hours).toBeNull();
  });

  // F-341-D1-01: so an ARF gas month on two legs, one withheld, is blocked on its hours; its
  // production is kept, never estimated from the other leg's hours alone.
  it('blocks an ARF month on its hours when one leg that produced has none', () => {
    const { estimate } = wellRoyalty(
      OLD_WELL,
      [
        answer([
          { month: '2026-06', oil: null, gas: 60, water: null, condensate: null, hours: 200 },
        ]),
        answer([
          { month: '2026-06', oil: null, gas: 60, water: null, condensate: null, hours: null },
        ]),
      ],
      PRICES,
    );
    expect(estimate.months[0]).toMatchObject({ month: '2026-06', status: 'blocked' });
    expect(estimate.months[0]?.status === 'blocked' && estimate.months[0].blockedBy).toContain(
      'producing_hours',
    );
  });

  it('adds the legs together, the hours of the longest leg', () => {
    const months = wellMonths([
      answer([{ month: '2026-06', oil: 100.25, gas: 10, water: 5, condensate: null, hours: 700 }]),
      answer([{ month: '2026-06', oil: 50.5, gas: null, water: null, condensate: 2, hours: 744 }]),
    ]);
    expect(months.get('2026-06')).toEqual({ oil: 150.75, gas: 10, condensate: 2, hours: 744 });
  });

  // F-338-2: a month a leg could not read is not known for the well, never the other legs alone.
  it('leaves out a month any leg could not read, and names it', () => {
    const legs = [
      answer([
        { month: '2026-06', oil: 100, gas: null, water: null, condensate: null, hours: 700 },
        { month: '2026-07', oil: 100, gas: null, water: null, condensate: null, hours: 700 },
      ]),
      {
        ...answer([
          { month: '2026-06', oil: 50, gas: null, water: null, condensate: null, hours: 700 },
        ]),
        notRead: ['2026-07'],
      },
    ];
    expect([...wellMonths(legs).keys()]).toEqual(['2026-06']);
    const { estimate, notRead } = wellRoyalty(OLD_WELL, legs, PRICES);
    expect(notRead).toEqual(['2026-07']);
    expect(estimate.months.map((m) => m.month)).toEqual(['2026-06']);
  });

  // F-331's round-3 observation: past one leg's history, the sum would leave that leg out.
  it('adds legs only over the months every leg is known for', () => {
    const short = { ...SOURCE, lastMonth: '2026-06' };
    const months = wellMonths([
      answer([
        { month: '2026-06', oil: 100, gas: null, water: null, condensate: null, hours: 700 },
        { month: '2026-07', oil: 100, gas: null, water: null, condensate: null, hours: 700 },
      ]),
      {
        source: short,
        months: [
          { month: '2026-06', oil: 50, gas: null, water: null, condensate: null, hours: 700 },
        ],
      },
    ]);
    expect([...months.keys()]).toEqual(['2026-06']);
    expect(months.get('2026-06')?.oil).toBe(150);
  });

  it('says why a modernized month after one not read is not estimated', () => {
    expect(blockText('production_month_not_read', null)).toMatch(/not read in Petrinex/);
  });

  it('an ARF oil well: its own rate on the light oil par price', () => {
    const { estimate } = wellRoyalty(
      OLD_WELL,
      [answer([{ month: '2026-06', oil: 150, gas: null, water: 3, condensate: null, hours: 720 }])],
      PRICES,
    );
    // Rate for price 17.561%, for quantity 4.36% (AR 222/2008, Schedule).
    expect(estimate.months[0]).toMatchObject({
      status: 'estimated',
      framework: 'arf',
      valueCad: '58441.5',
      effectivePct: '21.921',
    });
  });

  it('values gas at 37.3 GJ per 10³ m³ and blocks a month without a methane par price', () => {
    const { estimate } = wellRoyalty(
      OLD_WELL,
      [
        answer([
          { month: '2026-06', oil: null, gas: 100, water: null, condensate: null, hours: 744 },
          { month: '2026-07', oil: null, gas: 100, water: null, condensate: null, hours: 744 },
        ]),
      ],
      PRICES,
    );
    // 100 × 37.3 GJ × $6.00.
    expect(estimate.months[0]).toMatchObject({ status: 'estimated', valueCad: '22380' });
    expect(estimate.months[1]).toEqual({
      month: '2026-07',
      status: 'blocked',
      blockedBy: ['methane_par_price'],
    });
    expect(blockedReasons(estimate.months)).toEqual([['methane_par_price', 1]]);
    expect(lastMonthsTotals(estimate.months, 12)).toMatchObject({ months: 1, valueCad: '22380' });
  });

  it('a well on the modernized rules waits on its frac data', () => {
    const { estimate, firstLoaded } = wellRoyalty(
      NEW_WELL,
      [
        answer([
          { month: '2026-06', oil: 300, gas: 50, water: null, condensate: null, hours: 744 },
        ]),
      ],
      PRICES,
    );
    expect(firstLoaded).toBe('2022-01');
    // Spud after the load's first month, so its history is whole: only the frac data is missing.
    expect(estimate.months[0]).toEqual({
      month: '2026-06',
      status: 'blocked',
      blockedBy: ['waiting_on_frac_data'],
    });
    expect(blockText('waiting_on_frac_data', null)).toMatch(
      /^Royalty estimate waiting on frac data/,
    );
    expect(blockText('production_history_incomplete', 'Jan 2022')).toContain('before Jan 2022');
    expect(blockText('frac_proppant_left_out', null)).toMatch(/leaves some proppant out/);
    expect(blockText('frac_proppant_not_recorded', null)).toMatch(/waits for the next frac load/);
  });

  it('a 2016 well spud in the early opt-in window is not estimated', () => {
    const { estimate } = wellRoyalty(
      { ...OLD_WELL, spudDate: '2016-08-01' },
      [
        answer([
          { month: '2026-06', oil: 10, gas: null, water: null, condensate: null, hours: 744 },
        ]),
      ],
      PRICES,
    );
    expect(blockedReasons(estimate.months)).toEqual([['early_opt_in_unknown', 1]]);
  });
});

describe('the proppant C* counts', () => {
  const source = {
    name: 'AER',
    page: 'https://www.aer.ca/',
    loadedAt: '2026-11-20',
    sourceDate: null,
  };
  const leg = {
    uwi: '00/11-23-030-27W4/0',
    firstFracDate: '2023-10-01',
    lastFracDate: '2023-10-10',
    fracs: 1,
    stages: 30,
    waterM3: '1',
    waterUnknownReports: 0,
    proppantUnknownComponents: 0,
    refracUnknownComponents: 0,
    proppantT: '4000.125',
    upgradeHintT: '1000',
    refracProppantT: '99',
    maxTvdM: null,
    suspect: false,
  };

  it("adds the legs' first completions, every tonne as sand", () => {
    expect(
      cStarProppant(
        { source, wells: [leg, { ...leg, proppantT: '0.875' }] },
        '2023-09-03',
        '2026-11-23',
      ),
    ).toEqual({ proppant: [{ kind: 'sand', tonnes: '4001' }], suspect: false });
  });

  it('uses no partial proppant: a component left out, or a row loaded before F-360', () => {
    expect(
      cStarProppant(
        { source, wells: [leg, { ...leg, proppantT: null, proppantUnknownComponents: 1 }] },
        '2023-09-03',
        '2026-11-23',
      ),
    ).toEqual({ proppant: null, suspect: false, unknown: 'left_out' });
    expect(
      cStarProppant(
        {
          source,
          wells: [{ ...leg, proppantUnknownComponents: null, refracUnknownComponents: null }],
        },
        '2023-09-03',
        '2026-11-23',
      ),
    ).toEqual({ proppant: null, suspect: false, unknown: 'not_recorded' });
    // A row loaded before F-360 with a suspect flag: the load is the reason (F-360-R1-02).
    expect(
      cStarProppant(
        {
          source,
          wells: [
            {
              ...leg,
              suspect: true,
              proppantUnknownComponents: null,
              refracUnknownComponents: null,
            },
          ],
        },
        '2023-09-03',
        '2026-11-23',
      ),
    ).toEqual({ proppant: null, suspect: false, unknown: 'not_recorded' });
    // A re-frac left out does not touch C*, which counts the first completion only.
    expect(
      cStarProppant(
        { source, wells: [{ ...leg, refracProppantT: null, refracUnknownComponents: 2 }] },
        '2023-09-03',
        '2026-11-23',
      ).proppant,
    ).toEqual([{ kind: 'sand', tonnes: '4000.125' }]);
  });

  it('waits until the data is loaded, and for a report a recent well may not have filed yet', () => {
    expect(cStarProppant(null, '2023-09-03', '2026-11-23').proppant).toBeNull();
    expect(
      cStarProppant(
        { source: { ...source, loadedAt: null }, wells: [] },
        '2023-09-03',
        '2026-11-23',
      ).proppant,
    ).toBeNull();
    expect(cStarProppant({ source, wells: [] }, '2026-06-01', '2026-11-23').proppant).toBeNull();
    // Spud over a year ago and no report: no proppant, as the province counts it.
    expect(cStarProppant({ source, wells: [] }, '2024-06-01', '2026-11-23').proppant).toEqual([]);
  });

  it('does not use a report that reads as a reporting error', () => {
    expect(
      cStarProppant({ source, wells: [{ ...leg, suspect: true }] }, '2023-09-03', '2026-11-23'),
    ).toEqual({
      proppant: null,
      suspect: true,
    });
  });

  it('gives a newer well an estimate once its frac data is in', () => {
    const { estimate } = wellRoyalty(
      NEW_WELL,
      [
        answer([
          { month: '2026-06', oil: 150, gas: null, water: null, condensate: null, hours: 720 },
        ]),
      ],
      PRICES,
      { source, wells: [leg] },
      '2026-11-23',
    );
    expect(estimate.months[0]).toMatchObject({
      status: 'estimated',
      framework: 'mrf',
      cStarPhase: 'pre',
      effectivePct: '5',
    });
  });
});

// F-331-R1-03: the history the cost allowance needs is known from the latest leg's first month.
describe('historyFrom', () => {
  const leg = (
    firstMonth: string | null,
    lastMonth: string | null = '2026-08',
  ): ProductionAnswer => ({
    source: { ...SOURCE, firstMonth, lastMonth },
    months: [],
  });
  it('is the latest first month of the legs, and not known when one leg is not', () => {
    expect(historyFrom([])).toBeNull();
    expect(historyFrom([leg('2022-01')])).toBe('2022-01');
    expect(historyFrom([leg('2022-01'), leg('2023-01')])).toBe('2023-01');
    expect(historyFrom([leg('2022-01'), leg(null)])).toBeNull();
    // F-331-R6-01: legs known over months that do not meet.
    expect(historyFrom([leg('2022-01', '2022-06'), leg('2022-07', '2022-12')])).toBeNull();
  });
  it('makes a well spud before a leg was first looked for wait for its whole history', () => {
    const well = wellRoyalty(
      { ...NEW_WELL, spudDate: '2024-01-15' },
      [leg('2022-01'), leg('2024-07')],
      PRICES,
    );
    expect(well.firstLoaded).toBe('2024-07');
  });
});

// F-332-3: which estimated months use a price kept from an earlier load. Made-up prices only.
describe('kept prices', () => {
  const EARLY = '2026-07-02T03:00:00.000Z';
  const LATE = '2026-08-02T03:00:00.000Z';
  const point = (month: string, price: string, keptFrom?: string): PricePoint =>
    keptFrom === undefined ? [month, price, 0] : [month, price, 0, keptFrom];
  const prices = (kept: Partial<Record<string, Record<string, string>>>): PricesAnswer => ({
    load: {
      loadedAt: '2026-09-01T03:00:00.000Z',
      prices: 0,
      firstMonth: '2026-06',
      lastMonth: '2026-07',
      unread: 0,
    },
    sources: ['https://www.alberta.ca/'],
    series: PRICES.series.map((s) => ({
      ...s,
      points: s.points.map((p) => point(p[0], p[1], kept[s.key]?.[p[0]])),
    })),
  });
  const gas = (month: string) => ({
    month,
    oil: null,
    gas: 100,
    water: null,
    condensate: null,
    hours: 744,
  });
  const oil = (month: string) => ({
    month,
    oil: 150,
    gas: null,
    water: null,
    condensate: null,
    hours: 720,
  });
  const frac = {
    source: { name: 'AER', page: 'https://www.aer.ca/', loadedAt: '2026-11-20', sourceDate: null },
    wells: [
      {
        uwi: '00/11-23-030-27W4/0',
        firstFracDate: '2023-10-01',
        lastFracDate: '2023-10-10',
        fracs: 1,
        stages: 30,
        waterM3: '1',
        waterUnknownReports: 0,
        proppantUnknownComponents: 0,
        refracUnknownComponents: 0,
        proppantT: '4000',
        upgradeHintT: '0',
        refracProppantT: '0',
        maxTvdM: null,
        suspect: false,
      },
    ],
  };

  it('counts only a price the month needs, and leaves the figures as they were', () => {
    const plain = wellRoyalty(OLD_WELL, [answer([gas('2026-06')])], PRICES);
    // The oil price kept: a gas well does not use it.
    const oilKept = wellRoyalty(
      OLD_WELL,
      [answer([gas('2026-06')])],
      prices({ oil_light_par: { '2026-06': EARLY } }),
    );
    expect(oilKept.kept).toEqual({ months: [], oldestRead: null, carriesToLaterMonths: false });
    // Its gas reference price kept: counted, the oldest read named, the figures unchanged.
    const gasKept = wellRoyalty(
      OLD_WELL,
      [answer([gas('2026-06')])],
      prices({ gas_reference: { '2026-06': LATE }, methane_isc_par: { '2026-06': EARLY } }),
    );
    expect(gasKept.kept).toEqual({
      months: ['2026-06'],
      oldestRead: EARLY,
      carriesToLaterMonths: false,
    });
    expect(gasKept.estimate).toEqual(plain.estimate);
    expect(gasKept.pricesLoad).toEqual({ loadedAt: '2026-09-01T03:00:00.000Z' });
    expect(plain.pricesLoad).toBeNull();
  });

  it('does not count a blocked month, and keeps a kept price with no readable date', () => {
    const { kept, estimate } = wellRoyalty(
      OLD_WELL,
      // July has no methane par price: blocked.
      [answer([gas('2026-06'), gas('2026-07')])],
      prices({ gas_reference: { '2026-06': 'not a date', '2026-07': EARLY } }),
    );
    expect(estimate.months[1]).toMatchObject({ status: 'blocked' });
    expect(kept).toEqual({ months: ['2026-06'], oldestRead: null, carriesToLaterMonths: false });
  });

  // F-332-3-D1-01: only a price C*'s running total adds up, before a later month, carries forward.
  it('says a kept price can change later rates only through what C* adds up', () => {
    const run = (keptPrices: Partial<Record<string, Record<string, string>>>) =>
      wellRoyalty(
        NEW_WELL,
        [answer([oil('2026-06'), oil('2026-07')])],
        prices(keptPrices),
        frac,
        '2026-11-23',
      );
    const first = run({ oil_light_par: { '2026-06': EARLY } });
    expect(first.estimate.months.map((m) => m.status)).toEqual(['estimated', 'estimated']);
    expect(first.kept).toMatchObject({ months: ['2026-06'], carriesToLaterMonths: true });
    // Kept in the last month only: no month after it.
    expect(run({ oil_light_par: { '2026-07': EARLY } }).kept).toMatchObject({
      months: ['2026-07'],
      carriesToLaterMonths: false,
    });
    // Methane par sets a rate only, never C*'s running total.
    const methane = wellRoyalty(
      NEW_WELL,
      [answer([gas('2026-06'), oil('2026-07')])],
      prices({ methane_isc_par: { '2026-06': EARLY } }),
      frac,
      '2026-11-23',
    );
    expect(methane.estimate.months.map((m) => m.status)).toEqual(['estimated', 'estimated']);
    expect(methane.kept).toMatchObject({ months: ['2026-06'], carriesToLaterMonths: false });
  });

  // F-332-3-R1-01: past C* too, a month valued below 0 can take the running total back under it.
  it('counts a kept value price past C* as carrying to a later month', () => {
    const post = (month: string) => ({
      month,
      status: 'estimated' as const,
      framework: 'mrf' as const,
      cStarPhase: 'post' as const,
      products: [],
      valueCad: '0',
      royaltyCad: '0',
      effectivePct: null,
    });
    const input = (month: string) => ({
      month,
      volumes: { oilM3: null, gasE3m3: '100.000', condensateM3: null },
      hours: 744,
      gasGJ: '3730.000',
      prices: { oilPar: null, methanePar: '1', gasReference: '-1', pentanesPlusPar: null },
    });
    const table = new Map([
      [
        'gas_reference',
        new Map<string, PricePoint>([
          ['2026-06', ['2026-06', '-1', 0, EARLY]],
          ['2026-07', ['2026-07', '1', 0]],
        ]),
      ],
    ]);
    const estimate = {
      version: 'test',
      months: [post('2026-06'), post('2026-07')],
      valueCad: '0',
      royaltyCad: '0',
      effectivePct: null,
    };
    expect(keptPrices([input('2026-06'), input('2026-07')], estimate, table)).toEqual({
      months: ['2026-06'],
      oldestRead: EARLY,
      carriesToLaterMonths: true,
    });
  });
});
