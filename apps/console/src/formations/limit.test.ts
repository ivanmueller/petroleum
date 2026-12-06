// The pool and zone ticks that limit the wells (F-475-5b). Made-up rows only.

import { describe, expect, it } from 'vitest';

import type { WellRow } from '../wells/answer';
import { applyFilters, isEmpty, poolFor } from '../wells/filters';
import type { Ring } from './answer';
import { buildLimit, inRing, limitPasses, withTicks, type FormsLimit } from './limit';
import { poolOptions, zoneWells } from './ticks';
import type { FormationItem } from './useFormations';

const well = (uwi: string, at: [number, number] | null, over: Partial<WellRow> = {}): WellRow => ({
  uwi,
  licenceNumber: `X${uwi}`,
  wellName: null,
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  spudDate: null,
  totalDepthM: null,
  surface: at,
  path: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  fieldName: null,
  poolName: null,
  formation: 'duvernay',
  ...over,
});

// A square, and an L (a concave ring), in degrees.
const SQUARE: Ring = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
  [0, 0],
];
const ELL: Ring = [
  [0, 0],
  [10, 0],
  [10, 4],
  [4, 4],
  [4, 10],
  [0, 10],
  [0, 0],
];

const ready = (...rings: Ring[] | null[]): FormationItem => ({
  phase: 'ready',
  answer: {
    outline: [],
    zones: rings[0] === null ? null : (rings as Ring[]).map((ring) => ({ wells: 1, ring })),
    zonesDate: null,
  },
});

describe('inRing', () => {
  it('is true inside, false outside, and follows a concave ring', () => {
    expect(inRing([5, 5], SQUARE)).toBe(true);
    expect(inRing([11, 5], SQUARE)).toBe(false);
    expect(inRing([-1, -1], SQUARE)).toBe(false);
    expect(inRing([2, 8], ELL)).toBe(true);
    expect(inRing([8, 8], ELL)).toBe(false);
    expect(inRing([8, 2], ELL)).toBe(true);
  });
});

describe('buildLimit', () => {
  const items = { duvernay: ready(SQUARE, ELL) };
  const ticks: FormsLimit = { duvernay: { pools: [1001], zones: [] } };

  it('is nothing while the layer is off, nothing is ticked, or the formation is not on', () => {
    expect(buildLimit(false, ['duvernay'], ticks, items)).toBeNull();
    expect(buildLimit(true, ['duvernay'], {}, items)).toBeNull();
    expect(
      buildLimit(true, ['duvernay'], { duvernay: { pools: [], zones: [] } }, items),
    ).toBeNull();
    expect(buildLimit(true, ['montney'], ticks, items)).toBeNull();
    expect(buildLimit(true, [], ticks, items)).toBeNull();
  });

  it('keeps the ticks of a formation switched off but limits nothing, and again when it is back', () => {
    expect(buildLimit(true, [], ticks, items)).toBeNull();
    expect(buildLimit(true, ['duvernay'], ticks, items)?.parts).toHaveLength(1);
  });

  it('limits by pool, by zone, or by both, and formations are alternatives', () => {
    const inA = well('a', [5, 5], { poolCode: 1001 });
    const inB = well('b', [5, 5], { poolCode: 1002 });
    const outA = well('c', [20, 20], { poolCode: 1001 });
    const montney = well('d', [5, 5], { poolCode: 1001, formation: 'montney' });
    const pool = buildLimit(true, ['duvernay'], ticks, items);
    if (!pool) throw new Error('no limit');
    expect([inA, inB, outA, montney].filter((w) => limitPasses(pool, w)).map((w) => w.uwi)).toEqual(
      ['a', 'c'],
    );
    const zone = buildLimit(true, ['duvernay'], { duvernay: { pools: [], zones: [0] } }, items);
    if (!zone) throw new Error('no limit');
    expect([inA, inB, outA, montney].filter((w) => limitPasses(zone, w)).map((w) => w.uwi)).toEqual(
      ['a', 'b'],
    );
    const both = buildLimit(true, ['duvernay'], { duvernay: { pools: [1001], zones: [0] } }, items);
    if (!both) throw new Error('no limit');
    expect([inA, inB, outA].filter((w) => limitPasses(both, w)).map((w) => w.uwi)).toEqual(['a']);
    // Two formations, each with its own ticks: a well passes any one.
    const two = buildLimit(
      true,
      ['duvernay', 'montney'],
      {
        duvernay: { pools: [1001], zones: [] },
        montney: { pools: [1002], zones: [] },
      },
      items,
    );
    if (!two) throw new Error('no limit');
    const mA = well('m1', [1, 1], { formation: 'montney', poolCode: 1001 });
    const mB = well('m2', [1, 1], { formation: 'montney', poolCode: 1002 });
    expect([inA, inB, mA, mB].filter((w) => limitPasses(two, w)).map((w) => w.uwi)).toEqual([
      'a',
      'm2',
    ]);
  });

  it('a pool code is the formation’s own: a pool ticked under one never limits another’s wells', () => {
    const limit = buildLimit(true, ['duvernay', 'montney'], ticks, items);
    if (!limit) throw new Error('no limit');
    expect(limitPasses(limit, well('m', [1, 1], { formation: 'montney', poolCode: 1001 }))).toBe(
      false,
    );
  });

  it('a well with no pool code, no surface hole or no formation never matches a tick', () => {
    const pool = buildLimit(true, ['duvernay'], ticks, items);
    const zone = buildLimit(true, ['duvernay'], { duvernay: { pools: [], zones: [0] } }, items);
    if (!pool || !zone) throw new Error('no limit');
    expect(limitPasses(pool, well('a', [5, 5], { poolCode: null }))).toBe(false);
    expect(limitPasses(zone, well('b', null))).toBe(false);
    expect(limitPasses(pool, well('c', [5, 5], { poolCode: 1001, formation: null }))).toBe(false);
    const bare = well('d', [5, 5], { poolCode: 1001 });
    delete bare.formation;
    expect(limitPasses(pool, bare)).toBe(false);
  });

  it('fails closed: a zone not held limits to no well, never to more', () => {
    const t: FormsLimit = { duvernay: { pools: [], zones: [0] } };
    const inside = well('a', [5, 5]);
    for (const held of [
      {},
      { duvernay: { phase: 'loading' } as FormationItem },
      { duvernay: { phase: 'failed' } as FormationItem },
      { duvernay: ready(null) },
    ]) {
      const limit = buildLimit(true, ['duvernay'], t, held);
      if (!limit) throw new Error('no limit');
      expect(limitPasses(limit, inside)).toBe(false);
    }
    expect(buildLimit(true, ['duvernay'], t, null)?.parts[0]?.zones).toEqual([]);
    // A tick beyond the list is dropped, so a stale one lets nothing through either.
    const stale = buildLimit(true, ['duvernay'], { duvernay: { pools: [], zones: [5] } }, items);
    if (!stale) throw new Error('no limit');
    expect(limitPasses(stale, inside)).toBe(false);
  });
});

describe('the limit among the filters', () => {
  const wells = [
    well('a', [5, 5], { poolCode: 1001, licensee: 'Demo Oil Ltd.' }),
    well('b', [5, 5], { poolCode: 1002 }),
  ];
  const limit = buildLimit(true, ['duvernay'], { duvernay: { pools: [1001], zones: [] } }, {});

  it('is applied after the person’s filters, by the same function', () => {
    if (!limit) throw new Error('no limit');
    expect(isEmpty(limit)).toBe(false);
    expect(applyFilters([limit], wells).map((w) => w.uwi)).toEqual(['a']);
    expect(
      applyFilters([{ kind: 'operator', values: ['Example Energy Ltd.'] }, limit], wells),
    ).toEqual([]);
  });

  it('counts the other filters’ pools over the limit as it counts them over each other', () => {
    if (!limit) throw new Error('no limit');
    expect(poolFor('operator', [limit], wells).map((w) => w.uwi)).toEqual(['a']);
  });
});

describe('withTicks', () => {
  it('replaces one list, keeps the other, and drops a formation left with none', () => {
    const a = withTicks({}, 'duvernay', { pools: [1] });
    expect(a).toEqual({ duvernay: { pools: [1], zones: [] } });
    const b = withTicks(a, 'duvernay', { zones: [0] });
    expect(b).toEqual({ duvernay: { pools: [1], zones: [0] } });
    const c = withTicks(withTicks(b, 'duvernay', { pools: [] }), 'duvernay', { zones: [] });
    expect(c).toEqual({});
  });
});

describe('what the editor offers', () => {
  const wells = [
    well('a', [5, 5], { poolCode: 1002, poolName: 'Pool B' }),
    well('b', [5, 5], { poolCode: 1001, poolName: 'Pool A' }),
    well('c', [20, 20], { poolCode: 1001, poolName: 'Pool A' }),
    well('d', [5, 5], { poolCode: null }),
    well('e', [5, 5], { poolCode: 1003, formation: 'montney' }),
  ];
  it('lists a formation’s pools by code with their wells, and keeps a ticked one the wells lack', () => {
    expect(poolOptions(wells, 'duvernay', [])).toEqual([
      { code: 1001, name: 'Pool 1001 Pool A', wells: 2 },
      { code: 1002, name: 'Pool 1002 Pool B', wells: 1 },
    ]);
    expect(poolOptions(wells, 'duvernay', [999]).at(0)).toEqual({
      code: 999,
      name: 'Pool 999',
      wells: 0,
    });
  });
  it('counts the wells of the formation in each zone, as ticking it would show', () => {
    const zones = [
      { wells: 400, ring: SQUARE },
      { wells: 400, ring: ELL },
    ];
    const counts = zoneWells(zones, wells, 'duvernay');
    expect(counts).toEqual([3, 0]);
    const tick = buildLimit(
      true,
      ['duvernay'],
      { duvernay: { pools: [], zones: [0] } },
      {
        duvernay: ready(SQUARE, ELL),
      },
    );
    if (!tick) throw new Error('no limit');
    expect(applyFilters([tick], wells)).toHaveLength(counts[0] ?? -1);
  });
});
