import { describe, expect, it } from 'vitest';

import {
  ForecastSplitError,
  forecastDayIndex,
  inputsAfterDecision,
  reportingDeadline,
  splitAtDecision,
  type DatedWellMonth,
  type ForecastAvailability,
  type ForecastSplitInput,
} from './forecastSplit';
import { waterfloodMonthIndex, type WaterfloodVolume } from './waterflood';

// Made-up wells, sources and dates only (F-534-1): no real well, pool, operator or document.
const known = (m3: number): WaterfloodVolume => ({ thousandths: Math.round(m3 * 1000), why: null });
const SECRET = 'MADE-UP-WELL-ZETA';

const row = (
  well: string,
  month: string,
  availability: ForecastAvailability,
  over: Partial<DatedWellMonth> = {},
): DatedWellMonth => ({
  well,
  month,
  oil: known(100),
  gas: known(5),
  water: known(20),
  injectedWater: known(0),
  hours: null,
  waterBasis: 'including_load_water',
  provisional: false,
  availability,
  ...over,
});

const calendar = {
  source: 'volumetrics',
  monthsAfter: 1,
  day: 25,
  citation: 'Made-up reporting calendar, page 1',
} as const;

const base = (
  rows: DatedWellMonth[],
  over: Partial<ForecastSplitInput> = {},
): ForecastSplitInput => ({
  decisionDate: '2020-04-05',
  rows,
  calendars: [calendar],
  facts: [],
  ...over,
});

const deadline = { basis: 'reporting_deadline', source: 'volumetrics' } as const;

describe('splitAtDecision', () => {
  it('admits a row only when it was available before D, and seals the rest as outcomes', () => {
    const s = splitAtDecision(
      base([
        // February, released in March: an input.
        row('A', '2020-02', { basis: 'first_release', released: '2020-03-20' }),
        // March, first released after D (a late first report): an outcome, not an input.
        row('A', '2020-03', { basis: 'first_release', released: '2020-04-20' }),
        // March, released the day before D: an input.
        row('B', '2020-03', { basis: 'first_release', released: '2020-04-04' }),
        // Released on D itself: not before D, so an outcome.
        row('C', '2020-03', { basis: 'first_release', released: '2020-04-05' }),
        row('A', '2020-05', { basis: 'first_release', released: '2020-06-20' }),
      ]),
    );
    expect(s.primary.map((p) => `${p.row.well} ${p.row.month}`)).toEqual([
      'A 2020-02',
      'B 2020-03',
    ]);
    expect(s.primary.every((p) => p.vintage === 'point_in_time')).toBe(true);
    expect(s.outcomes.production.map((p) => `${p.well} ${p.month}`)).toEqual([
      'A 2020-03',
      'C 2020-03',
      'A 2020-05',
    ]);
    expect(s.counts.notYetAvailable).toBe(2);
    expect(s.cutoffMonth).toBe('2020-03');
  });

  it('reads a reconstructed row on its source’s cited deadline and lists the source', () => {
    // Deadline for 2020-02 is 2020-03-25; for 2020-03 it is 2020-04-25, after D.
    const s = splitAtDecision(base([row('A', '2020-02', deadline), row('A', '2020-03', deadline)]));
    expect(s.primary.map((p) => [p.row.month, p.availableOn, p.vintage])).toEqual([
      ['2020-02', '2020-03-25', 'reconstructed'],
    ]);
    expect(s.reconstructedSources).toEqual(['volumetrics']);
    expect(s.outcomes.production).toHaveLength(1);
  });

  it('computes a deadline on the last day of a month', () => {
    const feb = waterfloodMonthIndex('2020-01') ?? 0;
    const d = reportingDeadline({ ...calendar, day: 'last' }, feb);
    expect(d).toBe(forecastDayIndex('2020-02-29'));
  });

  it('keeps a value whose first version cannot be recovered out of the primary inputs', () => {
    const s = splitAtDecision(
      base([row('A', '2020-01', { basis: 'first_version_unknown', source: 'volumetrics' })]),
    );
    expect(s.primary).toEqual([]);
    expect(s.sensitivityOnly.map((p) => p.vintage)).toEqual(['first_version_unknown']);
    expect(s.counts.sensitivityOnly).toBe(1);
  });

  it('refuses a source with no reporting calendar, and a calendar with no citation', () => {
    expect(() =>
      splitAtDecision(
        base([row('A', '2020-01', { basis: 'reporting_deadline', source: 'other' })]),
      ),
    ).toThrow(/its source has no reporting calendar/);
    expect(() =>
      splitAtDecision(base([], { calendars: [{ ...calendar, citation: ' ' }] })),
    ).toThrow(/no citation/);
    expect(() => splitAtDecision(base([], { calendars: [{ ...calendar, day: 31 }] }))).toThrow(
      /day not 1 to 28/,
    );
    expect(() =>
      splitAtDecision(base([], { calendars: [{ ...calendar, monthsAfter: 0 }] })),
    ).toThrow(/months after/);
  });

  it('refuses a fact or scenario that cites a document dated after D, and allows one of D', () => {
    expect(() =>
      splitAtDecision(
        base([], {
          facts: [{ id: 'scenario: a later approval’s minimum ratio', documentDate: '2020-06-01' }],
        }),
      ),
    ).toThrow(/cites a document dated after D/);
    expect(() =>
      splitAtDecision(base([], { facts: [{ id: 'the application', documentDate: '2020-04-05' }] })),
    ).not.toThrow();
  });

  it('refuses impossible evidence, a second row and a malformed date, naming no identifier', () => {
    const tries: [DatedWellMonth[], Partial<ForecastSplitInput>, RegExp][] = [
      [
        [row(SECRET, '2020-02', { basis: 'first_release', released: '2020-02-15' })],
        {},
        /released before its period ended/,
      ],
      [[row(SECRET, '2020-02', deadline), row(SECRET, '2020-02', deadline)], {}, /a second row/],
      [[row(SECRET, '2020-13', deadline)], {}, /not a month/],
      [
        [row(SECRET, '2020-02', { basis: 'first_release', released: '2020-02-30' })],
        {},
        /release not a day/,
      ],
      [[], { decisionDate: '2020-4-5' }, /not a day/],
    ];
    for (const [rows, over, reason] of tries) {
      let error: unknown;
      try {
        splitAtDecision(base(rows, over));
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ForecastSplitError);
      expect(String(error)).toMatch(reason);
      expect(String(error)).not.toContain(SECRET);
    }
  });

  it('seals injection apart from production, holding only the period, volume and injector', () => {
    const s = splitAtDecision(
      base([
        row(
          'I1',
          '2020-06',
          { basis: 'first_release', released: '2020-07-20' },
          {
            oil: known(0),
            gas: known(0),
            water: known(0),
            injectedWater: known(900),
          },
        ),
      ]),
    );
    expect(s.outcomes.injection).toEqual([
      { well: 'I1', month: '2020-06', injectedWater: known(900) },
    ]);
    expect(Object.keys(s.outcomes.production[0] ?? {})).not.toContain('injectedWater');
  });

  it('gives the same split whatever the order of the rows', () => {
    const rows = [
      row('B', '2020-01', deadline),
      row('A', '2020-02', deadline),
      row('A', '2020-01', deadline),
      row('A', '2020-05', deadline),
    ];
    expect(splitAtDecision(base([...rows].reverse()))).toEqual(splitAtDecision(base(rows)));
  });
});

describe('inputsAfterDecision', () => {
  it('names every sealed row available on or after D, or of D’s month or later', () => {
    const r = { month: '2020-03' };
    expect(
      inputsAfterDecision(
        [
          { row: r, availableOn: '2020-04-04' },
          { row: r, availableOn: '2020-04-05' },
          { row: { month: '2020-04' }, availableOn: '2020-04-01' },
          { row: r, availableOn: 'not a day' },
        ],
        '2020-04-05',
      ),
    ).toEqual([1, 2, 3]);
  });
});
