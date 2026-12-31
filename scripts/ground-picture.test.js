// Tests of scripts/ground-picture.js (F-557-5): what a satellite picture shows, on made-up ground.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  grow,
  middles,
  patches,
  readPicture,
  shrink,
  simpler,
  thin,
  traced,
} from './ground-picture.js';

const [W, H, METRES] = [420, 420, 10];
const FOREST = { red: 0.02, green: 0.04, nir: 0.25, swir: 0.1, scl: 4 };
const GRAVEL = { red: 0.2, green: 0.17, nir: 0.26, swir: 0.32, scl: 5 };
const FIELD = { red: 0.14, green: 0.12, nir: 0.22, swir: 0.3, scl: 5 };
const LAKE = { red: 0.02, green: 0.05, nir: 0.01, swir: 0.005, scl: 6 };
const CLOUD = { red: 0.8, green: 0.8, nir: 0.8, swir: 0.5, scl: 9 };

/** Ground all of one kind with boxes [x, y, width, height, kind] laid on it, then read. */
function seen(boxes, { base = FOREST, wells = [], roads = [] } = {}) {
  const bands = Object.fromEntries(
    ['red', 'green', 'nir', 'swir'].map((k) => [k, new Float32Array(W * H).fill(base[k])]),
  );
  const scl = new Uint16Array(W * H).fill(base.scl);
  for (const [x0, y0, bw, bh, kind] of boxes)
    for (let y = y0; y < y0 + bh; y += 1)
      for (let x = x0; x < x0 + bw; x += 1) {
        for (const k of Object.keys(bands)) bands[k][y * W + x] = kind[k];
        scl[y * W + x] = kind.scl;
      }
  return readPicture({ bands, scl, w: W, h: H, metres: METRES, wells, roads });
}
const PAD = [200, 200, 12, 12, GRAVEL];
/** From the pad to the east, 1.2 km. */
const ROAD = [212, 205, 120, 2, GRAVEL];
const km = (line) =>
  (line.slice(1).reduce((n, [x, y], i) => n + Math.hypot(x - line[i][0], y - line[i][1]), 0) *
    METRES) /
  1000;

describe('a satellite picture', () => {
  test('forest alone shows nothing, and all of it was read', () => {
    const { sites, roads, read } = seen([]);
    assert.deepEqual([sites, roads], [[], []]);
    assert.ok(read.every((v) => v === 1));
  });
  test('a cleared site on a road is found, with its size and the wells on it', () => {
    const wells = [
      [203, 204],
      [207, 208],
      [300, 40],
    ];
    const { sites } = seen([PAD, ROAD], { wells });
    assert.equal(sites.length, 1);
    const [site] = sites;
    assert.ok(Math.abs(site.x - 206) < 2 && Math.abs(site.y - 206) < 2);
    assert.ok(Math.abs(site.hectares - 1.44) < 0.3, String(site.hectares));
    assert.equal(site.wells, 2);
    assert.equal(seen([PAD, ROAD]).sites[0].wells, 0, 'no well listed is 0, not a guess');
  });
  test('its road is found when no map has it, and only then', () => {
    const { roads } = seen([PAD, ROAD]);
    const long = roads.reduce((n, line) => n + km(line), 0);
    assert.ok(long > 0.9 && long < 1.4, String(long));
    const onMap = [
      [
        [200, 206],
        [340, 206],
      ],
    ];
    assert.deepEqual(seen([PAD, ROAD], { roads: onMap }).roads, []);
  });
  test('a bare line that reaches no site is not called a road', () => {
    assert.deepEqual(seen([ROAD]).roads, []);
  });
  test('farmland is not read: a ploughed field is bare ground too', () => {
    const { sites, roads, read } = seen([PAD, ROAD], { base: FIELD });
    assert.deepEqual([sites, roads], [[], []]);
    assert.ok(read.every((v) => v === 0));
  });
  test('nothing is read under cloud, or within 80 m of it', () => {
    const { sites, read } = seen([PAD, ROAD, [150, 150, 48, 100, CLOUD]]);
    assert.deepEqual(sites, []);
    assert.equal(read[200 * W + 170], 0);
    assert.equal(read[200 * W + 203], 0);
    assert.equal(read[20 * W + 20], 1);
  });
  test('a speck of cloud is not read, however small, and hides no site', () => {
    const { sites, read } = seen([PAD, ROAD, [150, 150, 3, 3, CLOUD]]);
    assert.equal(sites.length, 1);
    assert.equal(read[151 * W + 151], 0);
    assert.equal(read[151 * W + 160], 1);
  });
  test('a bare bank of a lake is no site unless a well is listed on it', () => {
    const boxes = [PAD, [100, 100, 95, 200, LAKE]];
    assert.deepEqual(seen(boxes).sites, []);
    assert.equal(seen(boxes, { wells: [[206, 206]] }).sites.length, 1);
  });
  test('ground far too large or too small is no site', () => {
    assert.deepEqual(seen([[200, 200, 60, 60, GRAVEL], ROAD]).sites, []);
    assert.deepEqual(seen([[200, 200, 5, 5, GRAVEL]], { wells: [[202, 202]] }).sites, []);
  });
});

describe('its parts', () => {
  test('growing and shrinking undo each other on a plain box', () => {
    const mask = new Uint8Array(30 * 30);
    for (let y = 10; y < 20; y += 1) for (let x = 10; x < 20; x += 1) mask[y * 30 + x] = 1;
    assert.deepEqual(shrink(grow(mask, 30, 30, 1), 30, 30, 1), mask);
  });
  test('patches are told apart, and joined at their corners only when asked', () => {
    const mask = Uint8Array.from([1, 0, 0, 0, 1, 0, 0, 0, 0]);
    assert.equal(patches(mask, 3, 3).list.length - 1, 2);
    assert.equal(patches(mask, 3, 3, true).list.length - 1, 1);
  });
  test('the usual value of a place ignores a few odd pixels', () => {
    const values = new Float32Array(80 * 80).fill(0.5);
    for (let i = 0; i < 80; i += 1) values[40 * 80 + i] = 1;
    assert.ok(Math.abs(middles(values, 80, 80, 0, 1)(40 * 80 + 40) - 0.5) < 0.01);
  });
  test('a thick line is thinned to one, traced from end to end and kept simple', () => {
    const mask = new Uint8Array(40 * 20);
    for (let y = 8; y < 11; y += 1) for (let x = 5; x < 35; x += 1) mask[y * 40 + x] = 1;
    const runs = traced(thin(mask, 40, 20), 40, 20);
    assert.equal(runs.length, 1);
    const line = simpler(runs[0], 1);
    assert.equal(line.length, 2);
    assert.ok(Math.abs(line[0][0] - line[1][0]) > 25);
  });
});
