// The limit of the wells to a formation, with its pool and zone ticks (F-475-5b, F-484). Made-up rows only.

import { describe, expect, it } from 'vitest';

import type { WellRow } from '../wells/answer';
import { applyFilters, isEmpty, poolFor } from '../wells/filters';
import type { Ring } from './answer';
import {
  buildLimit,
  inOutline,
  inRing,
  limitPasses,
  poolKey,
  withTicks,
  type FormsLimit,
} from './limit';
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
  fieldCode: 7,
  fieldName: null,
  poolName: null,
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

// The outline of the made-up formation: the square, with a hole at its middle.
const HOLE: Ring = [
  [4, 4],
  [4, 6],
  [6, 6],
  [6, 4],
  [4, 4],
];
const OUTLINE = [[SQUARE, HOLE]];
const OTHER = [[ELL]];

const ready = (outline = OUTLINE, ...rings: Ring[] | null[]): FormationItem => ({
  phase: 'ready',
  answer: {
    outline,
    zones: rings[0] === null ? null : (rings as Ring[]).map((ring) => ({ wells: 1, ring })),
    zonesDate: null,
  },
});
const ON = { only: true, pools: [], zones: [] };

describe('inRing and inOutline', () => {
  it('inRing is true inside, false outside, and follows a concave ring', () => {
    expect(inRing([5, 5], SQUARE)).toBe(true);
    expect(inRing([11, 5], SQUARE)).toBe(false);
    expect(inRing([2, 8], ELL)).toBe(true);
    expect(inRing([8, 8], ELL)).toBe(false);
  });
  it('inOutline is inside a polygon and in none of its holes, over several polygons', () => {
    expect(inOutline([2, 2], OUTLINE)).toBe(true);
    expect(inOutline([5, 5], OUTLINE)).toBe(false);
    expect(inOutline([20, 20], OUTLINE)).toBe(false);
    expect(inOutline([2, 8], [[SQUARE], [ELL]])).toBe(true);
    expect(inOutline([2, 2], [])).toBe(false);
    // The answer for a point is kept, and is the same the second time.
    const p: [number, number] = [2, 2];
    expect(inOutline(p, OUTLINE)).toBe(inOutline(p, OUTLINE));
  });
});

describe('buildLimit', () => {
  const items = { duvernay: ready(OUTLINE, SQUARE, ELL) };
  const on: FormsLimit = { duvernay: { ...ON, pools: ['7:1001'] } };

  it('is nothing while the layer is off, the tick is off, or the formation is not on', () => {
    expect(buildLimit(false, ['duvernay'], on, items)).toBeNull();
    expect(buildLimit(true, ['duvernay'], {}, items)).toBeNull();
    expect(
      buildLimit(
        true,
        ['duvernay'],
        { duvernay: { only: false, pools: ['7:1001'], zones: [0] } },
        items,
      ),
    ).toBeNull();
    expect(buildLimit(true, ['montney'], on, items)).toBeNull();
    expect(buildLimit(true, [], on, items)).toBeNull();
  });

  it('keeps the settings of a formation switched off but limits nothing, and again when it is back', () => {
    expect(buildLimit(true, [], on, items)).toBeNull();
    expect(buildLimit(true, ['duvernay'], on, items)?.parts).toHaveLength(1);
  });

  it('the tick alone limits the wells to those inside the outline, hole excluded; no field of the row counts', () => {
    const limit = buildLimit(true, ['duvernay'], { duvernay: ON }, items);
    if (!limit) throw new Error('no limit');
    const inside = well('a', [2, 2], { formation: 'montney' });
    const hole = well('b', [5, 5]);
    const outside = well('c', [20, 20], { formation: 'duvernay' });
    const noSurface = well('d', null);
    expect(
      [inside, hole, outside, noSurface].filter((w) => limitPasses(limit, w)).map((w) => w.uwi),
    ).toEqual(['a']);
  });

  it('refines by pool, by zone, or by both, within the outline', () => {
    const inA = well('a', [2, 2], { poolCode: 1001 });
    const inB = well('b', [2, 2], { poolCode: 1002 });
    const outA = well('c', [20, 20], { poolCode: 1001 });
    const all = [inA, inB, outA];
    const pool = buildLimit(true, ['duvernay'], on, items);
    const zone = buildLimit(true, ['duvernay'], { duvernay: { ...ON, zones: [0] } }, items);
    const both = buildLimit(
      true,
      ['duvernay'],
      { duvernay: { ...ON, pools: ['7:1001'], zones: [0] } },
      items,
    );
    if (!pool || !zone || !both) throw new Error('no limit');
    expect(all.filter((w) => limitPasses(pool, w)).map((w) => w.uwi)).toEqual(['a']);
    expect(all.filter((w) => limitPasses(zone, w)).map((w) => w.uwi)).toEqual(['a', 'b']);
    expect(all.filter((w) => limitPasses(both, w)).map((w) => w.uwi)).toEqual(['a']);
    // A zone's ring alone is not the formation: a well in the zone but outside the outline stays out.
    const inZoneOnly = well('e', [5, 5]);
    expect(limitPasses(zone, inZoneOnly)).toBe(false);
  });

  it('formations are alternatives: a well inside any one that is limited passes', () => {
    const two = buildLimit(
      true,
      ['duvernay', 'montney'],
      { duvernay: ON, montney: ON },
      { duvernay: ready(OUTLINE), montney: ready(OTHER) },
    );
    if (!two) throw new Error('no limit');
    const a = well('a', [2, 2]);
    const m = well('m', [2, 8]);
    const none = well('n', [20, 20]);
    expect([a, m, none].filter((w) => limitPasses(two, w)).map((w) => w.uwi)).toEqual(['a', 'm']);
  });

  it('a well with no pool code or no surface hole never matches a tick', () => {
    const pool = buildLimit(true, ['duvernay'], on, items);
    const zone = buildLimit(true, ['duvernay'], { duvernay: { ...ON, zones: [0] } }, items);
    if (!pool || !zone) throw new Error('no limit');
    expect(limitPasses(pool, well('a', [2, 2], { poolCode: null }))).toBe(false);
    expect(limitPasses(zone, well('b', null))).toBe(false);
  });

  it('fails closed: an outline or a zone not held limits to no well, never to more', () => {
    const t: FormsLimit = { duvernay: { ...ON, zones: [0] } };
    const inside = well('a', [2, 2]);
    for (const held of [
      {},
      { duvernay: { phase: 'loading' } as FormationItem },
      { duvernay: { phase: 'failed' } as FormationItem },
      { duvernay: ready(OUTLINE, ...([null] as null[])) },
    ]) {
      const limit = buildLimit(true, ['duvernay'], t, held);
      if (!limit) throw new Error('no limit');
      expect(limitPasses(limit, inside)).toBe(false);
    }
    const bare = buildLimit(true, ['duvernay'], { duvernay: ON }, {});
    if (!bare) throw new Error('no limit');
    expect(bare.parts[0]?.outline).toBeNull();
    expect(limitPasses(bare, inside)).toBe(false);
    const stale = buildLimit(true, ['duvernay'], { duvernay: { ...ON, zones: [5] } }, items);
    if (!stale) throw new Error('no limit');
    expect(limitPasses(stale, inside)).toBe(false);
  });
});

describe('overlapping outlines and outlines without zones', () => {
  it('a well inside two outlines is of both, so a pool of it is listed under each', () => {
    const w = [well('a', [2, 2], { poolCode: 1001, poolName: 'Pool A' })];
    expect(poolOptions(w, OUTLINE, [])).toHaveLength(1);
    expect(poolOptions(w, [[SQUARE]], [])).toHaveLength(1);
    const both = buildLimit(
      true,
      ['duvernay', 'montney'],
      { duvernay: { ...ON, pools: ['7:1001'] }, montney: { ...ON, pools: ['7:1001'] } },
      { duvernay: ready(OUTLINE), montney: ready([[SQUARE]]) },
    );
    if (!both) throw new Error('no limit');
    expect(applyFilters([both], w)).toHaveLength(1);
  });
  it('a ready outline without zones is enough for an outline-only or a pool-only limit, not for a zone tick', () => {
    const files = { duvernay: ready(OUTLINE, ...([null] as null[])) };
    const w = [well('a', [2, 2], { poolCode: 1001 })];
    const only = buildLimit(true, ['duvernay'], { duvernay: ON }, files);
    const pool = buildLimit(true, ['duvernay'], { duvernay: { ...ON, pools: ['7:1001'] } }, files);
    const zone = buildLimit(true, ['duvernay'], { duvernay: { ...ON, zones: [0] } }, files);
    if (!only || !pool || !zone) throw new Error('no limit');
    expect(applyFilters([only], w)).toHaveLength(1);
    expect(applyFilters([pool], w)).toHaveLength(1);
    expect(applyFilters([zone], w)).toHaveLength(0);
  });
});

describe('the limit among the filters', () => {
  const wells = [
    well('a', [2, 2], { poolCode: 1001, licensee: 'Demo Oil Ltd.' }),
    well('b', [2, 2], { poolCode: 1002 }),
  ];
  const limit = buildLimit(
    true,
    ['duvernay'],
    { duvernay: { ...ON, pools: ['7:1001'] } },
    { duvernay: ready(OUTLINE) },
  );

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
  it('replaces one part, keeps the rest, and drops a formation left with none', () => {
    const a = withTicks({}, 'duvernay', { only: true });
    expect(a).toEqual({ duvernay: { only: true, pools: [], zones: [] } });
    const b = withTicks(withTicks(a, 'duvernay', { pools: ['7:1'] }), 'duvernay', { zones: [0] });
    expect(b).toEqual({ duvernay: { only: true, pools: ['7:1'], zones: [0] } });
    // The tick off keeps the lists ticked; they limit nothing until it is on again.
    expect(withTicks(b, 'duvernay', { only: false }).duvernay).toEqual({
      only: false,
      pools: ['7:1'],
      zones: [0],
    });
    const c = withTicks(
      withTicks(withTicks(b, 'duvernay', { pools: [] }), 'duvernay', { zones: [] }),
      'duvernay',
      { only: false },
    );
    expect(c).toEqual({});
  });
});

describe('what the editor offers', () => {
  const wells = [
    well('a', [2, 2], { poolCode: 1002, poolName: 'Pool B' }),
    well('b', [2, 2], { poolCode: 1001, poolName: 'Pool A' }),
    well('c', [20, 20], { poolCode: 1001, poolName: 'Pool A' }),
    well('d', [2, 2], { poolCode: null }),
    well('e', [5, 5], { poolCode: 1003 }),
  ];
  it('lists the pools of the wells inside the outline by code, and keeps a ticked one the wells lack', () => {
    expect(poolOptions(wells, OUTLINE, [])).toEqual([
      { key: '7:1001', fieldCode: 7, code: 1001, name: 'Pool 1001 Pool A', wells: 1 },
      { key: '7:1002', fieldCode: 7, code: 1002, name: 'Pool 1002 Pool B', wells: 1 },
    ]);
    expect(poolOptions(wells, OUTLINE, ['7:999']).at(0)).toEqual({
      key: '7:999',
      fieldCode: 7,
      code: 999,
      name: 'Pool 999',
      wells: 0,
    });
    expect(poolOptions(wells, null, [])).toEqual([]);
  });
  it('counts the wells inside the outline in each zone, as ticking it would show', () => {
    const zones = [
      { wells: 400, ring: SQUARE },
      { wells: 400, ring: ELL },
    ];
    const counts = zoneWells(zones, wells, OUTLINE);
    expect(counts).toEqual([3, 3]);
    const tick = buildLimit(
      true,
      ['duvernay'],
      { duvernay: { ...ON, zones: [0] } },
      { duvernay: ready(OUTLINE, SQUARE, ELL) },
    );
    if (!tick) throw new Error('no limit');
    expect(applyFilters([tick], wells)).toHaveLength(counts[0] ?? -1);
    expect(zoneWells(zones, wells, null)).toEqual([0, 0]);
  });
});

describe('a pool is a field and a pool code together (F-485)', () => {
  // Two fields use pool code 1001 for different pools; a third well names no field.
  const wells = [
    well('a', [2, 2], {
      fieldCode: 7,
      fieldName: 'Field Seven',
      poolCode: 1001,
      poolName: 'Pool X',
    }),
    well('b', [2, 2], {
      fieldCode: 7,
      fieldName: 'Field Seven',
      poolCode: 1001,
      poolName: 'Pool X',
    }),
    well('c', [2, 2], {
      fieldCode: 8,
      fieldName: 'Field Eight',
      poolCode: 1001,
      poolName: 'Pool Y',
    }),
    well('d', [2, 2], { fieldCode: null, poolCode: 1001, poolName: 'Pool Z' }),
    well('e', [2, 2], { fieldCode: 8, poolCode: null }),
  ];

  it('gives each field its own pool, with its own name and count, told apart by the field', () => {
    expect(poolOptions(wells, OUTLINE, [])).toEqual([
      { key: '7:1001', fieldCode: 7, code: 1001, name: 'Pool 1001 Pool X, Field Seven', wells: 2 },
      { key: '8:1001', fieldCode: 8, code: 1001, name: 'Pool 1001 Pool Y, Field Eight', wells: 1 },
    ]);
  });

  const byUwi = (u: string): WellRow => {
    const w = wells.find((x) => x.uwi === u);
    if (!w) throw new Error('no well');
    return w;
  };

  it('a well with no field code or no pool code has no key and no pool to tick', () => {
    expect(poolKey(byUwi('d'))).toBeNull();
    expect(poolKey(byUwi('e'))).toBeNull();
    expect(poolKey({ fieldCode: 0, poolCode: 0 })).toBe('0:0');
    expect(poolKey({ poolCode: 1001 })).toBeNull();
  });

  it('ticking one field’s pool lets through only that field’s wells', () => {
    const limit = buildLimit(
      true,
      ['duvernay'],
      { duvernay: { ...ON, pools: ['8:1001'] } },
      { duvernay: ready(OUTLINE) },
    );
    if (!limit) throw new Error('no limit');
    expect(wells.filter((w) => limitPasses(limit, w)).map((w) => w.uwi)).toEqual(['c']);
  });

  it('a pool of one field alone is listed by its own label', () => {
    const one = wells.slice(0, 2);
    expect(poolOptions(one, OUTLINE, []).map((p) => p.name)).toEqual(['Pool 1001 Pool X']);
  });
});
