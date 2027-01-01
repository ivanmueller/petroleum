import { describe, expect, it } from 'vitest';

import type { Rights, ZoneRow } from './ground';
import { wellsFact, zonesFact } from './rightsFacts';
import type { WellsState } from './useAround';
import {
  depthsNamed,
  depthsOf,
  isFold,
  mostWells,
  namedLine,
  thickOf,
  unbroken,
  unreadLine,
  wellsLine,
  zoneList,
} from './zoneList';

const at = (middle: number) => ({ middle, low: middle, high: middle });
/** Zone n lies 100 m down for each zone over it, and is 100 m thick. */
const row = (zone: number, extra: Partial<ZoneRow> = {}): ZoneRow => ({
  ...{ zone, name: `Mock ${String(zone)}`, depth: at(zone * 100), thickness: at(100), points: 1 },
  ...{ offered: 'all', holders: [], wells: 0, counted: true },
  ...extra,
});
const rowsOf = (count: number, extra: Record<number, Partial<ZoneRow>> = {}) =>
  Array.from({ length: count }, (_, i) => row(i + 1, extra[i + 1]));
/** "2" for a zone, "3-5" for a fold. */
const told = (rows: ZoneRow[], opening: number | null = null) =>
  zoneList(rows, opening).map((e) =>
    isFold(e) ? e.rows.map((r) => r.zone).join('-') : String(e.zone),
  );

describe('the short list of zones (F-566)', () => {
  it('folds nothing where six or fewer are offered, however many are not', () => {
    const rows = rowsOf(
      12,
      Object.fromEntries([7, 8, 9, 10, 11, 12].map((n) => [n, { offered: 'none' }])),
    );
    expect(told(rows, 2)).toHaveLength(12);
  });

  it('names the four with the most wells, in the order of their depth, and the one the map opens on', () => {
    const wells = { 2: 3, 4: 9, 5: 1, 8: 3, 9: 3, 10: 3 };
    const rows = rowsOf(
      12,
      Object.fromEntries(Object.entries(wells).map(([n, w]) => [n, { wells: w }])),
    );
    // Of equal ones, the shallower.
    expect(mostWells(rows).map((r) => r.zone)).toEqual([2, 4, 8, 9]);
    expect(told(rows, 4)).toEqual(['1', '2', '3', '4', '5-6-7', '8', '9', '10-11-12']);
    expect(told(rows, 11)).toEqual(['1', '2', '3', '4', '5-6-7', '8', '9', '10', '11', '12']);
    expect(namedLine(rows, 4)).toBe('The 4 zones with the most wells are listed by name.');
    const short = rows.map((r) => (r.zone === 12 ? { ...r, wells: null, counted: false } : r));
    expect(namedLine(short, 4)).toMatch(/^The 4 zones with the most wells found so far are/);
    expect(namedLine(rows, 11)).toMatch(/most wells, and the one the map opens on, are/);
  });

  it('with no wells known, names only the one the map opens on', () => {
    const rows = rowsOf(9).map((r) => ({ ...r, wells: null, counted: false }));
    expect(told(rows, 5)).toEqual(['1-2-3-4', '5', '6-7-8-9']);
    expect(wellsLine(rows)).toBeNull();
    expect(namedLine(rows, 5)).toMatch(/only the one the map opens on/);
  });

  it('never folds away one offered in part, a holder, or a gap', () => {
    const held = [{ name: 'Mock Oil', whole: false }];
    const rows = rowsOf(12, {
      3: { offered: 'part' },
      6: { holders: held },
      7: { holders: held },
      8: { holders: null },
      10: { offered: 'none' },
    });
    expect(told(rows)).toEqual(['1-2', '3', '4-5', '6-7', '8', '9', '10', '11-12']);
  });

  it('gives where they lie, and their own thickness, which a gap adds nothing to', () => {
    const rows = [row(1, { thickness: at(20) }), row(2, { thickness: at(20) })];
    expect(depthsOf(rows)).toEqual({ top: 100, base: 220 });
    expect(thickOf(rows)).toBe(40);
    // One found at other points can start lower than the next.
    expect(depthsOf([row(3, { thickness: at(900) }), row(4)])).toEqual({ top: 300, base: 1200 });
    expect(depthsOf([])).toBeNull();
    // Only zones that fill it are told as one stretch.
    expect(unbroken(rows)).toBe(false);
    expect(unbroken([row(1), row(2)])).toBe(true);
    expect(unbroken([row(1), row(3)])).toBe(false);
    expect(unbroken([row(1), row(2, { offered: 'none' })])).toBe(true);
    // Less than a metre not offered between them is still not offered.
    const thin = [
      row(1, { thickness: at(0.4) }),
      row(2, { depth: at(100.4), thickness: at(0.8), offered: 'none' }),
      row(3, { depth: at(101.2) }),
    ];
    expect(unbroken(thin)).toBe(false);
    expect(unbroken(thin.filter((r) => r.offered !== 'none'))).toBe(false);
    expect(unbroken([row(1), row(2, { offered: 'part' })])).toBe(false);
  });

  it('says none of them has wells only where every one is counted', () => {
    expect(wellsLine(rowsOf(8))).toBe('No well nearby produces from them.');
    expect(wellsLine(rowsOf(8, { 2: { wells: 1 } }))).toBe(
      'Wells nearby produce from 1 of the 8 zones.',
    );
    expect(wellsLine(rowsOf(8, { 2: { wells: 1 }, 3: { counted: false } }))).toMatch(/at least 1/);
  });
});

describe('the words beside it', () => {
  const PNG = 'PETROLEUM AND NATURAL GAS';
  it('takes the depths from the notice alone', () => {
    expect(depthsNamed([`${PNG} BELOW THE BASE OF THE; CARDIUM FM(D3) TO BASEMENT`])).toBe(
      'Everything below the Cardium',
    );
    expect(depthsNamed([`${PNG} BELOW THE TOP OF THE CARDIUM FM TO BASEMENT`])).toBe(
      'Everything below the top of the Cardium',
    );
    // Every zone the model has below it is offered, yet not to the basement.
    expect(
      depthsNamed([`${PNG} BELOW THE BASE OF THE CARDIUM FM TO THE BASE OF THE LEDUC FM`]),
    ).toBe('Below Cardium to Leduc');
    const two = [
      `${PNG} FROM SURFACE TO BASEMENT`,
      `${PNG} BELOW THE BASE OF THE VIKING FM TO BASEMENT`,
    ];
    expect(depthsNamed(two)).toBeNull();
    expect(
      depthsNamed([`${PNG} FROM SURFACE TO BASEMENT EXCEPTING ${PNG} IN THE VIKING FM`]),
    ).toBeNull();
    expect(depthsNamed([])).toBeNull();
  });

  it('says what could not be read, and quotes only the notice’s own words', () => {
    const words = [`${PNG} BELOW THE BASE OF THE; SAMPLE SS TO BASEMENT`];
    expect(unreadLine(words, ['SAMPLE SS'], 24)).toBe(
      'The notice says “Sample Ss”, which we can’t place among the 24 zones here.',
    );
    expect(unreadLine(words, ['another reading'], 24)).toBe(
      'The notice’s words are ones we can’t place among the 24 zones here.',
    );
    expect(unreadLine([], ['no rights given'], 24)).toMatch(/^No rights are given/);
  });

  it('puts them under the figures only where many are offered', () => {
    const over = (rows: ZoneRow[], unread: string[] = []): Rights => ({
      ...{ column: { points: 1, onParcel: true, zones: rows }, rows, unread, holdings: [] },
    });
    const words = [`${PNG} BELOW THE BASE OF THE CARDIUM FM TO BASEMENT`];
    expect(zonesFact(true, 'ready', over(rowsOf(8)), words).detail).toEqual([
      'Everything below the Cardium',
    ]);
    expect(zonesFact(true, 'ready', over(rowsOf(6)), words).detail).toEqual(['Each of them whole']);
    const answer = {
      ...{ plays: new Map(), dates: new Map(), wells: [], truncated: false, rectangle: false },
      area: null,
    } as never;
    const state = {
      phase: 'ready',
      answer,
      wells: [],
      production: new Map(),
      failed: 0,
    } as WellsState;
    const many = rowsOf(8, { 2: { wells: 1 }, 3: { wells: 5 }, 4: { wells: 1 } });
    expect(wellsFact(true, 'ready', state, over(many)).detail).toEqual([
      'Within 10 km. 5 in the Mock 3',
    ]);
    const short = many.map((r) => ({ ...r, counted: false }));
    expect(wellsFact(true, 'ready', state, over(short))).toEqual({
      answer: 'At least 7 producing',
      detail: ['Within 10 km. Mock 3 5, Mock 2 1, Mock 4 1'],
    });
    expect(wellsFact(true, 'ready', state, over(rowsOf(8), ['X']))).toEqual({
      answer: '–',
      detail: ['Not known until the zones are'],
    });
  });
});
