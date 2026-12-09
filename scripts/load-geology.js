#!/usr/bin/env node
// Loads geology into the oil and gas database (F-287 part 1; read exactly since F-379-7); run by
// .github/workflows/load-geology.yml, "Load geology".
//
// Two sets, both the Alberta Geological Survey's:
//
// 1. Formation tops picked in wells: the picks of the Geological Framework of Alberta, Version 4
//    (its bulk download "Point data.zip": per zone a shapefile of points in Web Mercator, the
//    "_wgs84" files, with its dBase records, index, projection and code page; about 1.26 million
//    picks in 291,000 wells). Only the wells near the wells we hold are kept (KEEP_NEAREST,
//    KEEP_KM), each well as one row with its picks as lists.
//
//      node --experimental-strip-types scripts/load-geology.js picks <zip|dir> <held.csv> <out.json>
//
//    <held.csv> has a line a well we hold: licence, surface longitude, surface latitude, bottom
//    longitude, bottom latitude. <zip|dir> is the Survey's zip (checked whole with `unzip -t`,
//    then read with `unzip -p`, a member at a time, each to its exit) or a folder of its files.
//
// 2. Rock-Eval samples: Digital Dataset 2013-0003 (one tab-delimited text file, 3,472 lines:
//    Tmax, TOC, hydrogen index and the rest, by well or outcrop). The laboratory's standards and
//    its own repeats are left out.
//
//      node --experimental-strip-types scripts/load-geology.js samples <zip|txt> <out.json>
//
// Then, for either:
//
//      node --experimental-strip-types scripts/load-geology.js sql <picks|samples> <out.json> \
//        <source-url> <source-date|-> <grain-bytes> > load.sql
//
// writes the SQL that replaces that set in one transaction, refused below schema version 36 (the
// columns that keep every decimal, F-379-8) or if the database would pass 450 MB.
//
// How a file is read (the standing rule of 2026-12-01, docs/DECISIONS.md): every record is read.
// A record or file that cannot be read refuses the load, named by the Survey's file name and the
// record's or line's number and the reason, never by what it holds. A value that is not given
// (the Survey's -9999, or empty) or cannot be read exactly is unknown, never guessed, and counted.
// Numbers are kept as the decimal text the file gives, never through a binary float; the only
// conversions are stated where they are made (Web Mercator to longitude and latitude, feet to
// metres).

import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';
import { beginLoad } from './review-migration-lock.js';

const BUDGET_BYTES = 450 * 1024 * 1024;
/** For each well we hold, the picked wells kept nearest to its surface or bottom hole. */
export const KEEP_NEAREST = 3;
/** And no farther than this, in kilometres. */
export const KEEP_KM = 5;
/** Fewer picks than this in the Survey's file means it is not the one expected. */
const FEWEST_PICKS = 500_000;
const FEWEST_SAMPLES = 2_000;
/** The schema version whose columns keep every decimal (F-379-8). */
export const GEOLOGY_SCHEMA_VERSION = 36;

export const PICKS_SOURCE =
  'https://aercclrsuatagsgispub01.blob.core.windows.net/arcgis-online/projects/GFA/Bulk_download/Point%20data.zip';
export const SAMPLES_SOURCE = 'https://static.ags.aer.ca/files/document/DIG/DIG_2013_0003.zip';

const UWI = /^[0-9A-Z]{2}\/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]\/[0-9A-Z]$/;
const LICENCE = /^[0-9A-Z]{0,9}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The Survey's mark for a value not given. */
const NOT_GIVEN = '-9999';
/** The pick's source, as stored: 1 the Survey's own, 2 the AER's other picks, 0 unknown. */
const SOURCES = new Map([
  ['Alberta Energy Regulator - Alberta Geological Survey', 1],
  ['Alberta Energy Regulator - other', 2],
  ['unknown', 0],
]);
const SURFACE = /^[0-9]{2}[a-z]?_[A-Za-z0-9_ -]{1,60}$/;

/** A file or record the loader cannot read: the load is refused, nothing is written. */
export class GeologyRefusal extends Error {}
const refuse = (where, why) => {
  throw new GeologyRefusal(`${where}: ${why}; nothing was loaded.`);
};

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

// ---------------------------------------------------------------------------------------------
// Numbers and identifiers

/**
 * A number as the file writes it (1234.56, or a dBase float's 1.23456000000e+03) as exact
 * decimal text (1234.56), worked on the digits, never through a binary float. Null when it is not
 * a number in either form.
 */
export function decimalOf(raw) {
  const m = /^(-?)(\d{1,30})(?:\.(\d{1,30}))?(?:[eE]([+-]?\d{1,2}))?$/.exec(String(raw));
  if (!m) return null;
  const frac = m[3] ?? '';
  let digits = (m[2] + frac).replace(/^0+/, '');
  let exp = Number(m[4] ?? 0) - frac.length;
  if (digits === '') return '0';
  while (exp < 0 && digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    exp += 1;
  }
  let text;
  if (exp >= 0) text = digits + '0'.repeat(exp);
  else if (-exp >= digits.length) text = `0.${'0'.repeat(-exp - digits.length)}${digits}`;
  else text = `${digits.slice(0, exp)}.${digits.slice(exp)}`;
  return m[1] ? `-${text}` : text;
}

/**
 * A number of the Survey's point files. The older layout writes some values as the full expansion
 * of a binary float (812.399999999999977: 16 or more significant digits, more than a double
 * holds); such a value is read as that float's shortest decimal (812.4), the one stated
 * conversion of a number, counted (`counts.floatExpansions`). It is one only when its digits are
 * exactly that float's own, written to as many digits: 812.45000000000001 is not 812.45's (whose
 * expansion is 812.45000000000005), so it is read exactly and differs from 812.45
 * (F-379-7-R2-01). Any other is read exactly.
 */
export function surveyDecimal(raw, counts) {
  const d = decimalOf(raw);
  if (d === null) return null;
  const digits = d.replace(/[-.]/g, '').replace(/^0+/, '').length;
  if (digits < 16 || digits > 100) return d;
  const float = Number(d);
  if (!Number.isFinite(float) || decimalOf(float.toPrecision(digits)) !== d) return d;
  const shortest = decimalOf(String(float));
  if (shortest === null) return d;
  if (counts) counts.floatExpansions += 1;
  return shortest;
}

/** How many decimals an exact decimal text has. */
const decimals = (text) => (text.includes('.') ? text.length - text.indexOf('.') - 1 : 0);

/**
 * A UWI in one of the Survey's forms, exactly as written: its 16 characters (1, the location
 * exception, LSD, section, township, range, W, meridian 4 to 6, 0, the event: 100010503705W500), or
 * Digital Dataset 2013-0003's (102/11-32-017-11W4/00), in the form of petro.st37_wells:
 * 00/01-05-037-05W5/0. Null when it is neither.
 */
export function ourUwi(raw) {
  const text = String(raw);
  let m = /^1([0-9A-Z]{2})(\d{2})(\d{2})(\d{3})(\d{2})W([4-6])0([0-9A-Z])$/.exec(text);
  if (!m) m = /^1([0-9A-Z]{2})\/(\d{2})-(\d{2})-(\d{3})-(\d{2})W([4-6])\/0([0-9A-Z])$/.exec(text);
  if (!m) return null;
  return `${m[1]}/${m[2]}-${m[3]}-${m[4]}-${m[5]}W${m[6]}/${m[7]}`;
}

/**
 * What a picked well's identifier is (F-379-7-D1-07; the owner, 2026-12-09, for an incomplete
 * one): `{ uwi }` for an Alberta well in our form, else `{ left }` naming why it is left out
 * (each counted), else null: it cannot be read, and the load is refused.
 */
export function wellIdentifier(raw) {
  const text = String(raw);
  if (text === '' || text === NOT_GIVEN) return { left: 'noWell' };
  const uwi = ourUwi(text);
  if (uwi) return { uwi };
  const body = '1[0-9A-Z]{2}\\d{9}W';
  // Another province's well, whole: Saskatchewan's mark, or a meridian east of Alberta's.
  if (new RegExp(`^(SK-WI-)?${body}[1-3]0[0-9A-Z]$`).test(text)) return { left: 'otherProvince' };
  // An Alberta well whose event is two characters other than 0 and one: our UWI cannot hold it.
  if (new RegExp(`^${body}[4-6][1-9A-Z][0-9A-Z]$`).test(text)) return { left: 'eventNotOurs' };
  // Written incompletely, but its meridian is east of Alberta's: a well we never hold.
  if (new RegExp(`^${body}[1-3][0-9A-Z]?$`).test(text)) return { left: 'notAlbertaIncomplete' };
  return null;
}

/**
 * A licence number as petro.st37_wells keeps it: seven digits, zero-padded (0152982), from text
 * or from a dBase float holding a whole number of up to seven digits; letters and digits as given.
 * Null when not given or not read (unknown).
 */
export function ourLicence(raw) {
  const text = String(raw);
  if (text === '' || text === NOT_GIVEN) return null;
  if (/^\d{1,7}$/.test(text)) return text.padStart(7, '0');
  if (/^[0-9A-Z]{1,9}$/.test(text)) return text;
  const n = /[eE]/.test(text) ? decimalOf(text) : null;
  if (n !== null && /^\d{1,7}$/.test(n)) return n.padStart(7, '0');
  return null;
}

// ---------------------------------------------------------------------------------------------
// Archives

/** The whole archive checked by `unzip -t` (every member's CRC) before any member is read. */
export function checkArchive(zip) {
  const r = spawnSync('unzip', ['-tqq', zip], { stdio: ['ignore', 'ignore', 'ignore'] });
  if (r.status !== 0) refuse('The archive', 'it failed its check (unzip -t)');
}

function zipNames(zip) {
  const r = spawnSync('unzip', ['-Z1', zip], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) refuse('The archive', 'its members could not be listed');
  return r.stdout.split(/\r?\n/).filter(Boolean);
}

/** A member's bytes as a stream, and its extraction's end: refused unless `unzip` exits 0. */
function zipStream(zip, name) {
  const child = spawn('unzip', ['-p', zip, name], { stdio: ['ignore', 'pipe', 'ignore'] });
  const done = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code, signal) =>
      code === 0 && signal === null
        ? resolve()
        : reject(
            new GeologyRefusal(
              `${basename(name)}: it could not be extracted whole; nothing was loaded.`,
            ),
          ),
    );
  });
  // A rejection is always awaited by the reader; this keeps an early one from going unhandled.
  done.catch(() => undefined);
  return { stream: child.stdout, done };
}

async function readAll({ stream, done }) {
  const parts = [];
  for await (const c of stream) parts.push(c);
  await done;
  return Buffer.concat(parts);
}

// ---------------------------------------------------------------------------------------------
// Point files: framing before pairing (F-379-7-D1-04)

const EARTH_M = 6378137;

/** A Web Mercator point (EPSG:3857, metres) as [longitude, latitude]: the stated conversion. */
export function fromWebMercator(x, y) {
  return [
    (x / EARTH_M) * (180 / Math.PI),
    (2 * Math.atan(Math.exp(y / EARTH_M)) - Math.PI / 2) * (180 / Math.PI),
  ];
}

/** Content length in 16-bit words of each point shape type: Point, PointZ (with M), PointM. */
const POINT_WORDS = new Map([
  [1, 10],
  [11, 18],
  [21, 14],
]);

/**
 * The points of a point shapefile, in record order, as [longitude, latitude], after its framing is
 * checked: the file code and version, the header's length equal to the file's, one shape type,
 * records numbered 1, 2, 3… each of its type's length, ending at the file's end. The Survey's
 * "_wgs84" files are in Web Mercator (their .prj: WGS_1984_Web_Mercator_Auxiliary_Sphere).
 * Throws a reason without a value.
 */
export function shpPoints(buf, mercator) {
  if (buf.length < 100 || buf.readInt32BE(0) !== 9994 || buf.readInt32LE(28) !== 1000)
    throw new Error('it is not a shapefile');
  if (buf.readInt32BE(24) * 2 !== buf.length) throw new Error('its length is not its header’s');
  const type = buf.readInt32LE(32);
  const words = POINT_WORDS.get(type);
  if (!words) throw new Error('its shapes are not points');
  const points = [];
  const starts = [];
  let at = 100;
  while (at < buf.length) {
    if (at + 8 > buf.length) throw new Error(`record ${String(points.length + 1)} is cut short`);
    const n = points.length + 1;
    if (buf.readInt32BE(at) !== n) throw new Error(`record ${String(n)} is out of its order`);
    if (buf.readInt32BE(at + 4) !== words || at + 8 + words * 2 > buf.length)
      throw new Error(`record ${String(n)} is not one point`);
    if (buf.readInt32LE(at + 8) !== type) throw new Error(`record ${String(n)} is not one point`);
    const x = buf.readDoubleLE(at + 12);
    const y = buf.readDoubleLE(at + 20);
    points.push(mercator ? fromWebMercator(x, y) : [x, y]);
    starts.push(at);
    at += 8 + words * 2;
  }
  return { points, starts, words };
}

/** The index (.shx) agrees with the shapefile: its length, and each record's offset and length. */
export function checkShx(buf, shp) {
  if (buf.length < 100 || buf.readInt32BE(0) !== 9994 || buf.readInt32BE(24) * 2 !== buf.length)
    throw new Error('its index is not a shapefile index');
  if ((buf.length - 100) / 8 !== shp.points.length)
    throw new Error('its index counts other records');
  shp.starts.forEach((start, i) => {
    const o = 100 + i * 8;
    if (buf.readInt32BE(o) * 2 !== start || buf.readInt32BE(o + 4) !== shp.words)
      throw new Error(`its index does not point at record ${String(i + 1)}`);
  });
}

/** Whether a .prj is Web Mercator (true) or plain latitude and longitude (false); else throws. */
export function prjIsMercator(prj) {
  if (/Web_Mercator|Mercator_Auxiliary_Sphere/i.test(prj)) return true;
  if (/^\s*GEOGCS\[/i.test(prj)) return false;
  throw new Error('it is in a projection the loader does not read');
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

/** A field's bytes as text: the dBase padding (spaces, NUL) trimmed, then UTF-8 read strictly. */
function fieldText(bytes) {
  let a = 0;
  let b = bytes.length;
  while (a < b && (bytes[a] === 0x20 || bytes[a] === 0)) a += 1;
  while (b > a && (bytes[b - 1] === 0x20 || bytes[b - 1] === 0)) b -= 1;
  return utf8.decode(bytes.subarray(a, b));
}

/**
 * Reads a dBase file as a stream of [record number, { fieldName: text }] (names in lower case,
 * numbers from 0 in file order, as the shapefile's points), a chunk at a time. Its framing is
 * checked: the header ends where it says, the record length is the fields' widths and the flag,
 * every flag is a space or a deletion mark, the records are exactly as many as the header says,
 * then nothing or the end mark (0x1A). A deleted record keeps its number; `stats.deleted` counts
 * them and `stats.records` gives the records in all. Text is UTF-8 (the Survey's code page).
 * Throws a reason without a value.
 */
export async function* dbfRecords(chunks, stats = {}) {
  let buf = Buffer.alloc(0);
  let fields = null;
  let headerLen;
  let recLen = 0;
  let total = 0;
  let index = 0;
  let after = 0;
  stats.deleted = 0;
  for await (const chunk of chunks) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk);
    if (!fields) {
      if (buf.length < 32) continue;
      headerLen = buf.readUInt16LE(8);
      if (headerLen < 65) throw new Error('it is not a dBase file');
      if (buf.length < headerLen) continue;
      total = buf.readUInt32LE(4);
      recLen = buf.readUInt16LE(10);
      fields = [];
      let off = 1;
      let o = 32;
      for (; o + 32 <= headerLen - 1 && buf[o] !== 0x0d; o += 32) {
        const name = buf
          .toString('latin1', o, o + 11)
          .replace(/\0.*$/s, '')
          .toLowerCase();
        const len = buf[o + 16];
        fields.push({ name, off, len });
        off += len;
      }
      if (fields.length === 0 || o !== headerLen - 1 || buf[headerLen - 1] !== 0x0d)
        throw new Error('its header does not end where it says');
      if (off !== recLen) throw new Error('its record length is not its fields’ widths');
      if (new Set(fields.map((f) => f.name)).size !== fields.length)
        throw new Error('a field is named twice');
      stats.fields = fields.map((f) => f.name);
      buf = buf.subarray(headerLen);
    }
    while (index < total && buf.length >= recLen) {
      const flag = buf[0];
      if (flag === 0x2a) stats.deleted += 1;
      else if (flag !== 0x20) throw new Error(`record ${String(index + 1)} has no deletion flag`);
      else {
        const row = {};
        for (const f of fields) {
          try {
            row[f.name] = fieldText(buf.subarray(f.off, f.off + f.len));
          } catch {
            throw new Error(`record ${String(index + 1)} is not UTF-8 text`);
          }
        }
        yield [index, row];
      }
      buf = buf.subarray(recLen);
      index += 1;
    }
    if (index === total) {
      after += buf.length;
      if (after > 1 || (buf.length === 1 && buf[0] !== 0x1a))
        throw new Error('it holds more than its records');
      buf = Buffer.alloc(0);
    }
  }
  if (!fields) throw new Error('it is not a dBase file');
  if (index !== total) throw new Error(`it ends before record ${String(index + 1)}`);
  stats.records = total;
}

// ---------------------------------------------------------------------------------------------
// The picks

/** The two dBase layouts the Survey's point files use, each an exact set of fields. */
const LAYOUTS = [
  {
    fields:
      'data_type,datasource,e_10tm83,el_masl28,geo_name,in_surface,kbel_masl,md_m,n_10tm83,publisher,tvd_m,well_ident,welllicno,zone_base,zone_top,zonebaseno,zonetopno',
    at: {
      type: 'data_type',
      source: 'datasource',
      name: 'geo_name',
      surface: 'in_surface',
      kb: 'kbel_masl',
      tvd: 'tvd_m',
      well: 'well_ident',
      licence: 'welllicno',
      e: 'e_10tm83',
      n: 'n_10tm83',
    },
  },
  {
    fields:
      'data_sourc,data_type,e_10tm83,el_masl28,geological,input_surf,kb_el_masl,md_m,n_10tm83,publisher,tvd_m,well_ident,well_licen',
    at: {
      type: 'data_type',
      source: 'data_sourc',
      name: 'geological',
      surface: 'input_surf',
      kb: 'kb_el_masl',
      tvd: 'tvd_m',
      well: 'well_ident',
      licence: 'well_licen',
      e: 'e_10tm83',
      n: 'n_10tm83',
    },
  },
];

/** The layout of a point file's fields, or null when it is neither of the Survey's. */
export function layoutOf(fieldNames) {
  const key = [...fieldNames].sort().join(',');
  return LAYOUTS.find((l) => l.fields === key)?.at ?? null;
}

/** Records that are not picks in wells, left out and counted; any other type refuses the load. */
const NOT_BOREHOLE = new Set([
  'core',
  'outcrop',
  'quarry',
  'control points',
  'resampled extents',
  'resampled map extents',
]);

// Alberta 10TM (NAD83): transverse Mercator on GRS80, central meridian 115° W, scale 0.9992,
// false easting 500,000 m. The Survey's records give each pick's place in it as well; the point
// file's place must agree with it, which proves the record and the point belong together.
const TM_A = 6378137;
const TM_F = 1 / 298.257222101;
const TM_E2 = TM_F * (2 - TM_F);
const TM_EP2 = TM_E2 / (1 - TM_E2);
/** NAD83 against the Web Mercator file's WGS 84: about 1.3 m in Alberta. 5 m is the tolerance. */
export const PLACE_TOLERANCE_M = 5;

/** Longitude and latitude (degrees) as Alberta 10TM easting and northing (metres). */
export function to10tm(lon, lat) {
  const phi = (lat * Math.PI) / 180;
  const n = TM_A / Math.sqrt(1 - TM_E2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi) ** 2;
  const c = TM_EP2 * Math.cos(phi) ** 2;
  const a = ((lon + 115) * Math.PI * Math.cos(phi)) / 180;
  const e2 = TM_E2;
  const m =
    TM_A *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
  const k0 = 0.9992;
  return [
    500000 +
      k0 *
        n *
        (a +
          ((1 - t + c) * a ** 3) / 6 +
          ((5 - 18 * t + t * t + 72 * c - 58 * TM_EP2) * a ** 5) / 120),
    k0 *
      (m +
        n *
          Math.tan(phi) *
          ((a * a) / 2 +
            ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
            ((61 - 58 * t + t * t + 600 * c - 330 * TM_EP2) * a ** 6) / 720)),
  ];
}

/** Alberta 10TM easting and northing (metres) as longitude and latitude (degrees), within 2 cm. */
export function from10tm(x, y) {
  const k0 = 0.9992;
  const e2 = TM_E2;
  const mu = y / k0 / (TM_A * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const r = Math.sqrt(1 - e2);
  const e1 = (1 - r) / (1 + r);
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const s1 = Math.sin(phi1);
  const c1 = TM_EP2 * Math.cos(phi1) ** 2;
  const t1 = Math.tan(phi1) ** 2;
  const n1 = TM_A / Math.sqrt(1 - e2 * s1 * s1);
  const r1 = (TM_A * (1 - e2)) / (1 - e2 * s1 * s1) ** 1.5;
  const d = (x - 500000) / (n1 * k0);
  const phi =
    phi1 -
    ((n1 * Math.tan(phi1)) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * TM_EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * TM_EP2 - 3 * c1 * c1) * d ** 6) / 720);
  const lam =
    (d -
      ((1 + 2 * t1 + c1) * d ** 3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * TM_EP2 + 24 * t1 * t1) * d ** 5) / 120) /
    Math.cos(phi1);
  return [-115 + (lam * 180) / Math.PI, (phi * 180) / Math.PI];
}

const inAlberta = (p) =>
  Array.isArray(p) &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) &&
  p[0] >= -121 &&
  p[0] <= -109 &&
  p[1] >= 48 &&
  p[1] <= 61;

/**
 * Gathers the picks of every file. A pick is the well and the name and surface it marks. Every
 * record of a pick must agree (its depth, source and place exactly); one that does not makes the
 * pick unknown, whatever came first or after (F-379-7-D1-06, F-379-7-D2-03). A well's KB and
 * licence are the one value its records give; values that disagree are unknown (D1-05, D2-04).
 * `finish()` gives the wells with the picks that stand, the place of each the average of theirs.
 */
export function newPickReader() {
  const wells = new Map();
  const counts = {
    records: 0,
    deleted: 0,
    picks: 0,
    notBorehole: 0,
    noWell: 0,
    otherProvince: 0,
    eventNotOurs: 0,
    notAlbertaIncomplete: 0,
    depthNotGiven: 0,
    kbUnknown: 0,
    licenceUnknown: 0,
    disagreeing: 0,
    floatExpansions: 0,
    kbDisagree: 0,
    kbOutOfColumn: 0,
    licenceDisagree: 0,
    wellsWithoutPicks: 0,
  };
  /** Where each incomplete identifier was, by file and record (the owner's choice: named). */
  const named = [];
  let settled = null;
  return {
    counts,
    named,
    wells,
    /** One record, `at` the field names of its layout, `where` the file and record for a refusal. */
    add(row, at, point, where) {
      if (settled) throw new Error('The picks were already settled.');
      counts.records += 1;
      const type = row[at.type];
      if (type !== 'borehole') {
        if (!NOT_BOREHOLE.has(type)) refuse(where, 'a record of a type the loader does not know');
        counts.notBorehole += 1;
        return;
      }
      if (!inAlberta(point)) refuse(where, 'its point is not in Alberta');
      const e = surveyDecimal(row[at.e], counts);
      const n = surveyDecimal(row[at.n], counts);
      if (e === null || n === null) refuse(where, 'its 10TM place cannot be read');
      const [x, y] = to10tm(point[0], point[1]);
      if (Math.hypot(x - Number(e), y - Number(n)) > PLACE_TOLERANCE_M)
        refuse(where, 'its point is not at its record’s 10TM place');
      const id = wellIdentifier(row[at.well]);
      if (id === null) refuse(where, 'its well identifier cannot be read');
      if (id.left) {
        counts[id.left] += 1;
        if (id.left === 'notAlbertaIncomplete') named.push(where);
        return;
      }
      const name = row[at.name];
      const surface = row[at.surface];
      if (name.length < 1 || name.length > 120 || !SURFACE.test(surface))
        refuse(where, 'its pick’s name or surface cannot be read');
      const source = SOURCES.get(row[at.source]);
      if (source === undefined) refuse(where, 'its source is not one the loader knows');
      const tvdText = row[at.tvd];
      const tvd = surveyDecimal(tvdText, counts);
      if (tvd === null) refuse(where, 'its depth cannot be read');
      let well = wells.get(id.uwi);
      if (!well) {
        well = { uwi: id.uwi, picks: new Map(), kbs: new Set(), licences: new Set() };
        wells.set(id.uwi, well);
      }
      // The KB and licence of every record of the well, the pick's depth given or not.
      // Every reading is compared first; whether the one agreed value fits the column is asked
      // after (F-379-7-R1-03).
      const kb = surveyDecimal(row[at.kb], counts);
      if (kb === null || kb === NOT_GIVEN) counts.kbUnknown += 1;
      else well.kbs.add(kb);
      const licence = ourLicence(row[at.licence]);
      if (licence === null) counts.licenceUnknown += 1;
      else well.licences.add(licence);
      if (tvd === NOT_GIVEN) {
        counts.depthNotGiven += 1;
        return;
      }
      if (Number(tvd) < 0 || Number(tvd) > 9000) refuse(where, 'its depth is out of range');
      counts.picks += 1;
      const key = `${name}\t${surface}`;
      const had = well.picks.get(key);
      if (!had) {
        well.picks.set(key, { depth: tvd, source, e, n, disagree: false });
        return;
      }
      if (had.depth !== tvd || had.source !== source || had.e !== e || had.n !== n)
        had.disagree = true;
    },
    /** The wells with at least one pick that stands, each settled (worked out once). */
    finish() {
      if (settled) return settled;
      const out = new Map();
      settled = out;
      for (const w of wells.values()) {
        const picks = [...w.picks]
          .filter(([, p]) => {
            if (p.disagree) counts.disagreeing += 1;
            return !p.disagree;
          })
          .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
        if (picks.length === 0) {
          counts.wellsWithoutPicks += 1;
          continue;
        }
        if (w.kbs.size > 1) counts.kbDisagree += 1;
        if (w.licences.size > 1) counts.licenceDisagree += 1;
        // The one KB the records agree on, if the column holds it exactly (-99.99 to 3999.99
        // m, to the centimetre); else unknown.
        const kb = w.kbs.size === 1 ? [...w.kbs][0] : null;
        const kbFits = kb !== null && Number(kb) > -100 && Number(kb) < 4000 && decimals(kb) <= 2;
        if (kb !== null && !kbFits) counts.kbOutOfColumn += 1;
        // The well's place: the average of its picks' own 10TM places (the records', never the
        // point file's, which only proves the pairing: F-379-7-R1-04), made longitude and latitude.
        let e = 0;
        let n = 0;
        for (const [, p] of picks) {
          e += Number(p.e);
          n += Number(p.n);
        }
        const [lon, lat] = from10tm(e / picks.length, n / picks.length);
        out.set(w.uwi, {
          uwi: w.uwi,
          licence: w.licences.size === 1 ? [...w.licences][0] : '',
          kb: kbFits ? kb : null,
          lon,
          lat,
          picks: picks.map(([key, p]) => ({ key, depth: p.depth, source: p.source })),
        });
      }
      return out;
    },
  };
}

/** Kilometres between two places, near enough at Alberta's latitudes. */
export function km(a, b) {
  const kx = 111.32 * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110.574);
}

/** The wells we hold, from the workflow's CSV: licence and both ends of each well. */
export function heldWells(csv) {
  const held = [];
  for (const line of csv.split(/\r?\n/)) {
    const [licence, ...rest] = line.split(',');
    const n = rest.map(Number);
    if (n.length !== 4 || n.some((v) => !Number.isFinite(v))) continue;
    held.push({
      licence: ourLicence(licence ?? '') ?? '',
      points: [
        [n[0], n[1]],
        [n[2], n[3]],
      ],
    });
  }
  return held;
}

/**
 * Which picked wells to keep: every one under a licence we hold, and for each well we hold the
 * KEEP_NEAREST picked wells nearest to either of its ends, within KEEP_KM.
 */
export function keptWells(wells, held, nearest = KEEP_NEAREST, reachKm = KEEP_KM) {
  const cell = 0.05;
  const key = (lon, lat) => `${String(Math.floor(lon / cell))},${String(Math.floor(lat / cell))}`;
  const buckets = new Map();
  for (const w of wells.values()) {
    const k = key(w.lon, w.lat);
    const list = buckets.get(k);
    if (list) list.push(w);
    else buckets.set(k, [w]);
  }
  const licences = new Set(held.map((h) => h.licence).filter(Boolean));
  const keep = new Set();
  for (const w of wells.values()) if (w.licence && licences.has(w.licence)) keep.add(w.uwi);
  // At 49° to 60° north, 0.05° of longitude is 2.8 to 3.7 km: three cells reach past 5 km.
  const span = Math.ceil(reachKm / 2.7);
  for (const h of held) {
    const near = new Map();
    for (const p of h.points) {
      const cx = Math.floor(p[0] / cell);
      const cy = Math.floor(p[1] / cell);
      for (let dx = -span; dx <= span; dx++) {
        for (let dy = -span; dy <= span; dy++) {
          for (const w of buckets.get(`${String(cx + dx)},${String(cy + dy)}`) ?? []) {
            const d = km(p, [w.lon, w.lat]);
            if (d <= reachKm && d < (near.get(w.uwi) ?? Infinity)) near.set(w.uwi, d);
          }
        }
      }
    }
    [...near]
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .slice(0, nearest)
      .forEach(([uwi]) => keep.add(uwi));
  }
  return keep;
}

/** The kept wells and the names their picks use, ready for the SQL. Names numbered in order. */
export function picksOut(reader, held) {
  const settled = reader.finish();
  const keep = keptWells(settled, held);
  const kept = [...keep].sort().map((uwi) => settled.get(uwi));
  const keys = [...new Set(kept.flatMap((w) => w.picks.map((p) => p.key)))].sort();
  if (keys.length > 32767) refuse('The picks', 'more names than the table can number');
  const ids = new Map(keys.map((k, i) => [k, i + 1]));
  const wells = kept.map((w) => {
    const picks = [...w.picks].sort(
      (a, b) => Number(a.depth) - Number(b.depth) || ids.get(a.key) - ids.get(b.key),
    );
    return {
      uwi: w.uwi,
      licence: w.licence,
      // The average of the picks' places, rounded to the column's 6 decimals: a stated rounding.
      lon: Math.round(w.lon * 1e6) / 1e6,
      lat: Math.round(w.lat * 1e6) / 1e6,
      kb: w.kb,
      names: picks.map((p) => ids.get(p.key)),
      tvd: picks.map((p) => p.depth),
      sources: picks.map((p) => p.source),
    };
  });
  const names = keys.map((k) => {
    const [name, surface] = k.split('\t');
    return { id: ids.get(k), name, surface };
  });
  const c = reader.counts;
  // The borehole records left out for a stated reason, kept in the load's record (F-379-7-R2-02).
  const skipped =
    c.noWell + c.otherProvince + c.eventNotOurs + c.notAlbertaIncomplete + c.depthNotGiven;
  return { wells, names, skipped, counts: c, named: reader.named, picked: settled.size };
}

const MEMBER = /^(.*Point_Data_Zone_(?:Top|Base)_.*_wgs84)\.(dbf|shp|shx|prj|cpg)$/i;

/**
 * The point files of the zip or folder: every base name any of its members has, each with exactly
 * one .dbf, .shp, .shx, .prj and .cpg, or the load is refused (F-379-7-D2-02).
 */
export function pointFiles(names) {
  const bases = new Map();
  for (const name of names) {
    const m = MEMBER.exec(name);
    if (!m) continue;
    const parts = bases.get(m[1]) ?? {};
    const ext = m[2].toLowerCase();
    if (parts[ext]) refuse(basename(m[1]), `it has two .${ext} files`);
    parts[ext] = name;
    bases.set(m[1], parts);
  }
  if (bases.size === 0) refuse('The download', 'it has no point files');
  for (const [base, parts] of bases) {
    for (const ext of ['dbf', 'shp', 'shx', 'prj', 'cpg'])
      if (!parts[ext]) refuse(basename(base), `its .${ext} file is missing`);
  }
  return [...bases].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** Reads every zone's point files from the zip or folder into the reader. */
export async function readPicks(source, reader) {
  const isDir = statSync(source).isDirectory();
  if (!isDir) checkArchive(source);
  const all = isDir ? readdirSync(source) : zipNames(source);
  const files = pointFiles(all);
  const open = (name) => {
    if (!isDir) return zipStream(source, name);
    const bytes = readFileSync(join(source, name));
    return { stream: [bytes], done: Promise.resolve() };
  };
  for (const [base, parts] of files) {
    const file = basename(base);
    const at = (why) => refuse(file, why);
    try {
      if ((await readAll(open(parts.cpg))).toString('latin1').trim().toUpperCase() !== 'UTF-8')
        at('its code page is not UTF-8');
      const mercator = prjIsMercator((await readAll(open(parts.prj))).toString('latin1'));
      const shp = shpPoints(await readAll(open(parts.shp)), mercator);
      checkShx(await readAll(open(parts.shx)), shp);
      const member = open(parts.dbf);
      const stats = {};
      let layout = null;
      for await (const [i, row] of dbfRecords(member.stream, stats)) {
        layout ??= layoutOf(stats.fields) ?? at('its fields are not a layout the loader knows');
        if (i >= shp.points.length) at('it has more records than points');
        reader.add(row, layout, shp.points[i], `${file}, record ${String(i + 1)}`);
      }
      await member.done;
      if (layoutOf(stats.fields ?? []) === null) at('its fields are not a layout the loader knows');
      if (stats.records !== shp.points.length) at('its records and its points are not as many');
      reader.counts.deleted += stats.deleted;
    } catch (error) {
      if (error instanceof GeologyRefusal) throw error;
      at(error instanceof Error ? error.message : 'it cannot be read');
    }
  }
  return files.length;
}

// ---------------------------------------------------------------------------------------------
// Samples

/** The samples file's columns, exactly, in order (Digital Dataset 2013-0003). */
export const SAMPLE_COLUMNS = [
  'Sample_ID',
  'Site_ID',
  'Site_Type',
  'UWI',
  'Rig_Release_Date',
  'Site_Name',
  'Lat_NAD83',
  'Long_NAD83',
  'KB_EL_MASL28',
  'Top_EL_MASL28',
  'Base_EL_MASL28',
  'Depth_Unit_of_Measure',
  'Upper_Core_Depth',
  'Lower_Core_Depth',
  'Upper_Log_Depth',
  'Lower_Log_Depth',
  'Lithology',
  'Stratigraphic_Unit',
  'Date_Collected',
  'Sample_Type',
  'Lab_Name',
  'Methodology',
  'S1',
  'S2',
  'PI',
  'S3',
  'Tmax',
  'Tpeak',
  'S3CO',
  'PC',
  'TOC',
  'RC',
  'HI',
  'OICO',
  'OI',
  'MINC',
  'S4CO',
  'S4CO2',
  'RCCO',
  'KFID',
  'RCCO2',
  'S2_S3',
  'S1_TOC',
  'Ro_Calc',
  'Image_Filename',
  'Dataset_Source',
];

/** A sample of the ground: its site type and sample type, as the file writes them. */
const SAMPLE_TYPES = new Set(['core', 'outcrop', 'duplicate', 'combined', 're-run', 'cuttings']);
const SITE_TYPES = new Set(['outcrop', 'oil or gas well']);
/** Not samples of the ground, left out and counted: the laboratory's standards and repeats. */
const LAB_ROWS = new Set([
  'standard\tstandard_pulp',
  'standard\tstandard_lab',
  'oil or gas well\tre-run_lab',
  'oil or gas well\tduplicate_lab',
]);
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const PLAIN = /^-?\d{1,12}(\.\d{1,30})?$/;

/** 01-Sep-2007 as 2007-09-01, a real day; else null. */
function sampleDay(raw) {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(raw);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toUpperCase()) + 1;
  const day = Number(m[1]);
  const year = Number(m[3]);
  if (month < 1 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Feet as metres to the centimetre, worked on the digits: × 0.3048 exactly, then rounded once,
 * a half centimetre up (F-379-7-R1-05). The one conversion of the samples, stated.
 */
export function feetToMetres(text) {
  const [whole, frac = ''] = text.split('.');
  // feet = digits / 10^places; centimetres = feet × 30.48 = digits × 3048 / 10^(places + 2).
  const scaled = BigInt(whole + frac) * 3048n;
  const div = 10n ** BigInt(frac.length + 2);
  const cm = (scaled * 2n + div) / (2n * div);
  const t = cm.toString().padStart(3, '0');
  return `${t.slice(0, -2)}.${t.slice(-2)}`;
}

/** The measurements kept, their columns, and the range a value must lie in to be known. */
const MEASURES = [
  ['s1', 'S1'],
  ['s2', 'S2'],
  ['s3', 'S3'],
  ['tmax', 'Tmax', 0, 999],
  ['toc', 'TOC', 0, 100],
  ['hi', 'HI'],
  ['oi', 'OI'],
  ['pi', 'PI'],
  ['roCalc', 'Ro_Calc'],
];
const TEXTS = [
  ['siteName', 'Site_Name', 120],
  ['unit', 'Stratigraphic_Unit', 80],
  ['lithology', 'Lithology', 80],
  ['lab', 'Lab_Name', 120],
];

/**
 * Digital Dataset 2013-0003's lines as samples, every line read (F-379-7): the header exactly the
 * file's 46 columns; a line of another field count, a sample number not in its form, a site or
 * sample type the loader does not know, a sample of the ground without a place in Alberta to six
 * decimals, or a UWI that cannot be read, refuses the load, named by line. A measurement, depth,
 * date or text that is not given, cannot be read, is out of its range or past its column is
 * unknown, counted by column; nothing is cut or rounded but feet made metres (0.3048, to 0.01 m).
 */
export function sampleRows(text) {
  const lines = text.replace(new RegExp('^' + String.fromCharCode(0xfeff)), '').split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length === 0) refuse('The samples file', 'it is empty');
  if (lines[0] !== SAMPLE_COLUMNS.join('\t'))
    refuse('The samples file, line 1', 'its columns are not the ones expected');
  const at = Object.fromEntries(SAMPLE_COLUMNS.map((c, i) => [c, i]));
  const samples = [];
  let standards = 0;
  const unknown = {};
  const count = (key) => (unknown[key] = (unknown[key] ?? 0) + 1);
  const runs = new Map();
  lines.slice(1).forEach((line, i) => {
    const where = `The samples file, line ${String(i + 2)}`;
    const f = line.split('\t');
    if (f.length !== SAMPLE_COLUMNS.length) refuse(where, 'it does not have the header’s fields');
    const get = (name) => f[at[name]].trim();
    const site = get('Site_Type');
    const type = get('Sample_Type');
    if (LAB_ROWS.has(`${site}\t${type}`)) {
      standards += 1;
      return;
    }
    if (!SITE_TYPES.has(site) || !SAMPLE_TYPES.has(type))
      refuse(where, 'its site or sample type is not one the loader knows');
    const idText = get('Sample_ID');
    if (!/^[1-9]\d{0,9}$/.test(idText) || Number(idText) > 2147483647)
      refuse(where, 'its sample number cannot be read');
    const id = Number(idText);
    const place = (name, lo, hi) => {
      const v = get(name);
      if (!/^-?\d{1,3}(\.\d{1,6})?$/.test(v) || Number(v) <= lo || Number(v) >= hi)
        refuse(where, 'its place cannot be read');
      return v;
    };
    const lat = place('Lat_NAD83', 48, 61);
    const lon = place('Long_NAD83', -121, -109);
    const uwiText = get('UWI');
    const uwi = uwiText ? ourUwi(uwiText) : null;
    if (uwiText && !uwi) refuse(where, 'its UWI cannot be read');
    const run = (runs.get(id) ?? 0) + 1;
    runs.set(id, run);
    // The Survey's -9999 is a value not given: unknown, counted, never a measurement
    // (F-379-7-R1-02).
    const measure = (name, lo, hi) => {
      const v = get(name);
      if (v === '') return null;
      if (
        v === NOT_GIVEN ||
        !PLAIN.test(v) ||
        (lo !== undefined && (Number(v) < lo || Number(v) > hi))
      ) {
        count(name);
        return null;
      }
      return v;
    };
    const unitText = get('Depth_Unit_of_Measure');
    const depth = (name) => {
      const v = get(name);
      if (v === '') return null;
      if (
        v === NOT_GIVEN ||
        !PLAIN.test(v) ||
        Number(v) < 0 ||
        (unitText !== 'metres' && unitText !== 'feet')
      ) {
        count(name);
        return null;
      }
      if (unitText === 'feet') return feetToMetres(v);
      if (decimals(v) > 2) {
        count(name);
        return null;
      }
      return v;
    };
    const elevation = get('Top_EL_MASL28');
    const sample = {
      id,
      run,
      uwi,
      site: site === 'outcrop' ? 'outcrop' : 'well',
      lon,
      lat,
      topM: depth(get('Upper_Core_Depth') ? 'Upper_Core_Depth' : 'Upper_Log_Depth'),
      baseM: depth(get('Lower_Core_Depth') ? 'Lower_Core_Depth' : 'Lower_Log_Depth'),
      topElevationM:
        elevation === ''
          ? null
          : elevation !== NOT_GIVEN &&
              PLAIN.test(elevation) &&
              decimals(elevation) <= 2 &&
              Math.abs(Number(elevation)) < 1e5
            ? elevation
            : (count('Top_EL_MASL28'), null),
      sampleType: type,
      collected: null,
    };
    for (const [key, name, max] of TEXTS) {
      const v = get(name);
      if (v.length > max) count(name);
      sample[key] = v === '' || v.length > max ? null : v;
    }
    const day = get('Date_Collected');
    sample.collected = day === '' ? null : (sampleDay(day) ?? (count('Date_Collected'), null));
    for (const [key, name, lo, hi] of MEASURES) sample[key] = measure(name, lo, hi);
    samples.push(sample);
  });
  return { samples, standards, unknown };
}

// ---------------------------------------------------------------------------------------------
// SQL

/** A value for COPY's CSV format: quoted, always on one line; null as an empty field. */
const csv = (value) =>
  value === null || value === undefined
    ? ''
    : `"${String(value)
        .replace(/[\r\n]+/g, ' ')
        .replaceAll('"', '""')}"`;
const pgArray = (values) => `{${values.map(String).join(',')}}`;
const DEC = /^-?\d{1,12}(\.\d{1,30})?$/;
const decIn = (v, lo, hi, places = 30) =>
  typeof v === 'string' &&
  DEC.test(v) &&
  Number(v) >= lo &&
  Number(v) <= hi &&
  decimals(v) <= places;

/** Refuses a well the reader would never write, before any SQL is made of it. */
export function checkedWell(w, nameIds) {
  const n = w.names?.length ?? 0;
  const ok =
    UWI.test(w.uwi) &&
    LICENCE.test(w.licence) &&
    Number.isFinite(w.lon) &&
    w.lon > -121 &&
    w.lon < -109 &&
    Number.isFinite(w.lat) &&
    w.lat > 48 &&
    w.lat < 61 &&
    (w.kb === null || decIn(w.kb, -99.99, 3999.99, 2)) &&
    n >= 1 &&
    n <= 400 &&
    w.tvd.length === n &&
    w.sources.length === n &&
    w.names.every((id) => nameIds.has(id)) &&
    new Set(w.names).size === n &&
    w.tvd.every((v) => decIn(v, 0, 9000)) &&
    w.sources.every((s) => s === 0 || s === 1 || s === 2);
  if (!ok) return null;
  return [
    w.uwi,
    w.licence,
    w.lon.toFixed(6),
    w.lat.toFixed(6),
    w.kb,
    pgArray(w.names),
    pgArray(w.tvd),
    pgArray(w.sources),
  ]
    .map(csv)
    .join(',');
}

export function checkedSample(s) {
  const plain = [s.s1, s.s2, s.s3, s.hi, s.oi, s.pi, s.roCalc];
  const ok =
    Number.isSafeInteger(s.id) &&
    s.id > 0 &&
    s.id <= 2147483647 &&
    Number.isSafeInteger(s.run) &&
    s.run >= 1 &&
    s.run <= 99 &&
    (s.uwi === null || UWI.test(s.uwi)) &&
    (s.site === 'well' || s.site === 'outcrop') &&
    decIn(s.lon, -121, -109, 6) &&
    decIn(s.lat, 48, 61, 6) &&
    [s.topM, s.baseM].every((v) => v === null || decIn(v, 0, 999999.99, 2)) &&
    (s.topElevationM === null || decIn(s.topElevationM, -99999.99, 99999.99, 2)) &&
    plain.every((v) => v === null || (typeof v === 'string' && DEC.test(v))) &&
    (s.tmax === null || decIn(s.tmax, 0, 999)) &&
    (s.toc === null || decIn(s.toc, 0, 100)) &&
    (s.collected === null || DAY.test(s.collected)) &&
    typeof s.sampleType === 'string' &&
    SAMPLE_TYPES.has(s.sampleType) &&
    [
      [s.siteName, 120],
      [s.unit, 80],
      [s.lithology, 80],
      [s.lab, 120],
    ].every(
      ([v, max]) => v === null || (typeof v === 'string' && v.length >= 1 && v.length <= max),
    );
  if (!ok) return null;
  return [
    s.id,
    s.run,
    s.uwi,
    s.site,
    s.siteName,
    s.lon,
    s.lat,
    s.topM,
    s.baseM,
    s.topElevationM,
    s.unit,
    s.lithology,
    s.sampleType,
    s.collected,
    s.lab,
    s.s1,
    s.s2,
    s.s3,
    s.tmax,
    s.toc,
    s.hi,
    s.oi,
    s.pi,
    s.roCalc,
  ]
    .map(csv)
    .join(',');
}

function guard(grainBytes) {
  return [
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) + ${String(grainBytes)} > ${String(BUDGET_BYTES)} then`,
    "    raise exception 'Size guard: grain''s and the oil and gas databases together would pass 450 MB; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
  ];
}

/**
 * Under the load's lock: the columns keep every decimal only from schema version 36 (F-379-8;
 * F-379-8-D1-01). The migration that brings it also holds the measurements finite, checked
 * against every row already stored, so no stored NaN outlives it (F-379-8-R2-01).
 */
const SCHEMA_CHECK = `do $$ begin if petro.schema_version() < ${String(GEOLOGY_SCHEMA_VERSION)} then raise exception 'The geology tables are not at schema version ${String(GEOLOGY_SCHEMA_VERSION)}: run Deploy staging first; nothing was loaded.'; end if; end $$;`;

const sqlText = (v) => `'${String(v).replaceAll("'", "''")}'`;

export function sqlForPicks({ wells, names, skipped }, sourceUrl, sourceDate, grainBytes) {
  const nameIds = new Set();
  const nameLines = [];
  for (const n of names) {
    if (
      !Number.isSafeInteger(n.id) ||
      n.id < 1 ||
      n.id > 32767 ||
      nameIds.has(n.id) ||
      typeof n.name !== 'string' ||
      n.name.length < 1 ||
      n.name.length > 120 ||
      !SURFACE.test(n.surface)
    ) {
      fail('A pick name is not in the form the reader writes; nothing was loaded.');
    }
    nameIds.add(n.id);
    nameLines.push([n.id, n.name, n.surface].map(csv).join(','));
  }
  const lines = [];
  for (const w of wells) {
    const row = checkedWell(w, nameIds);
    if (row === null) fail('A well is not in the form the reader writes; nothing was loaded.');
    lines.push(row);
  }
  if (lines.length === 0) fail('No picked wells near the wells held: nothing was loaded.', 2);
  if (!Number.isSafeInteger(skipped) || skipped < 0)
    fail('The count of records left out is not a count; nothing was loaded.');
  const picks = wells.reduce((sum, w) => sum + w.names.length, 0);
  const date = sourceDate && DAY.test(sourceDate) ? `'${sourceDate}'` : 'null';
  return [
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    SCHEMA_CHECK,
    'truncate petro.formation_pick_wells, petro.formation_pick_names;',
    'copy petro.formation_pick_names (id, name, surface) from stdin with (format csv);',
    ...nameLines,
    '\\.',
    'copy petro.formation_pick_wells (uwi, licence_number, longitude, latitude, kb_elevation_m, names, tvd_m, sources) from stdin with (format csv);',
    ...lines,
    '\\.',
    `insert into petro.geology_loads (kind, source_url, source_date, rows_loaded, skipped) values ('picks', ${sqlText(sourceUrl)}, ${date}, ${String(picks)}, ${String(skipped)});`,
    ...guard(grainBytes),
    'commit;',
    "select count(*) as wells, sum(cardinality(names)) as picks, pg_size_pretty(pg_total_relation_size('petro.formation_pick_wells')) as size from petro.formation_pick_wells;",
    '',
  ].join('\n');
}

export function sqlForSamples({ samples }, sourceUrl, sourceDate, grainBytes) {
  const lines = [];
  const keys = new Set();
  for (const s of samples) {
    const row = checkedSample(s);
    if (row === null || keys.has(`${String(s.id)}/${String(s.run)}`))
      fail('A sample is not in the form the reader writes; nothing was loaded.');
    keys.add(`${String(s.id)}/${String(s.run)}`);
    lines.push(row);
  }
  if (lines.length === 0) fail('No samples: nothing was loaded.', 2);
  const date = sourceDate && DAY.test(sourceDate) ? `'${sourceDate}'` : 'null';
  return [
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    SCHEMA_CHECK,
    'truncate petro.maturity_samples;',
    'copy petro.maturity_samples (sample_id, run, uwi, site, site_name, longitude, latitude, top_depth_m, base_depth_m, top_elevation_m, unit, lithology, sample_type, collected_on, lab, s1, s2, s3, tmax_c, toc_pct, hydrogen_index, oxygen_index, production_index, ro_calc_pct) from stdin with (format csv);',
    ...lines,
    '\\.',
    `insert into petro.geology_loads (kind, source_url, source_date, rows_loaded, skipped) values ('samples', ${sqlText(sourceUrl)}, ${date}, ${String(lines.length)}, 0);`,
    ...guard(grainBytes),
    'commit;',
    "select count(*) as samples, count(tmax_c) as with_tmax, count(uwi) as in_wells, pg_size_pretty(pg_total_relation_size('petro.maturity_samples')) as size from petro.maturity_samples;",
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------

async function commandPicks(source, heldFile, out) {
  const held = heldWells(readFileSync(heldFile, 'utf8'));
  if (held.length === 0) fail('No wells held: run Load ST37 wells first.');
  const reader = newPickReader();
  const files = await readPicks(source, reader);
  if (reader.counts.picks < FEWEST_PICKS) {
    fail(`Only ${String(reader.counts.picks)} picks in the Survey's file: nothing was loaded.`, 3);
  }
  const result = picksOut(reader, held);
  const picks = result.wells.reduce((sum, w) => sum + w.names.length, 0);
  const own = new Set(held.map((h) => h.licence));
  const heldPicked = result.wells.filter((w) => own.has(w.licence)).length;
  console.error(
    `${String(files)} point files, ${String(reader.counts.records)} records (${String(reader.counts.deleted)} deleted besides): ${JSON.stringify(reader.counts)}; ${String(result.picked)} wells with picks that stand. Kept for the ${String(held.length)} wells held: ${String(result.wells.length)} picked wells (${String(heldPicked)} under a licence held), ${String(picks)} picks, ${String(result.names.length)} names.`,
  );
  for (const where of result.named)
    console.error(`Left out, a well identifier written incompletely east of Alberta: ${where}.`);
  writeFileSync(out, JSON.stringify(result));
}

async function commandSamples(source, out) {
  let bytes;
  if (/\.zip$/i.test(source)) {
    checkArchive(source);
    bytes = await readAll(zipStream(source, 'DIG_2013_0003_rockeval_data.txt'));
  } else bytes = readFileSync(source);
  let text;
  try {
    text = utf8.decode(bytes);
  } catch {
    refuse('The samples file', 'it is not UTF-8 text');
  }
  const result = sampleRows(text);
  if (result.samples.length < FEWEST_SAMPLES) {
    fail(`Only ${String(result.samples.length)} samples in the file: nothing was loaded.`, 3);
  }
  console.error(
    `${String(result.samples.length)} samples (${String(result.samples.filter((s) => s.tmax !== null).length)} with Tmax); ${String(result.standards)} laboratory standards and repeats left out; unknown by column: ${JSON.stringify(result.unknown)}.`,
  );
  writeFileSync(out, JSON.stringify(result));
}

function commandSql(kind, file, sourceUrl, sourceDate, grainArg) {
  const bytes = /^\d{1,15}$/.test(grainArg ?? '') ? Number(grainArg) : Number.NaN;
  const expected = kind === 'picks' ? PICKS_SOURCE : SAMPLES_SOURCE;
  if (
    !file ||
    !Number.isFinite(bytes) ||
    (kind !== 'picks' && kind !== 'samples') ||
    sourceUrl !== expected
  ) {
    fail(usage(), 2);
  }
  const date = sourceDate && sourceDate !== '-' ? sourceDate : null;
  const data = JSON.parse(readFileSync(file, 'utf8'));
  writeSync(
    1,
    kind === 'picks'
      ? sqlForPicks(data, sourceUrl, date, bytes)
      : sqlForSamples(data, sourceUrl, date, bytes),
  );
}

export function usage() {
  return [
    'usage: load-geology.js picks <zip|dir> <held.csv> <out.json>',
    '       load-geology.js samples <zip|txt> <out.json>',
    '       load-geology.js sql <picks|samples> <out.json> <source-url> <source-date|-> <grain-bytes>',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'picks' && rest.length === 3) await commandPicks(rest[0], rest[1], rest[2]);
    else if (command === 'samples' && rest.length === 2) await commandSamples(rest[0], rest[1]);
    else if (command === 'sql' && rest.length === 5) commandSql(...rest);
    else fail(usage(), 2);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
