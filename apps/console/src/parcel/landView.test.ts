import { describe, expect, it } from 'vitest';

import type { HeldLand } from '../api/ground';
import { HOLDER_COLOURS, HOLDER_OTHER, HOLDER_OWN } from '../styles/tokens';
import { madeUpHeld } from '../test/around';
import { cornersOf, holdersOf, landView, OTHERS, zoneKey } from './landView';

// Made-up land about a made-up parcel of 0.02 by 0.01 degrees.
const [X, Y] = [-115, 54];
const box = { west: X, south: Y, east: X + 0.02, north: Y + 0.01 };
const PNG = 'PETROLEUM AND NATURAL GAS';
const lease = (id: string, holder: string | null, x: number, zone: string, w = 0.02) => {
  const [a, b] = [X + x, Y];
  return {
    ...{ id, number: id, holder, ends: null, zone: `${PNG} ${zone}` },
    shape: [
      [
        [
          [a, b],
          [a + w, b],
          [a + w, b + 0.01],
          [a, b + 0.01],
          [a, b],
        ],
      ],
    ] as HeldLand['agreements'][0]['shape'],
  };
};
const held = (...agreements: HeldLand['agreements']) => madeUpHeld([X, Y], { agreements });
const ALL = 'FROM SURFACE TO BASEMENT';
const DUVERNAY = 68;

it('gives the four with most of the land near a colour, kept whatever zone is asked', () => {
  const land = held(
    ...['A', 'A', 'A', 'B', 'B', 'C', 'C', 'D', 'D', 'E'].map((c, i) =>
      lease(
        `${c}${String(i)}`,
        `MOCK ${c} LTD.`,
        0.02 * (i - 5),
        i === 0 ? 'IN THE LEDUC FM(D9)' : ALL,
      ),
    ),
    // Many leases, but far off.
    ...[1, 2, 3, 4].map((i) => lease(`F${String(i)}`, 'MOCK F LTD.', 0.12 + i * 0.02, ALL)),
  );
  const holders = holdersOf(box, land);
  expect(holders.named.map((n) => n.name)).toEqual(['Mock A', 'Mock B', 'Mock C', 'Mock D']);
  const any = landView(holders, null, [X, Y]);
  expect(any.key.map((k) => [k.name, k.colour, k.leases])).toEqual([
    ['Mock A', HOLDER_COLOURS[0], 3],
    ['Mock B', HOLDER_COLOURS[1], 2],
    ['Mock C', HOLDER_COLOURS[2], 2],
    ['Mock D', HOLDER_COLOURS[3], 2],
    [OTHERS, HOLDER_OTHER, 5],
  ]);
  const zone = landView(holders, DUVERNAY, [X, Y]);
  expect(zone.key[0]).toEqual({ name: 'Mock A', colour: HOLDER_COLOURS[0], leases: 2 });
  // A name once in a stretch of land, not on each lease.
  expect(any.names.filter((n) => n.text === 'Mock A').length).toBeLessThan(3);
});

it('draws a second company on the same land in stripes, and the same company by its edge', () => {
  const holders = holdersOf(
    box,
    held(
      lease('1', 'MOCK A LTD.', 0.02, ALL, 0.04),
      lease('2', 'MOCK B LTD.', 0.02, ALL),
      lease('3', 'MOCK A LTD.', 0.04, ALL),
      // Beside it: only the edge is shared.
      lease('4', 'MOCK B LTD.', 0.06, ALL),
    ),
  );
  const { leases, stripes } = landView(holders, null, [X, Y]);
  expect(leases.map((l) => [l.lease.agreement.id, l.fill])).toEqual([
    ['1', 'whole'],
    ['2', 'stripes'],
    ['3', 'none'],
    ['4', 'whole'],
  ]);
  expect(stripes).toBe(true);
});

it('counts the leases whose rights it cannot read, and never draws them as in a zone', () => {
  const holders = holdersOf(
    box,
    held(lease('1', null, 0.02, ALL), lease('2', 'MOCK B LTD.', 0.04, 'IN THE NOWHERE-DEMO FM')),
  );
  const zone = landView(holders, DUVERNAY, [X, Y]);
  expect(zone.leases.map((l) => l.lease.agreement.id)).toEqual(['1']);
  expect(zone.unread).toBe(1);
  // No holder given is no company: grey, and no name.
  expect([zone.leases[0]?.colour, zone.names]).toEqual([HOLDER_OTHER, []]);
  expect(landView(holders, null, [X, Y]).unread).toBe(0);
});

describe('what is under the map of one zone (F-558-7)', () => {
  const near = { west: X - 0.03, south: Y - 0.02, east: X + 0.05, north: Y + 0.03 };
  const wide = { west: X - 1, south: Y - 1, east: X + 1, north: Y + 1 };
  const keyOf = (land: HeldLand, view = near, over: string[] = []) => {
    const holders = holdersOf(box, land);
    const drawn = landView(holders, DUVERNAY, [X, Y], new Set(over));
    return { drawn, key: zoneKey(holders, drawn, land, cornersOf(view), wide) };
  };
  const rows = (key: ReturnType<typeof keyOf>['key']) => key.rows.map((r) => [r.name, r.leases]);

  it('counts the leases in view, the most first, and sets the parcel’s own apart in grey', () => {
    const land = held(
      lease('1', 'MOCK A LTD.', 0, ALL),
      lease('2', 'MOCK A LTD.', 0.1, ALL),
      lease('3', 'MOCK A LTD.', 0.12, ALL),
      lease('4', 'MOCK B LTD.', -0.02, ALL),
      lease('5', 'MOCK C LTD.', 0.02, ALL, 0.01),
      lease('6', 'MOCK C LTD.', 0.03, ALL, 0.01),
      lease('7', null, 0.04, ALL, 0.005),
    );
    const { drawn, key } = keyOf(land, near, ['1']);
    expect(rows(key)).toEqual([
      ['Mock C', 2],
      ['Mock B', 1],
      ['Holder not given', 1],
    ]);
    expect(drawn.leases.find((l) => l.own)).toMatchObject({ colour: HOLDER_OWN, fill: 'whole' });
    // The view goes to the others: the colours stay.
    const far = keyOf(land, { ...near, west: X + 0.09, east: X + 0.15 });
    expect(rows(far.key)).toEqual([['Mock A', 2]]);
    expect(far.key.rows[0]?.colour).toBe(
      drawn.leases.find((l) => l.lease.agreement.id === '2')?.colour,
    );
  });

  it('counts none whose land is not in view: a view in a hole, or between two tracts', () => {
    const square = (x: number, y: number, w: number) => [
      [x, y],
      [x + w, y],
      [x + w, y + w],
      [x, y + w],
      [x, y],
    ];
    const shaped = (shape: unknown) => ({
      ...lease('1', 'MOCK A LTD.', 0, ALL),
      shape: shape as HeldLand['agreements'][0]['shape'],
    });
    const view = { west: X + 0.04, south: Y + 0.04, east: X + 0.05, north: Y + 0.05 };
    const holed = shaped([[square(X, Y, 0.1), square(X + 0.03, Y + 0.03, 0.04)]]);
    const apart = shaped([[square(X, Y, 0.02)], [square(X + 0.08, Y + 0.08, 0.02)]]);
    const filled = shaped([[square(X, Y, 0.1)]]);
    expect(keyOf(held(holed), view).key.rows).toEqual([]);
    expect(keyOf(held(apart), view).key.rows).toEqual([]);
    expect(rows(keyOf(held(filled), view).key)).toEqual([['Mock A', 1]]);
  });

  it('says when a blank view does not mean nobody', () => {
    expect(keyOf(held()).key).toEqual({ rows: [], stripes: false, unread: 0, loaded: true });
    const land = held(lease('1', 'MOCK A LTD.', 0, 'IN THE NOWHERE-DEMO FM'));
    expect(keyOf(land).key).toMatchObject({ rows: [], unread: 1 });
    expect(keyOf({ ...held(), truncated: true }).key.loaded).toBe(false);
    expect(keyOf(held(), { ...near, east: -100 }).key.loaded).toBe(false);
    expect(keyOf({ ...held(), area: null }).key.loaded).toBe(false);
    // Loaded there, but never asked for.
    const beyond = { ...near, west: X + 1.1, east: X + 1.2 };
    expect(held().area).toMatchObject({ east: -109 });
    expect(keyOf(held(), beyond).key.loaded).toBe(false);
  });

  it('counts by the screen’s own corners once the map is turned', () => {
    const land = held(lease('1', 'MOCK A LTD.', 0.036, ALL, 0.004));
    const holders = holdersOf(box, land);
    const drawn = landView(holders, DUVERNAY, [X, Y]);
    const turned: [number, number][] = [
      [X, Y + 0.03],
      [X + 0.02, Y],
      [X + 0.04, Y + 0.03],
      [X + 0.02, Y + 0.06],
    ];
    // In the box about the screen, and beside the screen.
    expect(zoneKey(holders, drawn, land, turned, wide).rows).toEqual([]);
    const straight = cornersOf({ west: X, south: Y, east: X + 0.04, north: Y + 0.06 });
    expect(zoneKey(holders, drawn, land, straight, wide).rows).toHaveLength(1);
  });

  it('keeps two companies apart whose names shorten alike', () => {
    const { drawn, key } = keyOf(
      held(lease('1', 'MOCK A LTD.', 0.02, ALL), lease('2', 'MOCK A INC.', 0.02, ALL)),
    );
    expect(new Set(key.rows.map((r) => r.name))).toEqual(new Set(['MOCK A LTD.', 'MOCK A INC.']));
    expect(new Set(key.rows.map((r) => r.colour)).size).toBe(2);
    expect(drawn.leases.map((l) => l.fill)).toEqual(['whole', 'stripes']);
  });

  it('reads the rights on the zones under the parcel, one kept undivided too', () => {
    const land = held(lease('1', 'MOCK A LTD.', 0, ALL));
    const undivided = 8;
    expect(landView(holdersOf(box, land), undivided, [X, Y]).leases).toEqual([]);
    const present = holdersOf(box, land, new Set([undivided, DUVERNAY]));
    expect(landView(present, undivided, [X, Y]).leases).toHaveLength(1);
  });
});
