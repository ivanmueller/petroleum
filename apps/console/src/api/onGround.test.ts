import { expect, it } from 'vitest';

import { parseOnGround, parsePictures } from './onGround';

const [path, breaks] = [[-11500000, 5400000, -11499000, 5400000], [] as number[]];
const ring = [
  [-115, 54],
  [-114.9, 54],
  [-114.9, 54.1],
  [-115, 54],
];
const body = {
  load: { loadedAt: '2026-12-31T16:00:00.000Z', parcels: 1, wellsDate: null },
  squares: [
    { x: 1500, y: 2600, seen: '2026-08-16', read: 0.8 },
    { x: 1501, y: 2600, seen: null, read: 0 },
  ],
  roads: [{ source: 'picture', kind: null, seen: '2026-08-16', path, breaks }],
  truncated: false,
  sites: [{ seen: '2026-08-16', at: [-114.95, 54.05], hectares: 1.8, wells: 0 }],
  reserves: [{ code: 'M1', name: 'MADE-UP RESERVE', nation: 'Made-up Nation', shape: [[ring]] }],
};

it('reads the ground whole, and says when nothing has been loaded', () => {
  const read = parseOnGround(body);
  if (read === null || read === 'none') throw new Error('not read');
  expect(read).toMatchObject({
    wellsDate: null,
    sites: [{ wells: 0 }],
    reserves: [{ shape: [[ring]] }],
  });
  expect(read.roads[0]?.parts[0]).toHaveLength(2);
  expect(parseOnGround({ ...body, load: null })).toBe('none');
});

it.each([
  { ...body, truncated: undefined },
  { ...body, sites: null },
  { ...body, load: { ...body.load, wellsDate: 'soon' } },
  { ...body, squares: [{ x: 1, y: 2, seen: '2026-08-16', read: 1.2 }] },
  { ...body, roads: [{ source: 'guess', kind: null, seen: null, path, breaks }] },
  { ...body, roads: [{ source: 'map', kind: 'river', seen: null, path, breaks }] },
  { ...body, sites: [{ at: [-115, 54], hectares: 1, wells: 0 }] },
  { ...body, sites: [{ seen: '2026-08-16', at: [-115, 54], hectares: 1, wells: null }] },
  { ...body, reserves: [{ name: 'A', nation: 'B', shape: [] }] },
])('refuses an answer out of shape whole (%#)', (wrong) => {
  expect(parseOnGround(wrong)).toBeNull();
});

it('takes a picture only as the letters of a picture', () => {
  expect(
    parsePictures({ squares: [{ x: 1, y: 2, seen: '2026-08-16', jpeg: '/9j/AA==' }] }),
  ).toEqual([{ x: 1, y: 2, jpeg: '/9j/AA==' }]);
  expect(parsePictures({ squares: [{ x: 1, y: 2, jpeg: '"><b>' }] })).toBeNull();
  expect(parsePictures({})).toBeNull();
});
