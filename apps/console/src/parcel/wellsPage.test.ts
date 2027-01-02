import { describe, expect, it } from 'vitest';

import type { AroundWells, PlayLine } from '../api/around';
import { madeUpMonths, madeUpWell, madeUpWells } from '../test/around';
import { madeUpParcel } from '../test/landSales';
import { wellsNear, type Line } from './around';
import type { Rights, ZoneRow } from './ground';
import type { WellsState } from './useAround';
import {
  declineAbout,
  declineOf,
  highestOf,
  loadedText,
  latestOf,
  middleFigures,
  monthsOf,
  nearestBox,
  nearestOf,
  noneDrawn,
  shareOfPeak,
  wellsPage,
  type Decline,
  type WellsPage,
} from './wellsPage';

const spread = { middle: 1, low: 1, high: 1 };
const row = (zone: number, extra: Partial<ZoneRow> = {}): ZoneRow => ({
  ...{ zone, name: `Mock ${String(zone)}`, depth: spread, thickness: spread, points: 1 },
  ...{ offered: 'all', holders: [], wells: 0, counted: true },
  ...extra,
});
const over = (rows: ZoneRow[], unread: string[] = []): Rights => ({
  ...{ column: { points: 1, onParcel: true, zones: rows }, rows, unread, holdings: [] },
});
const at = madeUpParcel(5, '2027-01-13', null, null).shape[0]?.[0]?.[0] ?? [0, 0];
const near = { surface: madeUpWell(0).surface };
const DUVERNAY = { ...near, poolCode: 728000, poolName: null };
const VIKING = { ...near, poolName: 'VIKING A' };
const some = (n: number, from: number, extra: object) =>
  Array.from({ length: n }, (_, i) => madeUpWell(from + i, extra));
const stateOf = (
  wells: ReturnType<typeof madeUpWell>[],
  extra: Partial<AroundWells> = {},
): WellsState => {
  const answer = madeUpWells({
    plays: new Map([['duvernay', 'Duvernay']]),
    dates: new Map([['duvernay', '2026-11-04']]),
    wells,
    ...extra,
  });
  return { phase: 'ready', answer, wells: wellsNear(at, answer), production: null, failed: 0 };
};
const pageOf = (state: WellsState, rights: Rights | null, more = {}) =>
  wellsPage({ placed: true, layers: 'ready', state, rights, words: [], ...more });
const none = (page: WellsPage) => {
  if (page.kind !== 'none') throw new Error('zones');
  const lines = (f: typeof page.near) => f && [f.answer, ...f.detail];
  return {
    ...{ name: page.name, figure: lines(page.figure), near: lines(page.near) },
    key: page.key.map((k) => `${k.name}: ${k.count}`),
  };
};
const zones = (page: WellsPage, chosen = 0) => {
  if (page.kind !== 'zones') throw new Error('none');
  const zone = page.zones[chosen];
  if (!zone) throw new Error('no such zone');
  return {
    zones: page.zones.map((z) => `${z.name}: ${z.count}`),
    key: page.keyOf(zone).map((k) => `${k.name}: ${k.count}`),
  };
};
const REST = 'Wells in other zones: Not known';
const open = { wells: null, counted: false };

describe('the zones a parcel’s Wells page compares (F-558-9)', () => {
  const both = [...some(2, 1, DUVERNAY), ...some(3, 11, VIKING)];

  it('takes those offered with a well found, the most wells first, then by depth', () => {
    const rights = over([row(39), row(53), row(68)]);
    expect(zones(pageOf(stateOf(both), rights))).toEqual({
      zones: ['Viking: 3', 'Duvernay: 2'],
      key: ['Oil well: 3', 'Duvernay well, not compared: 2'],
    });
    expect(zones(pageOf(stateOf(both.slice(1, 4)), rights)).zones[0]).toBe('Viking: 2');
    expect(zones(pageOf(stateOf([...both.slice(0, 2), ...both.slice(3)]), rights)).zones).toEqual([
      'Viking: 2',
      'Duvernay: 2',
    ]);
    // One not offered is never compared.
    const without = over([row(39, { offered: 'none' }), row(68)]);
    expect(zones(pageOf(stateOf(both), without)).zones).toEqual(['Duvernay: 2']);
  });

  it('says at least, and not known, where a well may be missing from a count', () => {
    const wells = [
      ...some(2, 1, DUVERNAY),
      madeUpWell(3, { ...DUVERNAY, fluid: 'Shale gas only' }),
      madeUpWell(4, { ...DUVERNAY, fluid: null }),
      madeUpWell(5, near),
    ];
    const rights = over([row(39, open), row(68, { counted: false })]);
    expect(zones(pageOf(stateOf(wells), rights))).toEqual({
      zones: ['Duvernay: At least 4'],
      key: [
        ...['Oil well: At least 2', 'Gas well: At least 1', 'Other well: At least 1'],
        ...['Well whose zone is not settled: 1', REST],
      ],
    });
    // The play loaded whole is all counted; the others are still not known.
    const whole = over([row(39, open), row(68)]);
    expect(zones(pageOf(stateOf(wells.slice(0, 2)), whole)).key).toEqual(['Oil well: 2', REST]);
  });

  it('puts the wells of several other zones together', () => {
    const wells = [...both, madeUpWell(20, { ...near, poolName: 'CARDIUM A' })];
    const rights = over([row(28, open), row(39), row(68)]);
    expect(zones(pageOf(stateOf(wells), rights), 1).key).toEqual([
      'Oil well: 2',
      'Well in another zone, not compared: At least 4',
    ]);
  });

  it('with no well of the zone offered, says why, and what produces nearby all the same', () => {
    const one = over([row(20, { ...open, name: 'Belly River' }), row(68, { offered: 'none' })]);
    expect(none(pageOf(stateOf(some(4, 1, DUVERNAY)), one))).toEqual({
      name: 'What a middle Belly River well makes here',
      figure: ['Not known', 'No Belly River wells are loaded yet'],
      near: ['At least 4', 'All in the Duvernay, which is not offered here'],
      key: ['Duvernay well, not offered here: 4', REST],
    });
    const said = (rows: ZoneRow[], wells: ReturnType<typeof madeUpWell>[], extra = {}) =>
      none(pageOf(stateOf(wells, extra), over(rows)));
    const other = row(68, { offered: 'none' });
    const viking = some(1, 11, VIKING);
    expect(said([row(20, open), row(28, open), other], some(1, 1, DUVERNAY)).figure).toEqual([
      'Not known',
      'No well of the zones offered is loaded within 10 km',
    ]);
    // Loaded whole, and none there.
    expect(said([row(39, { offered: 'none' }), row(68)], viking)).toMatchObject({
      figure: ['Not known', 'No Duvernay well produces within 10 km'],
      near: ['1', 'All in the Viking, which is not offered here'],
    });
    // Loaded whole, but one nearby could be of it.
    expect(said([row(39, open), row(68, open)], [madeUpWell(1, near)])).toMatchObject({
      figure: ['Not known', '1 well nearby has a zone we can’t settle'],
      near: ['At least 1', '1 whose zone is not settled'],
      key: ['Well whose zone is not settled: 1', REST],
    });
    expect(said([other], some(2, 1, DUVERNAY)).figure).toEqual([
      'Not known',
      'No zone here is offered',
    ]);
    // Some of another zone may be in the rectangle loaded.
    expect(said([row(20, open), other], viking, { rectangle: true }).figure?.[1]).toBe(
      'No well of the zones offered is loaded within 10 km',
    );
  });

  it('with no producing well loaded nearby, never says there is none', () => {
    expect(none(pageOf(stateOf([]), over([row(39, open), row(68)])))).toEqual({
      name: 'What a middle well makes here',
      figure: ['Not known', 'No producing well is loaded within 10 km'],
      near: null,
      key: ['Duvernay wells: None loaded', REST],
    });
    const empty = { plays: new Map<string, string>(), dates: new Map<string, string | null>() };
    expect(none(pageOf(stateOf([], empty), over([row(39, open)]))).figure?.[1]).toBe(
      'No wells have been loaded yet',
    );
  });

  it('compares nothing while the notice is not placed, or the ground or the wells not known', () => {
    const wells = some(2, 1, DUVERNAY);
    const unread = over([row(68, { offered: null })], ['SAMPLE FM']);
    expect(none(pageOf(stateOf(wells), unread))).toMatchObject({
      figure: ['–', expect.any(String) as string],
      near: ['2', 'All in the Duvernay'],
      key: ['Duvernay well, not compared: 2'],
    });
    expect(none(pageOf(stateOf(wells), null, { layers: 'loading' })).figure).toEqual(['…']);
    const failed = pageOf(stateOf(wells), null, { layers: 'failed' });
    expect(failed).toMatchObject({ failed: true });
    expect(none(failed)).toMatchObject({
      near: ['At least 2'],
      key: ['Producing well: At least 2'],
    });
    expect(none(pageOf(stateOf(wells), null)).figure?.[0]).toBe('– not known');
    expect(pageOf({ phase: 'failed' }, null)).toMatchObject({ failed: true, near: null });
    expect(none(pageOf({ phase: 'loading' }, null)).figure).toEqual(['…']);
    expect(none(pageOf(stateOf(wells), null, { placed: false })).figure).toEqual([
      '– the parcel has no shape to look around',
    ]);
  });

  it('names the plays loaded, and none where wells of any zone are', () => {
    const answer = (extra: Partial<AroundWells>) => loadedText(madeUpWells(extra));
    expect(answer({})).toBe('Only the Demo’s wells are loaded so far.');
    const two = {
      plays: new Map([
        ['a', 'Mock A'],
        ['b', 'Mock B'],
        ['c', 'Mock C'],
      ]),
      dates: new Map([
        ['a', null],
        ['b', null],
      ]),
    };
    expect(answer(two)).toBe('Only the wells of the Mock A and Mock B are loaded so far.');
    expect(answer({ rectangle: true })).toBe('');
  });
});

const lines = (...all: (number | null)[][]): Line[] =>
  all.map((rates, i) => ({ uwi: String(i), rates }));
const decline = (found: Line[], extra: Partial<Decline> = {}): Decline => {
  const months = monthsOf(found);
  const known = months.flatMap(({ middle }, i) => (middle === null ? [] : [[i + 1, middle]]));
  const most = Math.max(...known.map(([, m]) => m ?? 0));
  const marks =
    known.length === 0
      ? null
      : { peak: known.find(([, m]) => m === most)?.[0] ?? 0, last: known.at(-1)?.[0] ?? 0 };
  return { type: 'oil', lines: found, months, play: null, left: 0, further: 0, marks, ...extra };
};
/** Three wells alike, falling by one a month from a peak in their second. */
const falling = (n: number) => {
  const rates = Array.from({ length: n }, (_, i) => (i === 0 ? 50 : 101 - i));
  return lines(rates, rates, rates);
};

describe('the middle well, by month on production', () => {
  it('works out each month by itself: one with too few wells is a gap, never an end', () => {
    const gap = monthsOf(lines([1, null, 9], [2, 2, 10], [3, 3, 11]));
    expect(gap.map((m) => m.middle)).toEqual([2, null, 10]);
    expect(gap[1]).toEqual({ wells: 2, middle: null, high: 3, low: 2 });
    expect(monthsOf([])).toEqual([]);
    expect(monthsOf(lines([5]))[0]).toEqual({ wells: 1, middle: null, high: 5, low: 5 });
  });

  it('finds the highest rate of more well-months than a call takes as arguments', () => {
    const many = Array.from({ length: 1500 }, (_, w) =>
      Array.from({ length: 100 }, (_, m) => (m === 3 ? null : w + m)),
    );
    expect(highestOf(many)).toBe(1598);
    expect(highestOf([[null]])).toBe(0);
    expect(highestOf([])).toBe(0);
  });

  it('gives P10 as the high case from ten wells on, and the best and the weakest under that', () => {
    const wells = (n: number) => lines(...Array.from({ length: n }, (_, i) => [(i + 1) * 10]));
    expect(monthsOf(wells(9))[0]).toEqual({ wells: 9, middle: 50, high: 90, low: 10 });
    const ten = monthsOf(wells(10))[0];
    expect(ten?.wells).toBe(10);
    expect(ten?.middle).toBe(55);
    expect(ten?.high).toBeCloseTo(91);
    expect(ten?.low).toBeCloseTo(19);
  });

  it('reads the wells of one kind, its highest month past a gap, and how many are not drawn', () => {
    const near = wellsNear(
      at,
      madeUpWells({
        wells: [...some(4, 1, DUVERNAY), madeUpWell(9, { ...DUVERNAY, fluid: 'Shale gas only' })],
      }),
    );
    const month = (rates: readonly (number | null)[]) =>
      // 31, 30 and 31 days.
      madeUpMonths(
        '2026-08',
        rates.map((r, i) => (r === null ? null : r * ([31, 30, 31][i] ?? 0))),
      );
    const production = new Map(
      near.map((w, i) => [
        w.uwi,
        month([[10, null, 90], [20, 20, 100], [30, 30, 110], [], []][i] ?? []),
      ]),
    );
    const found = declineOf(near, production, 'oil', null);
    expect(found.months.map((m) => m.middle)).toEqual([20, null, 100]);
    expect(found).toMatchObject({ left: 1, marks: { peak: 3, last: 3 } });
    expect(declineOf(near, production, 'gas', null)).toMatchObject({
      ...{ lines: [], months: [], marks: null, left: 1 },
    });
  });

  const said = (found: Decline) =>
    middleFigures('Duvernay', found).map((f) => [f.name, f.answer, ...f.detail].join(' | '));
  const play = (n: number): PlayLine => ({
    ...{ wells: 900, left: 1200 },
    months: Array.from({ length: n }, () => ({ wells: 9, middle: 84.94 })),
  });

  it('says its peak, a year and the last month, each with its share of the peak', () => {
    const PEAK = 'What a middle Duvernay oil well makes at its peak | 100.0 | In its second month';
    expect(said(decline(falling(49), { play: play(49) }))).toEqual([
      `${PEAK}. Across all the Duvernay, 84.9`,
      'After a year | 90.0 | About nine tenths of its peak',
      'After 4 years | 53.0 | About half its peak',
    ]);
    const names = (n: number) =>
      middleFigures('Duvernay', decline(falling(n))).map((f) => f.name.replace(/^What.*/, 'Peak'));
    expect(names(34)).toEqual(['Peak', 'After a year', 'After 34 months']);
    expect(names(24)[2]).toBe('After 2 years');
    expect(names(25)[2]).toBe('After 2 years');
    expect(names(26)[2]).toBe('After 26 months');
    for (const n of [12, 13]) expect(names(n)).toEqual(['Peak', 'After a year']);
    expect(names(2)).toEqual(['Peak', 'After a year']);
    expect(said(decline(falling(8)))).toEqual([
      PEAK,
      'After a year | Not known | Fewer than 3 wells are known in month 12',
      'After 8 months | 94.0 | About nine tenths of its peak',
    ]);
    // The play's month is not there: nothing is said of it.
    expect(said(decline(falling(8), { play: play(1) }))[0]).toBe(PEAK);
  });

  it('a month 12 with too few wells does not hide the month after it', () => {
    const rates = Array.from({ length: 13 }, (_, i) => (i === 1 ? 100 : 50));
    const without = rates.map((r, i) => (i === 11 ? null : r));
    expect(said(decline(lines(rates, rates, without))).slice(1)).toEqual([
      'After a year | Not known | Fewer than 3 wells are known in month 12',
      'After 13 months | 50.0 | About half its peak',
    ]);
  });

  it('a late peak is named by its month, and not said twice', () => {
    const rising = Array.from({ length: 14 }, (_, i) => i + 1);
    expect(said(decline(lines(rising, rising, rising)))).toEqual([
      'What a middle Duvernay oil well makes at its peak | 14.0 | In month 14',
      'After a year | 12.0 | About nine tenths of its peak',
    ]);
    const year = rising.slice(0, 12);
    expect(said(decline(lines(year, year, year)))).toEqual([
      'What a middle Duvernay oil well makes at its peak | 12.0 | In its twelfth month',
    ]);
  });

  it('is not known under three wells', () => {
    expect(said(decline(falling(9).slice(1)))).toEqual([
      'What a middle Duvernay oil well makes at its peak | Not known | Fewer than 3 such wells are known from their start',
    ]);
    expect(said(decline(lines([1], [null, 1], [null, null, 1])))[0]).toMatch(
      /Not known \| Fewer than 3 wells are known in any month$/,
    );
  });

  it('says a share of the peak in the board’s words', () => {
    const words = [0.486, 0.5, 0.36, 0.164, 0.33, 0.24, 0.21, 0.12, 0.05, 1].map(shareOfPeak);
    expect(words).toEqual([
      ...['About half its peak', 'About half its peak', 'About two fifths of its peak'],
      ...['About a sixth of its peak', 'About a third of its peak', 'About a quarter of its peak'],
      ...['About a fifth of its peak', 'About an eighth of its peak'],
      ...['Less than a tenth of its peak', 'About the same as its peak'],
    ]);
  });

  it('says which wells were too far to be read, apart from those with no start', () => {
    const none = (left: number, further: number) =>
      noneDrawn({ ...decline([]), left, further, type: 'gas' });
    expect(none(1, 0)).toBe(
      'None of the 1 gas well here can be drawn: when they started, or what they made, is not in the months loaded.',
    );
    expect(none(2, 3)).toMatch(
      /^None of the 2 gas wells .* 3 more are not read: only the closest 24/,
    );
    expect(none(0, 3)).toMatch(/^The gas wells here are not read: only the closest 24 wells/);
    const text = declineAbout('Duvernay', decline(falling(3), { further: 6 }), new Map());
    expect(text).toContain('6 more are not read: only the closest 24');
    expect(text).not.toContain('not drawn');
  });

  it('never says every well in Alberta: which are in the dashed line, and how many are not', () => {
    const production = new Map([['a', madeUpMonths('2026-08', [1])]]);
    const text = declineAbout(
      'Duvernay',
      decline(falling(3), { play: play(3), left: 3 }),
      production,
    );
    expect(text).toBe(
      'The middle of the 3 Duvernay oil wells here (P50). P10 is the high case, P90 the low. 3 more are not drawn: when they started, or what they made, is not in the months loaded. The dashed line is the middle of the 900 Duvernay oil wells in Alberta that produce now and whose start is in the months loaded; 1,200 more are left out. The late months are of wells that still produce. Production to Oct 2026.',
    );
    expect(declineAbout('Duvernay', decline(falling(3).slice(2), { left: 1 }), new Map())).toBe(
      '1 Duvernay oil well here, too few for a middle. 1 more is not drawn: when it started, or what it made, is not in the months loaded. The late months are of wells that still produce.',
    );
  });
});

describe('the closest wells in the table and its box', () => {
  const nearestIn = (page: WellsPage, chosen = 0) =>
    nearestOf(page, page.kind === 'zones' ? (page.zones[chosen] ?? null) : null);

  it('are the zone’s compared, else what was found, and then never said to be a guide', () => {
    const offered = over([row(39), row(68, { counted: false })]);
    const both = stateOf([...some(3, 1, DUVERNAY), ...some(2, 11, VIKING), madeUpWell(20, near)]);
    expect(nearestIn(pageOf(both, offered))).toMatchObject({
      ...{ name: 'Duvernay', whole: false, unsettled: 1, note: null },
    });
    const other = over([row(20, { ...open, name: 'Belly River' }), row(68, { offered: 'none' })]);
    const note = (state: WellsState, rights: Rights | null) =>
      nearestIn(pageOf(state, rights))?.note;
    expect(note(stateOf(some(2, 1, DUVERNAY)), other)).toMatch(
      /^The Duvernay is not offered here, so these wells are not a guide/,
    );
    // What the notice offers is not settled: nothing is said to be not offered.
    expect(note(stateOf(some(2, 1, DUVERNAY)), over([row(68)], ['MOCK FM']))).toMatch(
      /^Which zones/,
    );
    // Of two zones: the table is of none.
    const mixed = nearestIn(pageOf(both, over([row(20, { ...open, name: 'Belly River' })])));
    expect(mixed).toMatchObject({ name: null, unsettled: 0 });
    expect(mixed?.wells).toHaveLength(6);
    expect(nearestIn(pageOf(stateOf([]), offered))).toBeNull();
  });

  const boxOf = (dates: (string | null)[]) => {
    const state = stateOf([...some(3, 1, DUVERNAY), madeUpWell(20, near)], {
      dates: new Map(dates.map((d, i) => [`list${String(i)}`, d])),
    });
    const nearest = nearestIn(pageOf(state, over([row(68)])));
    if (!nearest) throw new Error('none');
    return nearestBox(at, state, nearest, { phase: 'ready', answer: new Map() });
  };

  it('counts down to the zone’s, and says which were left out', () => {
    const box = boxOf(['2026-11-04']);
    expect(box?.steps.map((x) => `${x.name}: ${x.value}`)).toEqual([
      'Wells loaded within 10 km: 4',
      'Of them listed as producing: 4',
      'Their zone not settled, left out: 1',
      'Of those in the Duvernay: 3',
    ]);
    expect(box?.list).toHaveLength(3);
  });

  it('names every day its lists are of, and one with no given date', () => {
    const under = (dates: (string | null)[]) => boxOf(dates)?.under.replace(/\s/g, ' ');
    expect(under(['2026-11-04', '2026-12-01', '2026-11-04'])).toBe(
      'Counted from the well list of Nov 4, 2026 and Dec 1, 2026',
    );
    expect(under(['2026-11-04', null])).toBe(
      'Counted from the well list of Nov 4, 2026 and no given date',
    );
    expect(under([null])).toBe('Counted from the well list of no given date');
  });

  it('has each well’s zone in its box where they are not of one', () => {
    // One of the Duvernay, which is not offered, and one whose pool's name spans several zones.
    const state = stateOf([
      ...some(1, 1, DUVERNAY),
      madeUpWell(11, { ...near, poolName: 'COMMINGLED POOL 001' }),
    ]);
    const nearest = nearestIn(
      pageOf(state, over([row(68, { offered: 'none', name: 'Duvernay' })])),
    );
    if (!nearest) throw new Error('none');
    const box = nearestBox(at, state, nearest, { phase: 'loading' });
    expect(box?.title).toBe('Producing wells within 10 km');
    expect(box?.head.map((h) => h.name)).toContain('Zone');
    expect(box?.list.map((r) => r[2])).toEqual(['Duvernay', '– not settled']);
  });

  it('a rate older than the newest month is dated, and one not had is never zero', () => {
    const state = stateOf(some(1, 1, DUVERNAY));
    const [well] = state.phase === 'ready' ? state.wells : [];
    if (!well) throw new Error('no well');
    const made = (first: string) => ({
      phase: 'ready' as const,
      answer: new Map([[well.uwi, madeUpMonths(first, [310])]]),
    });
    const text = (...of: Parameters<typeof latestOf>) => latestOf(...of).text.replace(/\s/g, ' ');
    expect(latestOf(well, made('2026-10'), '2026-10').known).toBe(true);
    expect(text(well, made('2026-10'), '2026-10')).toBe('10.0 m³/d');
    expect(text(well, made('2022-02'), '2026-10')).toBe('– last Feb 2022');
    expect(text(well, { phase: 'failed' }, null)).toBe('– not loaded');
    // One not asked for is not read, whatever became of the others (F-569-5b-R1-02).
    for (const phase of ['loading', 'failed'] as const)
      expect(text(well, { phase }, null, new Set(['another']))).toBe('– not read');
    expect(text(well, { phase: 'failed' }, null, new Set([well.uwi]))).toBe('– not loaded');
    expect(text({ ...well, type: null }, made('2026-10'), '2026-10')).toBe('– not known');
  });
});
