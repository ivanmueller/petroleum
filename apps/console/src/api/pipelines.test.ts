import { expect, it, vi } from 'vitest';

import { aroundFromWorker } from './around';
import { parseLandMap } from './ground';
import { nearPipes, parseSquare } from './pipelines';

// Made-up answers in the Worker's shape.
const box = { west: -115.1, south: 53.9, east: -114.9, north: 54.1 };
const load = {
  loadedAt: '2026-12-19T10:00:00.000Z',
  fileDate: '2026-12-18',
  area: { west: -121, south: 48, east: -109, north: 61 },
  segments: 4,
};
const line = (id: number, status: number, substance: number, lon = -11500000) => [
  ...[id, `X0001-${String(id)}`, status, substance, id === 1 ? 0 : -1, id === 2 ? 0 : 114.3],
  [lon, 5400000, lon + 1000, 5400000],
  [],
];
const body = (extra: object = {}) => ({
  ...{ load, level: 'all', truncated: false },
  companies: [{ code: 'M001', name: 'MOCK LTD.' }],
  statuses: ['Operating', 'Abandoned', null],
  substances: ['Natural Gas', 'Salt Water', null],
  lines: [line(1, 0, 0), line(2, 0, 1), line(3, 1, 0), line(4, 2, 2), line(5, 0, 0, -11600000)],
  ...extra,
});

it('keeps the lines in the box that something could be tied into, by what they carry', () => {
  const square = parseSquare(body());
  if (!square) throw new Error('refused');
  const near = nearPipes([square], box);
  if (near === null || near === 'none') throw new Error('nothing');
  // Abandoned, and out of the box, are left out; a status not given is not said to be abandoned.
  expect(near.lines.map((l) => [l.id, l.carries])).toEqual([
    [1, 'gas'],
    [2, 'water'],
    [4, 'other'],
  ]);
  expect(near.lines.map((l) => [l.status, l.substance, l.mm, l.licensee, l.line])).toEqual([
    ['Operating', 'Natural Gas', 114.3, 'MOCK LTD.', 'X0001-1'],
    // A size of 0 is one not given.
    ['Operating', 'Salt Water', null, null, 'X0001-2'],
    ['unknown', null, 114.3, null, 'X0001-4'],
  ]);
  expect(near.area).toEqual(load.area);
  expect(near.fileDate).toBe('2026-12-18');
  const empty = parseSquare(body({ load: null, lines: [] }));
  expect(empty && nearPipes([empty], box)).toBe('none');
});

it('refuses an answer out of shape, and squares of two loads', () => {
  for (const bad of [
    null,
    body({ lines: [[1, 'X']] }),
    body({ load: { ...load, fileDate: 'yesterday' } }),
    body({ load: { ...load, area: null } }),
    body({ truncated: undefined }),
    body({ companies: [{ name: 1 }] }),
  ])
    expect(parseSquare(bad)).toBeNull();
  const [a, b] = [parseSquare(body()), parseSquare(body({ load: { ...load, segments: 9 } }))];
  expect(a && b && nearPipes([a, b], box)).toBeNull();
});

it('asks for the squares over the box, and gives nothing when one fails', async () => {
  const asked: string[] = [];
  const fetcher = vi.fn((url: string) => {
    asked.push(url);
    return Promise.resolve(new Response(JSON.stringify(body())));
  });
  const token = () => Promise.resolve('t');
  const ask = aroundFromWorker(token, fetcher as unknown as typeof fetch);
  const { signal } = new AbortController();
  expect(await ask.pipes(box, signal)).toMatchObject({ fileDate: '2026-12-18' });
  expect(asked.every((u) => /^\/api\/v1\/petroleum\/pipelines\/10\/\d+\/\d+$/.test(u))).toBe(true);
  expect(asked.length).toBeGreaterThan(0);
  const refusing = () => Promise.resolve(new Response('', { status: 503 }));
  expect(await aroundFromWorker(token, refusing).pipes(box, signal)).toBeNull();
});

it('reads the land that is not the province’s, and says when that is not known', () => {
  const shape = [
    [
      [
        [-115, 54],
        [-114, 54],
        [-114, 55],
        [-115, 54],
      ],
    ],
  ];
  const answer = (loads: string[], freehold: object) => ({
    source: {
      loads: loads.map((layer) => ({ layer, loadedAt: load.loadedAt, area: load.area })),
    },
    agreements: { truncated: false, items: [] },
    freehold,
  });
  const items = [
    { id: '1', nationalPark: null, reserveNumber: null, shape },
    { id: '2', nationalPark: null, reserveNumber: 'M1', shape },
  ];
  const both = ['png_agreements', 'freehold'];
  expect(
    parseLandMap(answer(both, { truncated: false, items }))?.notCrown?.map((f) => f.federal),
  ).toEqual([false, true]);
  // Its load is its own, with its own day.
  const later = answer(both, { truncated: false, items });
  Object.assign(later.source.loads[1] ?? {}, { loadedAt: '2026-12-21T10:00:00.000Z' });
  expect(parseLandMap(later)).toMatchObject({
    loadedAt: load.loadedAt,
    notCrownAt: '2026-12-21T10:00:00.000Z',
  });
  // Not loaded, or cut short: not known, never "none".
  expect(
    parseLandMap(answer(['png_agreements'], { truncated: false, items: [] }))?.notCrown,
  ).toBeNull();
  expect(parseLandMap(answer(both, { truncated: true, items }))?.notCrown).toBeNull();
  expect(parseLandMap(answer(both, { truncated: false, items: [{ id: 1 }] }))).toBeNull();
});
