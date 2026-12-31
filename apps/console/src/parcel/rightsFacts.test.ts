import { describe, expect, it } from 'vitest';

import { madeUpHeld, madeUpWell, madeUpWells } from '../test/around';
import { madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import type { Holding, Rights, ZoneRow } from './ground';
import { zoneWellsBox } from './overviewBoxes';
import { clausesOf, heldFact, wellsFact, zonesFact } from './rightsFacts';
import type { WellsState } from './useAround';

const spread = { middle: 1, low: 1, high: 1 };
const row = (zone: number, extra: Partial<ZoneRow> = {}): ZoneRow => ({
  ...{ zone, name: `Mock ${String(zone)}`, depth: spread, thickness: spread },
  ...{ offered: 'all', holders: [], wells: 0, counted: true },
  ...extra,
});
const over = (rows: ZoneRow[], unread: string[] = []): Rights => ({
  ...{ column: { points: 1, onParcel: true, zones: rows }, rows, unread, holdings: [] },
});
const ready = { layers: 'ready', held: 'ready' } as const;
const [agreement] = madeUpHeld([0, 0]).agreements;
if (!agreement) throw new Error('none');
const holding = (holder: string | null, zones: number[] | null): Holding => ({
  ...{ agreement: { ...agreement, holder }, company: holder ?? '– not given', share: 1 },
  reach: zones && new Map(zones.map((z) => [z, 'all'])),
});
const at = madeUpParcel(5, '2027-01-13', null, null).shape[0]?.[0]?.[0] ?? [0, 0];
const stateOf = (
  wells: ReturnType<typeof madeUpWell>[],
): Extract<WellsState, { phase: 'ready' }> => {
  const answer = madeUpWells({ wells });
  return { phase: 'ready', answer, wells: wellsNear(at, answer), production: new Map(), failed: 0 };
};

describe('the figures over Rights and geology', () => {
  it('counts the zones offered, and says which are only in part', () => {
    const fact = (rows: ZoneRow[]) => {
      const { answer, detail } = zonesFact(true, 'ready', over(rows));
      return [answer, ...detail];
    };
    const [all, part, none] = [row(39), row(53, { offered: 'part' }), row(68, { offered: 'none' })];
    expect(fact([all, part, none])).toEqual(['2 of 3', 'The Mock 53 only in part']);
    expect(fact([all, row(50), none])).toEqual(['2 of 3', 'Each of them whole']);
    expect(fact([all, none])).toEqual(['1 of 2', 'All of it']);
    expect(fact([part, row(50, { offered: 'part' })])[1]).toBe('Each of them only in part');
    expect(fact([none])).toEqual(['0 of 1', 'No zone here is offered']);
  });

  it('a figure not known opens with a dash or waits, for each reason', () => {
    const answers = (
      placed: boolean,
      layers: 'loading' | 'failed' | 'ready',
      rights: Rights | null,
    ) => [
      zonesFact(placed, layers, rights).answer,
      wellsFact(placed, layers, stateOf([]), rights).answer,
      heldFact(placed, { layers, held: 'ready' }, [holding('A', [39])], rights).answer,
    ];
    const no = '– the parcel has no shape to look around';
    expect(answers(false, 'ready', null)).toEqual([no, no, no]);
    expect(answers(true, 'loading', null)).toEqual(['…', '…', '…']);
    const failed = '– could not be loaded';
    expect(answers(true, 'failed', null)).toEqual([failed, failed, '– not settled']);
    const unread = over([row(39, { offered: null })], ['SAMPLE FM']);
    expect(answers(true, 'ready', unread)).toEqual(Array(3).fill('– not settled'));
    expect(wellsFact(true, 'ready', { phase: 'failed' }, over([row(39)])).answer).toBe(failed);
    expect(heldFact(true, { ...ready, held: 'failed' }, null, null).answer).toBe(failed);
    expect(heldFact(true, ready, null, over([row(39)])).answer).toBe('– not known');
  });

  it('says nobody only when every agreement over the land was read', () => {
    const rights = over([row(39), row(50), row(68, { offered: 'none' })]);
    const fact = (...holdings: Holding[]) => {
      const { answer, detail } = heldFact(true, ready, holdings, rights);
      return [answer, ...detail];
    };
    expect(fact()).toEqual(['Nobody listed', 'At any depth on this land']);
    expect(fact(holding('A', [68]))).toEqual(['Nobody listed', 'In any of the 2']);
    expect(fact(holding('A', [39]))).toEqual(['A', 'In 1 of the 2']);
    expect(fact(holding('A', [39]), holding('B', [50]))).toEqual(['2 companies', 'In 2 of the 2']);
    expect(fact(holding('A', [68]), holding('B', null))).toEqual([
      '– not settled',
      '1 agreement here whose zones could not be read',
    ]);
    expect(fact(holding(null, [39]))).toEqual(['Holder not given', 'In 1 of the 2']);
    expect(fact(holding('A', [39]), holding(null, [39]), holding('C', null))).toEqual([
      ...['A', 'In 1 of the 2', '1 agreement more with no holder given'],
      '1 agreement here whose zones could not be read',
    ]);
  });

  it('says none, or how many, only where every well is counted', () => {
    const fact = (...rows: ZoneRow[]) => {
      const { answer, detail } = wellsFact(true, 'ready', stateOf([]), over(rows));
      return [answer, ...detail];
    };
    const open = { wells: null, counted: false };
    expect(fact(row(39))).toEqual(['None producing', 'Within 10 km']);
    expect(fact(row(39), row(50, open))[0]).toBe('– not known');
    expect(fact(row(39, { wells: 2 }), row(68, { wells: 5 }))).toEqual([
      '7 producing',
      'Within 10 km. Duvernay 5, Viking 2',
    ]);
    expect(fact(row(39, { wells: 2 }), row(50, open))[0]).toBe('At least 2 producing');
  });

  it('counts a well by where it starts, with no month needed, and leaves out one of no known zone', () => {
    const far: [number, number] = [at[0] + 0.3, at[1]];
    const wells = [
      madeUpWell(1, { poolName: 'VIKING A' }),
      // It starts nearby and ends far away; the next one the other way round.
      madeUpWell(2, { poolName: 'VIKING A', path: [at, far] }),
      madeUpWell(3, { poolName: 'VIKING A', surface: far, path: [far, at] }),
      madeUpWell(4),
    ];
    const rows = [row(39, { wells: 2, counted: false })];
    const box = zoneWellsBox(stateOf(wells), over(rows), rows, true);
    expect(box?.steps).toEqual([
      { name: 'Producing wells within 10 km', value: '3' },
      { name: 'Their zone not settled, left out', value: '1' },
      { name: 'Viking 2', value: '2' },
    ]);
    expect(box?.note).toMatch(/^There may be more/);
    expect(box?.list.map((r) => [r[2], r[4]])).toEqual([
      ['Viking', '– could not be loaded'],
      ['Viking', '– could not be loaded'],
    ]);
  });

  it('writes the notice’s clauses whole, over its line breaks', () => {
    const PNG = 'PETROLEUM AND NATURAL GAS';
    expect(
      clausesOf([`${PNG} FROM SURFACE; TO BASEMENT; EXCEPTING ${PNG} IN THE DEMO FM(D3)`]),
    ).toEqual([
      'Petroleum and natural gas from surface to basement; excepting petroleum and natural gas in the Demo Fm(D3)',
    ]);
  });
});
