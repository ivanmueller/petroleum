import { expect, it } from 'vitest';

import type { HeldLand } from '../api/ground';
import { HOLDER_COLOURS, HOLDER_OTHER } from '../styles/tokens';
import { madeUpHeld } from '../test/around';
import { holdersOf, landView, OTHERS } from './landView';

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
  expect(holders.named).toEqual(['Mock A', 'Mock B', 'Mock C', 'Mock D']);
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
