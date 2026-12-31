#!/usr/bin/env node
// Loads the ground around the parcels on offer into the oil and gas database (F-557-5): the
// province's mapped roads, the First Nations reserves of all of Alberta, and, read from a satellite
// picture (Sentinel-2, 10 metres a pixel), the cleared sites and the roads no map has, with the
// picture itself. Run by .github/workflows/load-ground.yml, "Load roads and well pads".
//
//   node --experimental-strip-types scripts/load-ground.js plan <parcels.csv> <dir>
//   node --experimental-strip-types scripts/load-ground.js fetch <dir>
//   node --experimental-strip-types scripts/load-ground.js read <dir> <wells.csv>
//   node --experimental-strip-types scripts/load-ground.js sql <dir> <wells-day> > load.sql
//
// `plan` takes each parcel's box ("west,south,east,north" a line) and lists the squares of the map
// within GROUND_KM of one. `fetch` asks the province for the roads there and for every reserve, one
// request at a time. `read` finds for each block of squares the latest clear summer picture (no
// cloud, no smoke), reads it (scripts/ground-picture.js) and cuts it into squares; it needs GDAL's
// gdalwarp and gdal_translate. <wells.csv> is every surface hole of the AER's ST37 list as
// "longitude,latitude,licence". `sql` replaces the whole copy in one transaction.
//
// A province's answer that is cut short or cannot be read, or a square with no picture file, stops the
// step: nothing is loaded and the last good load stays. A block with no clear picture is loaded
// without one, and says so. The files live only on the runner.

import { Buffer } from 'node:buffer';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { URLSearchParams, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import {
  GROUND_KM,
  PICTURE_ZOOM,
  RESERVES_URL,
  ROADS_URL,
  mappedRoad,
} from '../packages/domain/src/ground.ts';
import { landShape, packLandShape } from '../packages/domain/src/land.ts';
import { encodeParts, partsBounds, thinParts } from '../packages/domain/src/pipelines.ts';
import { readPicture } from './ground-picture.js';
import { beginLoad } from './review-migration-lock.js';

const run = promisify(execFile);
const BUDGET_BYTES = 450 * 1024 * 1024;
const ALBERTA = { west: -120.1, south: 48.9, east: -109.9, north: 60.1 };
/** A block is read at once: this zoom's square, so 2,048 pixels a side, with a margin around it. */
const BLOCK_ZOOM = 10;
const PER_BLOCK = 2 ** (PICTURE_ZOOM - BLOCK_ZOOM);
const SIDE = 256;
const MARGIN = 64;
const WIDE = SIDE * PER_BLOCK + 2 * MARGIN;
const WORLD = 2 * Math.PI * 6378137;
/** Shapes asked for in one answer: the service gives at most 1,000. */
const BATCH = 400;
/** More parcels than any run of sales has had; past it the list handed over is not that. */
const MAX_PARCELS = 3000;

const CATALOGUE = 'https://earth-search.aws.element84.com/v1/search';
const PICTURES = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/';
/** Snow is gone and leaves are out: outside these days bare ground is not told from the rest. */
const SEASON = ['06-10', '09-20'];
/** A clear picture: this little of the block hidden by cloud, and dark ground this dark in blue. */
export const CLEAR = { hidden: 0.02, blue: 0.035 };
/** The least a picture may show to be used at all: the clearest is taken when none is clear. */
const USABLE = { hidden: 0.35, blue: 0.05 };
const BANDS = { blue: 'B02', green: 'B03', red: 'B04', nir: 'B08', swir: 'B11', scl: 'SCL' };

const fail = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};
const readJson = (dir, name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
const lonOf = (x, n) => (x / n) * 360 - 180;
const latOf = (y, n) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
const xOf = (lon, n) => ((lon + 180) / 360) * n;
const yOf = (lat, n) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;

/** The parcels' boxes; null when a line is not a box in Alberta. */
export function parcelBoxes(text) {
  const boxes = text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => line.split(',').map(Number));
  const fine = ([w, s, e, n], length) =>
    length === 4 &&
    w >= ALBERTA.west &&
    e <= ALBERTA.east &&
    s >= ALBERTA.south &&
    n <= ALBERTA.north &&
    w < e &&
    s < n;
  return boxes.every((b) => fine(b, b.length)) ? boxes : null;
}

/** The land within `km` of each parcel, and the picture's squares and blocks that hold it. */
export function planOf(boxes, km = GROUND_KM) {
  const near = boxes.map(([w, s, e, n]) => {
    const up = km / 111.2;
    const over = up / Math.cos((Math.max(Math.abs(s), Math.abs(n)) * Math.PI) / 180);
    return [w - over, s - up, e + over, n + up];
  });
  const n = 2 ** PICTURE_ZOOM;
  const squares = new Set();
  const blocks = new Set();
  for (const [west, south, east, north] of near)
    for (let x = Math.floor(xOf(west, n)); x <= Math.floor(xOf(east, n)); x += 1)
      for (let y = Math.floor(yOf(north, n)); y <= Math.floor(yOf(south, n)); y += 1) {
        squares.add(`${String(x)}/${String(y)}`);
        blocks.add(`${String(Math.floor(x / PER_BLOCK))}/${String(Math.floor(y / PER_BLOCK))}`);
      }
  return { near, squares: [...squares].sort(), blocks: [...blocks].sort() };
}
const pair = (key) => key.split('/').map(Number);
export const blockBox = ([x, y]) => {
  const n = 2 ** BLOCK_ZOOM;
  return { west: lonOf(x, n), east: lonOf(x + 1, n), north: latOf(y, n), south: latOf(y + 1, n) };
};
const touches = (b, [w, s, e, n]) => b.east >= w && b.west <= e && b.north >= s && b.south <= n;

/** Asks a service, up to four times; `valid` says whether the answer is what was asked. */
export async function ask(url, body, valid, headers = {}, wait = sleep) {
  let last;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await wait(4000 * attempt);
    try {
      const signal = globalThis.AbortSignal.timeout(120_000);
      const res = await fetch(url, { method: 'POST', body, headers, signal });
      if (!res.ok) throw new Error(`the service answered ${String(res.status)}`);
      const answer = await res.json();
      if (valid(answer)) return answer;
      throw new Error('the service sent an answer that is not what was asked');
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

/**
 * Every shape of a layer in a box, by its number. The service lists the numbers, and each must then come
 * once: read page by page it repeated a road at a page's edge (2026-12-31: 2,845 counted, 2,846 sent).
 */
export async function everyShape(url, box, fields, send = ask, pause = () => sleep(100)) {
  const listed = await send(
    `${url}/query`,
    new URLSearchParams({
      where: '1=1',
      ...(box && {
        geometry: [box.west, box.south, box.east, box.north].map((v) => v.toFixed(6)).join(','),
        geometryType: 'esriGeometryEnvelope',
        inSR: '4326',
        spatialRel: 'esriSpatialRelIntersects',
      }),
      returnIdsOnly: 'true',
      f: 'json',
    }),
    // A box with nothing in it is answered with no list.
    (a) =>
      a !== null &&
      typeof a === 'object' &&
      !('error' in a) &&
      'objectIds' in a &&
      (a.objectIds === null || a.objectIds.every(Number.isSafeInteger)),
  );
  const ids = [...new Set(listed.objectIds ?? [])];
  const features = new Map();
  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = new Set(ids.slice(i, i + BATCH));
    const answer = await send(
      `${url}/query`,
      new URLSearchParams({
        objectIds: [...batch].join(','),
        outFields: fields,
        returnGeometry: 'true',
        outSR: '4326',
        geometryPrecision: '5',
        f: 'geojson',
      }),
      (a) =>
        Array.isArray(a?.features) &&
        a.features.length === batch.size &&
        a.features.every((f) => batch.has(f?.properties?.OBJECTID)) &&
        new Set(a.features.map((f) => f.properties.OBJECTID)).size === batch.size,
    );
    for (const feature of answer.features) features.set(feature.properties.OBJECTID, feature);
    await pause();
  }
  if (features.size !== ids.length)
    throw new Error(
      `the service listed ${String(ids.length)} shapes and sent ${String(features.size)}`,
    );
  return [...features.values()];
}

/** One piece of a reserve; null when it has no number, name, nation or land that can be read. */
export function reservePiece(feature) {
  const word = (key) => {
    const value = feature.properties?.[key];
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  };
  const [code, name, nation] = ['IRES_CODE', 'IRES_NAME', 'NTN_NAME'].map(word);
  if (!/^[0-9A-Z]{1,12}$/.test(code) || name === '' || name.length > 120) return null;
  if (nation === '' || nation.length > 200) return null;
  const land = landShape(feature.geometry);
  return land && { code, name, nation, shape: land.shape, bounds: land.bounds };
}

async function mainFetch(dir) {
  const plan = readJson(dir, 'plan.json');
  const reserves = (
    await everyShape(RESERVES_URL, null, 'OBJECTID,IRES_CODE,IRES_NAME,NTN_NAME')
  ).map(reservePiece);
  const lost = reserves.filter((r) => r === null).length;
  if (lost > 0 || reserves.length === 0)
    fail(
      `Reserves: ${String(lost)} of ${String(reserves.length)} cannot be read; nothing was written.`,
    );
  writeFileSync(join(dir, 'reserves.json'), JSON.stringify(reserves));
  const roads = new Map();
  let unread = 0;
  for (const key of plan.blocks) {
    const features = await everyShape(
      ROADS_URL,
      blockBox(pair(key)),
      'OBJECTID,FEATURE_TYPE,GEO_DATE',
    );
    for (const feature of features) {
      const id = feature.properties?.OBJECTID;
      const road = mappedRoad(feature);
      if (!Number.isSafeInteger(id) || road === null) unread += 1;
      else if (road !== 'left out') roads.set(id, road);
    }
  }
  if (unread > 0) fail(`Roads: ${String(unread)} cannot be read; nothing was written.`);
  writeFileSync(join(dir, 'roads.json'), JSON.stringify([...roads.values()]));
  console.error(
    `${String(roads.size)} mapped roads, ${String(reserves.length)} pieces of reserve.`,
  );
}

/** The catalogue's pictures of a block by day, whole scenes of one pass together, latest first. */
export function daysOf(items) {
  const days = new Map();
  for (const item of items) {
    const at = item?.properties?.datetime;
    const href = item?.assets?.red?.href;
    if (typeof at !== 'string' || typeof href !== 'string') continue;
    if (!href.startsWith(PICTURES) || !/^[\w/-]+\/B04\.tif$/.test(href.slice(PICTURES.length)))
      continue;
    // Pictures whose values are not yet shifted to reflectance are not read.
    if (item.properties['earthsearch:boa_offset_applied'] !== true) continue;
    const key = `${at.slice(0, 10)} ${String(item.properties.platform ?? '')}`;
    days.set(key, [...(days.get(key) ?? []), href.slice(0, -'B04.tif'.length)]);
  }
  return [...days]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, scenes]) => ({ day: key.slice(0, 10), scenes }));
}

/** How much of a small picture is hidden, and how bright its dark ground is in blue (smoke, haze). */
export function clearness(scl, blue) {
  const hidden = scl.reduce((n, v) => n + ([0, 3, 8, 9, 10].includes(v) ? 1 : 0), 0) / scl.length;
  const seen = Array.from(blue)
    .filter((_, i) => scl[i] !== 0)
    .sort((a, b) => a - b);
  return { hidden, blue: (seen[Math.floor(seen.length / 10)] ?? 10_000) / 10_000 };
}
/** What haze adds to a colour: the value the darkest hundredth of the ground seen stays under. */
export function haze(values, scl) {
  const seen = values.filter((v, i) => v > 0 && ![0, 3, 8, 9, 10].includes(scl[i]));
  return seen.sort()[Math.floor(seen.length / 100)] ?? 0;
}
export const isClear = (c, limit = CLEAR) => c.hidden <= limit.hidden && c.blue <= limit.blue;

const edges = ([x, y], margin) => {
  const size = WORLD / 2 ** BLOCK_ZOOM;
  const more = (margin / (SIDE * PER_BLOCK)) * size;
  const [west, north] = [x * size - WORLD / 2, WORLD / 2 - y * size];
  return [west - more, north - size - more, west + size + more, north + more].map(String);
};
/** One band of one day over a block, as numbers; the scenes of the day laid over each other. */
async function band(name, scenes, block, side, margin, file) {
  const how =
    name === 'scl' ? 'near' : name === 'swir' ? 'bilinear' : side < SIDE ? 'near' : 'cubic';
  const from = scenes.map((base) => `/vsicurl/${base}${BANDS[name]}.tif`);
  for (let attempt = 0; ; attempt += 1) {
    try {
      await run(
        'gdalwarp',
        [
          ...['-q', '-overwrite', '-of', 'ENVI', '-ot', 'UInt16', '-t_srs', 'EPSG:3857', '-r', how],
          ...['-te', ...edges(block, margin), '-ts', String(side), String(side)],
          ...['-srcnodata', '0', '-dstnodata', '0', ...from, file],
        ],
        {
          timeout: 180_000,
          env: { ...process.env, GDAL_HTTP_MAX_RETRY: '3', GDAL_HTTP_RETRY_DELAY: '2' },
        },
      );
      const bytes = readFileSync(file);
      if (bytes.length !== side * side * 2) throw new Error('GDAL wrote no whole picture');
      return new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    } catch (error) {
      if (attempt >= 2) throw error;
      await sleep(3000 * (attempt + 1));
    } finally {
      for (const end of ['', '.aux.xml']) rmSync(`${file}${end}`, { force: true });
      rmSync(file.replace(/\.bin$/, '.hdr'), { force: true });
    }
  }
}

/** The latest clear day, else the clearest one that can be used, else null. */
export async function chooseDay(days, look) {
  let best = null;
  for (const day of days) {
    const seen = await look(day);
    if (isClear(seen)) return { ...day, ...seen };
    if (!isClear(seen, USABLE)) continue;
    if (best === null || seen.hidden + 4 * seen.blue < best.hidden + 4 * best.blue)
      best = { ...day, ...seen };
  }
  return best;
}

async function picturesOf(block, year) {
  const { west, south, east, north } = blockBox(block);
  const answer = await ask(
    CATALOGUE,
    JSON.stringify({
      collections: ['sentinel-2-l2a'],
      bbox: [west, south, east, north],
      datetime: `${String(year)}-${SEASON[0]}T00:00:00Z/${String(year)}-${SEASON[1]}T23:59:59Z`,
      query: { 'eo:cloud_cover': { lt: 60 } },
      limit: 250,
    }),
    (a) => Array.isArray(a?.features),
    { 'content-type': 'application/json' },
  );
  if ((answer.numberMatched ?? 0) > answer.features.length)
    throw new Error('the catalogue sent only part of its list');
  return daysOf(answer.features);
}

/** The parts of a line inside a box, cut where it crosses the edge: a straight road is only its two ends. */
export function clipped(line, [x0, y0, x1, y1]) {
  const out = [];
  let part = [];
  const end = () => {
    if (part.length > 1) out.push(part);
    part = [];
  };
  line.slice(1).forEach(([x, y], i) => {
    const [u, v] = line[i];
    const [dx, dy] = [x - u, y - v];
    let [from, to] = [0, 1];
    for (const [d, room] of [
      [-dx, u - x0],
      [dx, x1 - u],
      [-dy, v - y0],
      [dy, y1 - v],
    ]) {
      if (d === 0 && room < 0) to = -1;
      else if (d < 0) from = Math.max(from, room / d);
      else if (d > 0) to = Math.min(to, room / d);
    }
    if (from >= to) return end();
    if (from > 0) end();
    if (part.length === 0) part.push(from > 0 ? [u + from * dx, v + from * dy] : [u, v]);
    part.push(to < 1 ? [u + to * dx, v + to * dy] : [x, y]);
    if (to < 1) end();
  });
  end();
  return out;
}

async function readBlock(key, { dir, squares, near, wells, roads, years }) {
  const block = pair(key);
  const file = (name) => join(dir, `${key.replace('/', '-')}-${name}.bin`);
  let chosen = null;
  for (const year of years) {
    chosen = await chooseDay(await picturesOf(block, year), async ({ scenes }) => {
      const [scl, blue] = await Promise.all(
        ['scl', 'blue'].map((name) => band(name, scenes, block, 128, 0, file(`look-${name}`))),
      );
      return clearness(scl, blue);
    });
    if (chosen !== null) break;
  }
  const mine = squares.filter((s) => {
    const [x, y] = pair(s);
    return Math.floor(x / PER_BLOCK) === block[0] && Math.floor(y / PER_BLOCK) === block[1];
  });
  if (chosen === null)
    return {
      key,
      day: null,
      squares: mine.map((s) => ({ s, read: 0, jpeg: null })),
      sites: [],
      roads: [],
    };

  const names = Object.keys(BANDS);
  const raw = Object.fromEntries(
    await Promise.all(
      names.map(async (n) => [n, await band(n, chosen.scenes, block, WIDE, MARGIN, file(n))]),
    ),
  );
  const n = 2 ** PICTURE_ZOOM * SIDE;
  const [left, top] = [block[0] * PER_BLOCK * SIDE - MARGIN, block[1] * PER_BLOCK * SIDE - MARGIN];
  const toPixel = ([lon, lat]) => [xOf(lon, n) - left, yOf(lat, n) - top];
  const toPlace = ([x, y]) => [lonOf(x + left, n), latOf(y + top, n)];
  const box = blockBox(block);
  const metres = (WORLD / n) * Math.cos((((box.north + box.south) / 2) * Math.PI) / 180);
  const about = [box.west - 0.03, box.south - 0.02, box.east + 0.03, box.north + 0.02];
  const within = ([lon, lat]) => touches({ west: lon, east: lon, south: lat, north: lat }, about);
  const share = (v) => Float32Array.from(v, (d) => d / 10_000);
  const seen = readPicture({
    bands: {
      red: share(raw.red),
      green: share(raw.green),
      nir: share(raw.nir),
      swir: share(raw.swir),
    },
    scl: raw.scl,
    w: WIDE,
    h: WIDE,
    metres,
    wells: wells.filter(within).map(toPixel),
    roads: roads
      .filter(({ bounds }) => touches(bounds, about))
      .flatMap(({ parts }) => parts.map((part) => part.map(toPixel))),
  });
  const core = ([x, y]) => x >= MARGIN && x < WIDE - MARGIN && y >= MARGIN && y < WIDE - MARGIN;
  const close = ([lon, lat]) =>
    near.some((b) => touches({ west: lon, east: lon, south: lat, north: lat }, b));

  // The picture. Haze lifts the darkest ground, blue the most: each colour is set back to the same
  // dark, so that blocks of different days meet without a seam. The reading above is of the raw values.
  const lift = Object.fromEntries(['red', 'green', 'blue'].map((k) => [k, haze(raw[k], raw.scl)]));
  const tone = (v) => Math.round(255 * Math.min(1, Math.max(0, (v - 20) / 1700)) ** 0.62);
  const pixels = Buffer.alloc(3 * (SIDE * PER_BLOCK) ** 2);
  const whole = SIDE * PER_BLOCK;
  for (let y = 0; y < whole; y += 1)
    for (let x = 0; x < whole; x += 1) {
      const i = (y + MARGIN) * WIDE + x + MARGIN;
      const o = 3 * (y * whole + x);
      pixels[o] = tone(raw.red[i] - lift.red);
      pixels[o + 1] = tone(raw.green[i] - lift.green);
      pixels[o + 2] = tone(raw.blue[i] - lift.blue);
    }
  const ppm = file('rgb').replace(/bin$/, 'ppm');
  writeFileSync(
    ppm,
    Buffer.concat([Buffer.from(`P6\n${String(whole)} ${String(whole)}\n255\n`), pixels]),
  );
  const cutOut = [];
  for (const s of mine) {
    const [x, y] = pair(s);
    const [u, v] = [(x % PER_BLOCK) * SIDE, (y % PER_BLOCK) * SIDE];
    let read = 0;
    for (let j = 0; j < SIDE; j += 1)
      for (let i = 0; i < SIDE; i += 1) read += seen.read[(v + j + MARGIN) * WIDE + u + i + MARGIN];
    const jpeg = join(dir, `${s.replace('/', '-')}.jpg`);
    await run('gdal_translate', [
      ...['-q', '-of', 'JPEG', '-co', 'QUALITY=72', '-srcwin', String(u), String(v)],
      ...[String(SIDE), String(SIDE), ppm, jpeg],
    ]);
    rmSync(`${jpeg}.aux.xml`, { force: true });
    cutOut.push({ s, read: Math.round((read / SIDE ** 2) * 100) / 100, jpeg });
  }
  rmSync(ppm);
  return {
    ...{ key, day: chosen.day, hidden: chosen.hidden, blue: chosen.blue, squares: cutOut },
    sites: seen.sites
      .filter(({ x, y }) => core([x, y]) && close(toPlace([x, y])))
      .map(({ x, y, hectares, wells: count, box: [x0, y0, x1, y1] }) => ({
        ...{ at: toPlace([x, y]), hectares, wells: count },
        box: [...toPlace([x0, y1]), ...toPlace([x1, y0])],
      })),
    roads: seen.roads
      .flatMap((line) => clipped(line, [MARGIN, MARGIN, WIDE - MARGIN, WIDE - MARGIN]))
      .map((line) => line.map(toPlace))
      .filter((line) => near.some((b) => clipped(line, b).length > 0)),
  };
}

async function mainRead(dir, wellsFile) {
  const { blocks, squares, near } = readJson(dir, 'plan.json');
  const roads = readJson(dir, 'roads.json').map((r) => ({ ...r, bounds: partsBounds(r.parts) }));
  const wells = wellPlaces(readFileSync(wellsFile, 'utf8'));
  if (wells === null)
    fail('The list of wells is not in the form the workflow writes; nothing was read.');
  const now = new Date();
  // Until a summer has given clear pictures, the one before stands in.
  const first = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const work = { dir, squares, near, wells, roads, years: [first, first - 1] };
  mkdirSync(join(dir, 'blocks'), { recursive: true });
  const waiting = [...blocks];
  let done = 0;
  const worker = async () => {
    for (let key = waiting.shift(); key !== undefined; key = waiting.shift()) {
      const out = join(dir, 'blocks', `${key.replace('/', '-')}.json`);
      if (!existsSync(out)) {
        const b = await readBlock(key, work);
        writeFileSync(out, JSON.stringify(b));
        done += 1;
        console.error(
          `${String(done)} of ${String(blocks.length)}: ${b.day ?? 'no clear picture'}, ${String(b.sites.length)} sites, ${String(b.roads.length)} roads on no map.`,
        );
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

/** "longitude,latitude,licence" a line, one place for each licence; null when a line is not that. */
export function wellPlaces(text) {
  const places = new Map();
  for (const [i, line] of text.split('\n').entries()) {
    if (line.trim() === '' || (i === 0 && /^"?[A-Za-z]/.test(line))) continue;
    const [x, y, licence] = line.split(',').map((v) => v.replaceAll('"', '').trim());
    const [lon, lat] = [Number(x), Number(y)];
    if (x === '' || y === '' || !licence || !Number.isFinite(lon) || !Number.isFinite(lat))
      return null;
    places.set(licence, [lon, lat]);
  }
  return places.size > 0 ? [...places.values()] : null;
}

const csv = (value) => (value === null ? '' : `"${String(value).replaceAll('"', '""')}"`);
const boxText = ([w, s, e, n]) =>
  `(${e.toFixed(5)},${n.toFixed(5)}),(${w.toFixed(5)},${s.toFixed(5)})`;
const ints = (list) => `{${list.join(',')}}`;

/** Every table's rows as COPY takes them, from what the steps before wrote. */
export function rowsOf({ reserves, roads, near, blocks, jpegOf }) {
  const line = (values) => values.map(csv).join(',');
  const drawnRoad = (source, kind, drawn, parts) => {
    const thinned = thinParts(parts, 6);
    const bounds = partsBounds(thinned);
    if (!bounds) return null;
    const { path, breaks } = encodeParts(thinned);
    const { west, south, east, north } = bounds;
    return line([
      source,
      kind,
      drawn,
      boxText([west, south, east, north]),
      ints(path),
      ints(breaks),
    ]);
  };
  return {
    reserves: reserves.map((r) => {
      const packed = packLandShape(r.shape);
      if (!packed) throw new Error('a reserve has no land that can be kept');
      return line([
        r.code,
        r.name,
        r.nation,
        boxText(r.bounds),
        ints(packed.path),
        ints(packed.rings),
      ]);
    }),
    ground_roads: [
      ...roads
        .filter((r) => near.some((b) => touches(partsBounds(r.parts), b)))
        .map((r) => drawnRoad('map', r.kind, r.drawn, r.parts)),
      ...blocks.flatMap((b) => b.roads.map((part) => drawnRoad('picture', null, b.day, [part]))),
    ].filter((row) => row !== null),
    ground_sites: blocks.flatMap((b) =>
      b.sites.map((s) =>
        line([
          ...[b.day, `(${s.at.map((v) => v.toFixed(5)).join(',')})`],
          ...[boxText(s.box), s.hectares.toFixed(1), s.wells],
        ]),
      ),
    ),
    ground_squares: blocks.flatMap((b) =>
      b.squares.map(({ s, read, jpeg }) =>
        line([
          ...pair(s),
          b.day,
          read,
          jpeg === null ? null : `\\x${jpegOf(jpeg).toString('hex')}`,
        ]),
      ),
    ),
  };
}
const COLUMNS = {
  reserves: 'code, name, nation, bounds, path, rings',
  ground_roads: 'source, kind, seen, bounds, path, breaks',
  ground_sites: 'seen, at, bounds, hectares, wells',
  ground_squares: 'x, y, seen, read_share, picture',
};

function mainSql(dir, wellsDay) {
  const plan = readJson(dir, 'plan.json');
  const blocks = plan.blocks.map((key) =>
    readJson(join(dir, 'blocks'), `${key.replace('/', '-')}.json`),
  );
  const [reserves, roads] = [readJson(dir, 'reserves.json'), readJson(dir, 'roads.json')];
  const rows = rowsOf({ reserves, roads, near: plan.near, blocks, jpegOf: (f) => readFileSync(f) });
  if (rows.ground_squares.length !== plan.squares.length)
    fail('Some squares of the plan were not read; nothing was loaded.');
  const pictures = blocks.reduce((n, b) => n + b.squares.filter((s) => s.jpeg !== null).length, 0);
  // Most of the land must have a picture: a catalogue that answers with nothing is not a load.
  if (pictures < plan.squares.length * 0.8)
    fail(
      `Only ${String(pictures)} of ${String(plan.squares.length)} squares have a picture; nothing was loaded.`,
    );
  const say = (lines) => writeSync(1, `${lines.join('\n')}\n`);
  const tables = Object.keys(COLUMNS);
  say([
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    "select set_config('statement_timeout', '15min', true);",
    // The old copy's files stay on disk until the commit: their size is left out of the guard.
    `select set_config('petro.load_freed', (${tables.map((t) => `pg_total_relation_size('petro.${t}')`).join(' + ')})::text, true);`,
    `truncate ${tables.map((t) => `petro.${t}`).join(', ')} restart identity;`,
  ]);
  for (const table of tables) {
    say([`copy petro.${table} (${COLUMNS[table]}) from stdin with (format csv);`]);
    for (let i = 0; i < rows[table].length; i += 200) say(rows[table].slice(i, i + 200));
    say(['\\.']);
  }
  say([
    `insert into petro.ground_loads (parcels, wells_date) values (${String(plan.near.length)}, ${wellsDay === '-' ? 'null' : `'${wellsDay}'`});`,
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) - current_setting('petro.load_freed')::bigint > ${String(BUDGET_BYTES)} then`,
    "    raise exception 'Size guard: the oil and gas database would pass 450 MB; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
    'commit;',
    `select ${tables.map((t) => `(select count(*) from petro.${t}) as ${t}, pg_size_pretty(pg_total_relation_size('petro.${t}')) as ${t}_size`).join(', ')}, pg_size_pretty(pg_database_size(current_database())) as oil_and_gas_database;`,
  ]);
}

async function main([step, ...rest]) {
  if (step === 'plan' && rest.length === 2) {
    const boxes = parcelBoxes(readFileSync(rest[0], 'utf8'));
    if (!boxes || boxes.length === 0 || boxes.length > MAX_PARCELS)
      fail('No list of parcels on offer in Alberta; nothing was planned.');
    const plan = planOf(boxes);
    writeFileSync(join(rest[1], 'plan.json'), JSON.stringify(plan));
    console.error(
      `${String(boxes.length)} parcels: ${String(plan.squares.length)} squares in ${String(plan.blocks.length)} blocks.`,
    );
  } else if (step === 'fetch' && rest.length === 1) await mainFetch(rest[0]);
  else if (step === 'read' && rest.length === 2) await mainRead(rest[0], rest[1]);
  else if (step === 'sql' && rest.length === 2 && /^(-|\d{4}-\d{2}-\d{2})$/.test(rest[1]))
    mainSql(rest[0], rest[1]);
  else
    fail(
      'usage: load-ground.js plan <parcels.csv> <dir> | fetch <dir> | read <dir> <wells.csv> | sql <dir> <wells-day>',
      2,
    );
}

// Run as a script, not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
