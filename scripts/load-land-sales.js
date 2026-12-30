#!/usr/bin/env node
// Loads Crown land sales into the oil and gas database (F-242): the parcels of Alberta Energy
// and Minerals' public offerings of petroleum and natural gas rights, with their results, for
// one area. Run by .github/workflows/load-land-sales.yml, "Load land sales".
//
//   node --experimental-strip-types scripts/load-land-sales.js fetch <dir> <first-year>
//
// reads the department's page of notices and results, year by year from <first-year>, and saves
// each sale's notice and results (their XML files) in <dir>, one request at a time, with the
// page's links to the same documents as PDF files (documents.json; F-265), then the list of
// every file the page listed (listed.json), written last. Any listed file the site does not
// answer with a whole sale file, or any year's list that is not that year's, fails the step
// and nothing more is written (F-334: the owner, 2026-12-01, the last good load stays).
//
//   node --experimental-strip-types scripts/load-land-sales.js sections <west> <south> <east> \
//     <north> <out.ndjson>
//
// asks the province's township grid for every section touching the area and writes each one's
// four corners, a line a section; a section whose outline is not read (in several pieces, with
// land cut out, or enclosing no area) is written with none, and a parcel on it refuses the load in sql. A feature
// the grid answers that cannot be keyed, a section answered twice, an error or a page cut short
// fails the step, and nothing is written (F-363).
//
//   node --experimental-strip-types scripts/load-land-sales.js sql <dir> <sections.ndjson> \
//     <west> <south> <east> <north> <grain-bytes> > load.sql
//
// places each parcel's land on those sections, joins the results, and writes the SQL that
// replaces the whole copy in one transaction. Parcels with no land in the area are left out.
// Every file fetch listed must be in <dir> and read whole, or nothing is printed (F-334).
// <grain-bytes> is the size of grain's database: the load is refused, and nothing changes, if
// both databases together would pass 450 MB (docs/DECISIONS.md, 2026-11-19).
//
//   node --experimental-strip-types scripts/load-land-sales.js area <west> <south> <east> \
//     <north> <outline.geojson>
//
// prints the area to load for a play: the box around its wells widened to hold the play's
// outline as the map draws it (F-264), as "west south east north".
//
// The province's files are never written to the repository: they live only on the runner.

import { existsSync, readdirSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { URLSearchParams, pathToFileURL } from 'node:url';

import { packLandShape } from '../packages/domain/src/land.ts';
import {
  parseSaleNotice,
  parseSaleResults,
  landKeyPart,
  placeParcel,
  placedByCorners,
  readSectionOutline,
  ringHasArea,
  sectionKey,
  saleDocumentLinks,
  saleDocumentPath,
  surfaceAccess,
} from '../packages/domain/src/landSales.ts';
import { beginLoad } from './review-migration-lock.js';

const BUDGET_BYTES = 450 * 1024 * 1024;
const ALBERTA = { west: -120.1, south: 48.9, east: -109.9, north: 60.1 };
const SITE = 'https://content2.energy.alberta.ca';
const PAGE_URL = `${SITE}/petroleum-and-natural-gas-tenure-public-offerings-and-results/`;
/** The province's township grid: sections, without the road allowances between them. */
const SECTIONS_URL =
  'https://geospatial.alberta.ca/titan/rest/services/base/alberta_township_system/MapServer/18/query';
/** The same grid's legal subdivisions (F-364). */
const LSDS_URL =
  'https://geospatial.alberta.ca/titan/rest/services/base/alberta_township_system/MapServer/20/query';
const PAGE = 1000;
const MAX_PAGES = 400;
/** The side of a square of the area whose subdivisions are counted in one answer, degrees. */
const TILE = 0.5;
/** How often a square the grid answers cut short is halved before the step fails. */
const MAX_SPLITS = 3;
/** Sections counted by their numbers in one answer, and sections whose subdivisions are read in one. */
const COUNT_BATCH = 200;
const LSD_BATCH = 60;
/** What the grid counts of each section's legal subdivisions (F-364; `SectionInventory`). */
const INVENTORY_STATISTICS = JSON.stringify(
  [
    ['count', 'LS', 'N'],
    ['min', 'LS', 'LO'],
    ['max', 'LS', 'HI'],
    ['sum', 'LS', 'LSUM'],
    ['min', 'SHAPE.STArea()', 'AMIN'],
    ['max', 'SHAPE.STArea()', 'AMAX'],
    ['sum', 'SHAPE.STArea()', 'ASUM'],
  ].map(([statisticType, onStatisticField, outStatisticFieldName]) => ({
    statisticType,
    onStatisticField,
    outStatisticFieldName,
  })),
);
/** The department's files have been XML since 2003. */
const FIRST_YEAR = 2003;
/** Where `fetch` keeps the page's links to each sale's PDF files, for `sql`. */
const DOCUMENTS_FILE = 'documents.json';
/** Where `fetch` keeps the name of every sale file the page listed, once all are saved. */
const LISTED_FILE = 'listed.json';
/** A sale file's name: its sale date and its kind, a notice (PON) or results (PSR). */
const SALE_NAME = /^(\d{4})(\d{2})(\d{2})(PON|PSR)$/;
/** Downloads of one sale file that may come back as something else before the load is refused. */
const FILE_ATTEMPTS = 3;

function usage() {
  return [
    'usage: load-land-sales.js fetch <dir> <first-year>',
    '       load-land-sales.js sections <west> <south> <east> <north> <out.ndjson>',
    '       load-land-sales.js sql <dir> <sections.ndjson> <west> <south> <east> <north> <grain-bytes>',
    '       load-land-sales.js area <west> <south> <east> <north> <outline.geojson>',
  ].join('\n');
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

/** The area, in Alberta, west of east and south of north; null otherwise. */
function areaOf(west, south, east, north) {
  const edge = /^-?\d{1,3}(\.\d{1,6})?$/;
  if (![west, south, east, north].every((v) => typeof v === 'string' && edge.test(v))) return null;
  const area = {
    west: Number(west),
    south: Number(south),
    east: Number(east),
    north: Number(north),
  };
  const inside =
    area.west >= ALBERTA.west &&
    area.east <= ALBERTA.east &&
    area.south >= ALBERTA.south &&
    area.north <= ALBERTA.north;
  return inside && area.west < area.east && area.south < area.north ? area : null;
}

async function get(url, init) {
  let last;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await sleep(5000 * attempt);
    try {
      const res = await fetch(url, { ...init, signal: globalThis.AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`${new URL(url).host} answered ${String(res.status)}`);
      return res;
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

/**
 * The notices and results a page of the department's site links to as XML:
 * `/download/?s=png&id=20261104PSR&ft=.xml`, with `&y=2010` for an earlier year.
 */
export function saleFiles(html) {
  const files = new Map();
  const link = /\/download\/\?s=png&amp;id=(\d{8})(PON|PSR)&amp;ft=\.xml(?:&amp;y=(\d{4}))?['"]/g;
  for (const [, date, kind, year] of html.matchAll(link)) {
    files.set(`${date}${kind}`, { date, kind, year: year ?? null });
  }
  return [...files.values()];
}

/** The earlier years the page offers in its list (`<option value='2023'>`), oldest first. */
export function saleYears(html) {
  return [...html.matchAll(/<option value=['"](\d{4})['"]/g)].map((m) => Number(m[1])).sort();
}

/**
 * Why a page of the department's list is not the one asked for, or null when it is: the whole
 * page (its closing tag), its form's list of years, and either the current sales (no year
 * chosen, no link to an earlier year's file) or the year asked for (chosen in the form, and
 * every file linked of that year). A page with no sale file is never a year's list (F-334-D1-02).
 */
export function listingProblem(html, year) {
  if (!/<\/html>\s*$/i.test(html)) return 'the page is not whole';
  if (!/<select id=['"]ddlYear['"]/.test(html)) return 'the page has no list of years';
  const files = saleFiles(html);
  if (files.length === 0) return 'the page lists no sale file';
  if (year === null) {
    if (/<option value=['"]\d{4}['"] selected/.test(html)) return 'a year is chosen on the page';
    if (files.some((f) => f.year !== null)) return 'the page links an earlier year';
    return null;
  }
  if (!new RegExp(`<option value=['"]${String(year)}['"] selected`).test(html)) {
    return `the page is not the list of ${String(year)}`;
  }
  if (files.some((f) => f.year !== String(year)))
    return `the page links a year other than ${String(year)}`;
  return null;
}

/**
 * Why a body is not a whole sale file of its kind, or null (F-334-D1-01). Each reader finds
 * whole records and passes over anything else, so the file is checked around it: its closing
 * tag at the end, its sale date that of its name, and as many records read as the file opens.
 * A notice's records are its contracts before the addenda (the addenda repeat them); results'
 * are its parcels, each contract once. Exported for its tests.
 */
export function saleFileProblem(name, text) {
  const m = SALE_NAME.exec(name);
  if (!m) return 'its name is not a sale file';
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  const body = text.trimEnd();
  if (m[4] === 'PON') {
    if (!body.endsWith('</PublicOfferingNotice>')) return 'it is not a whole notice';
    const notice = parseSaleNotice(text);
    if (!notice) return 'it cannot be read as a notice of petroleum and natural gas rights';
    if (notice.saleDate !== date) return 'its sale date is not that of its name';
    const head = text.split('<AddendaAndContacts>')[0] ?? '';
    const opened = (head.match(/<Contract[\s/>]/g) ?? []).length;
    if (opened === 0) return 'it lists no contract';
    if (opened !== notice.parcels.length) {
      return `${String(opened - notice.parcels.length)} of its ${String(opened)} contracts cannot be read`;
    }
    return null;
  }
  if (!body.endsWith('</ROOT>')) return 'it is not a whole results file';
  const results = parseSaleResults(text);
  if (!results) return 'it cannot be read as results of petroleum and natural gas rights';
  if (results.saleDate !== date) return 'its sale date is not that of its name';
  const opened = (text.match(/<Parcel[\s/>]/g) ?? []).length;
  if (opened === 0) return 'it lists no parcel';
  if (opened !== results.parcels.length) {
    return `${String(opened - results.parcels.length)} of its ${String(opened)} parcels cannot be read`;
  }
  if (new Set(results.parcels.map((p) => p.contractNo)).size !== results.parcels.length) {
    return 'it gives a contract twice';
  }
  return null;
}

/** The kind of answer a sale file's download gave, with no word of its content. */
function answerKind(text) {
  return text.length < 1000 ? 'a short page' : 'another file';
}

/**
 * Every sale file the department's page lists from <first>, saved in <dir>; then the PDF links,
 * then the list of names, last. Any list that is not the year asked for, a year from <first> to
 * this one with no file, or a listed file the site does not answer with a whole sale file after
 * FILE_ATTEMPTS downloads, throws, naming the year or the file, and nothing more is written.
 * The site is reached only through `site.get` (and waits through `site.sleep`), for the tests.
 */
export async function fetchSaleFiles(dir, first, thisYear, site) {
  // A fresh directory each time: files of an earlier fetch beside a failed one could pass for
  // a whole set (F-334-R1-03).
  if (readdirSync(dir).length > 0) {
    throw new Error('The directory for the sale files is not empty; nothing was fetched.');
  }
  const files = new Map();
  const documents = {};
  const read = async (year, init) => {
    let html;
    try {
      html = await (await site.get(PAGE_URL, init)).text();
    } catch (error) {
      throw new Error(
        `The list of ${year === null ? 'current sales' : String(year)} could not be read (${error instanceof Error ? error.message : 'no answer'}); nothing was loaded.`,
        { cause: error },
      );
    }
    const problem = listingProblem(html, year);
    if (problem)
      throw new Error(
        `The list of ${year === null ? 'current sales' : String(year)}: ${problem}; nothing was loaded.`,
      );
    for (const file of saleFiles(html)) {
      if (Number(file.date.slice(0, 4)) >= first) files.set(`${file.date}${file.kind}`, file);
    }
    for (const [date, links] of Object.entries(saleDocumentLinks(html))) {
      if (Number(date.slice(0, 4)) >= first) documents[date] = { ...documents[date], ...links };
    }
    return html;
  };
  // The page as it opens holds the current sales, and lists the earlier years it can be asked
  // for by its form.
  const current = await read(null);
  for (const year of saleYears(current).filter((y) => y >= first)) {
    await site.sleep(300);
    await read(year, {
      method: 'POST',
      body: new URLSearchParams({ ddlYear: String(year), btnApply: '1' }),
    });
  }
  // Every year from the first has its sales: a year missing from the lists is a list lost.
  const years = new Set([...files.keys()].map((name) => Number(name.slice(0, 4))));
  for (let year = first; year <= thisYear; year += 1) {
    if (!years.has(year))
      throw new Error(`No sale file is listed for ${String(year)}; nothing was loaded.`);
  }
  // The page links each sale's notice and results as PDF and as XML alike (so on every page,
  // 2026-12-01): a PDF linked with no XML beside it is an XML link lost (F-334-R1-01).
  for (const [date, links] of Object.entries(documents)) {
    for (const [kind, key] of [
      ['PON', 'notice'],
      ['PSR', 'results'],
    ]) {
      const name = `${date.replaceAll('-', '')}${kind}`;
      if (links[key] && !files.has(name)) {
        throw new Error(`The page links ${name} as PDF but not as XML; nothing was loaded.`);
      }
    }
  }
  const names = [...files.keys()].sort();
  for (const name of names) {
    const file = files.get(name);
    const query = new URLSearchParams({ s: 'png', id: name, ft: '.xml' });
    if (file.year) query.set('y', file.year);
    let reason = 'no answer';
    let saved = false;
    for (let attempt = 0; attempt < FILE_ATTEMPTS && !saved; attempt += 1) {
      if (attempt > 0) await site.sleep(5000);
      try {
        const text = await (await site.get(`${SITE}/download/?${query.toString()}`)).text();
        const problem = saleFileProblem(name, text);
        if (problem === null) {
          writeFileSync(join(dir, `${name}.xml`), text);
          saved = true;
        } else {
          // A short page is what the site answers for a file it does not have.
          reason = /^it (is not a whole|cannot be read)/.test(problem) ? answerKind(text) : problem;
        }
      } catch (error) {
        reason = error instanceof Error ? error.message : 'no answer';
      }
    }
    if (!saved)
      throw new Error(`The sale file ${name} could not be read (${reason}); nothing was loaded.`);
    await site.sleep(250);
  }
  writeFileSync(join(dir, DOCUMENTS_FILE), JSON.stringify(documents));
  writeFileSync(join(dir, LISTED_FILE), JSON.stringify(names));
  return { listed: names.length, documents: Object.keys(documents).length };
}

async function mainFetch(argv) {
  const [dir, firstYear] = argv;
  const first = /^\d{4}$/.test(firstYear ?? '') ? Number(firstYear) : Number.NaN;
  const thisYear = new Date().getUTCFullYear();
  if (!dir || !(first >= FIRST_YEAR && first <= thisYear)) fail(usage(), 2);
  const done = await fetchSaleFiles(dir, first, thisYear, { get, sleep });
  console.error(
    `Sale files: ${String(done.listed)} listed since ${String(first)}, all saved; PDF links for ${String(done.documents)} sales.`,
  );
}

/** How many refused features a message names, by page and position (F-363-D1-03). */
const NAMED = 20;

/**
 * The grid's numbers of a section, or null: as `readSections` keys them, a meridian of the land
 * keys (4 to 6), the other bounds those of `packages/domain/src/townshipGrid.ts` (F-363).
 */
function sectionNumbers(p) {
  const numbers = [p.M, p.RGE, p.TWP, p.SEC];
  if (!numbers.every((v) => Number.isInteger(v))) return null;
  const [m, rge, twp, sec] = numbers;
  if (m < 4 || m > 6 || rge < 1 || rge > 34 || twp < 1 || twp > 126 || sec < 1 || sec > 36)
    return null;
  return numbers;
}

/** No reasons yet: why sections were not read, counted (F-363). */
function noneUnread() {
  return { pieces: 0, holes: 0, 'no-area': 0, 'not-readable': 0 };
}

/**
 * One page of the grid's sections read (F-363, F-364): each section's key, its outline (null
 * when it is not read: in pieces, enclosing no area, or not in a form read; `readSectionOutline`)
 * and its area as the grid gives it, square metres (NaN when it gives none), and the count of
 * sections not read, by reason. A feature whose numbers cannot be read, or a section answered
 * twice (`seen` holds the keys of the pages before), is refused: named by its page and position,
 * never by its numbers or the grid's ID (F-363-D1-03).
 */
export function readSectionFeatures(features, page, seen) {
  const sections = [];
  const unread = noneUnread();
  const refused = [];
  features.forEach((feature, i) => {
    const where = `page ${String(page + 1)}, feature ${String(i + 1)}`;
    const numbers = sectionNumbers(feature?.properties ?? {});
    if (!numbers) {
      refused.push(`${where} (numbers not readable)`);
      return;
    }
    const key = numbers.join('-');
    if (seen.has(key)) {
      refused.push(`${where} (a section answered twice)`);
      return;
    }
    seen.add(key);
    const read = readSectionOutline(feature?.geometry);
    if (typeof read === 'string') unread[read] += 1;
    const area = feature?.properties?.['SHAPE.STArea()'];
    sections.push({
      key,
      numbers,
      outline: typeof read === 'string' ? null : read,
      area: typeof area === 'number' && Number.isFinite(area) ? area : Number.NaN,
    });
  });
  return { sections, unread, refused };
}

/** Throws when the grid answered an error or no list (ArcGIS answers an error with status 200). */
function checkAnswer(answer, what) {
  if (answer?.error !== undefined) {
    const code = Number.isInteger(answer.error?.code) ? String(answer.error.code) : 'no code';
    throw new Error(`The township grid answered an error (${code}); nothing was written.`);
  }
  if (!Array.isArray(answer?.features)) {
    throw new Error(`The township grid sent no list of ${what}; nothing was written.`);
  }
}

/** Whether the grid says it cut an answer short. */
function cutShort(answer) {
  return answer.exceededTransferLimit === true || answer.properties?.exceededTransferLimit === true;
}

/** Throws when features were refused, naming at most twenty (F-363-D1-03). */
function refuse(refused, of) {
  if (refused.length === 0) return;
  const more = refused.length > NAMED ? `, and ${String(refused.length - NAMED)} more` : '';
  throw new Error(
    `${String(refused.length)} ${of} of the township grid cannot be read: ${refused.slice(0, NAMED).join('; ')}${more}; nothing was written.`,
  );
}

/**
 * Every section touching the area, page by page (F-363): each section read and the count of
 * sections not read, by reason. Throws, so nothing is written, when the grid answers an error, a
 * page it says it cut short, a feature that cannot be keyed or a section twice.
 */
export async function fetchSections(area, site) {
  const sections = [];
  const unread = noneUnread();
  const refused = [];
  const seen = new Set();
  for (let n = 0; ; n += 1) {
    if (n >= MAX_PAGES)
      throw new Error(`More than ${String(MAX_PAGES)} pages of sections; nothing was written.`);
    const body = new URLSearchParams({
      // A section itself, not the road allowances beside it.
      where: "RA = ' '",
      geometry: `${String(area.west)},${String(area.south)},${String(area.east)},${String(area.north)}`,
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'M,RGE,TWP,SEC,SHAPE.STArea()',
      returnGeometry: 'true',
      outSR: '4326',
      geometryPrecision: '5',
      orderByFields: 'OBJECTID',
      resultOffset: String(n * PAGE),
      resultRecordCount: String(PAGE),
      f: 'geojson',
    });
    const answer = await (await site.get(SECTIONS_URL, { method: 'POST', body })).json();
    checkAnswer(answer, 'sections');
    if (cutShort(answer) && answer.features.length < PAGE) {
      throw new Error(`The township grid cut page ${String(n + 1)} short; nothing was written.`);
    }
    const page = readSectionFeatures(answer.features, n, seen);
    sections.push(...page.sections);
    refused.push(...page.refused);
    for (const reason of Object.keys(unread)) unread[reason] += page.unread[reason];
    if (answer.features.length < PAGE) break;
    await site.sleep(300);
  }
  refuse(refused, 'feature(s)');
  if (sections.length === 0) throw new Error('No sections in the area; nothing was written.');
  return { sections, unread };
}

/** The grid's query for these sections by their numbers alone, integers only (F-364). */
function numbersWhere(batch) {
  return `RA = ' ' AND (${batch
    .map(
      ([m, rge, twp, sec]) =>
        `(M=${String(m)} AND RGE=${String(rge)} AND TWP=${String(twp)} AND SEC=${String(sec)})`,
    )
    .join(' OR ')})`;
}

/** A count of the grid's statistics, as it answers it: an integer, or null. */
function integerOf(value) {
  return Number.isInteger(value) ? value : null;
}

/** An area of the grid's statistics: a positive finite number, or null. */
function areaOfStatistic(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * One answer of the grid's counts of legal subdivisions, by section (F-364): each section's
 * `SectionInventory`, or null when a value of it is not a number of the form expected. A group
 * whose numbers cannot be read, a section twice in the answer, or one not among `asked` (when
 * given) is refused, named by the answer's name and position only.
 */
export function readInventoryFeatures(features, name, asked) {
  const inventory = new Map();
  const refused = [];
  features.forEach((feature, i) => {
    const where = `${name}, group ${String(i + 1)}`;
    const a = feature?.attributes ?? {};
    const numbers = sectionNumbers(a);
    if (!numbers) {
      refused.push(`${where} (numbers not readable)`);
      return;
    }
    const key = numbers.join('-');
    if (inventory.has(key)) {
      refused.push(`${where} (a section counted twice)`);
      return;
    }
    if (asked && !asked.has(key)) {
      refused.push(`${where} (a section not asked)`);
      return;
    }
    const value = {
      count: integerOf(a.N),
      lowest: integerOf(a.LO),
      highest: integerOf(a.HI),
      numberSum: integerOf(a.LSUM),
      smallest: areaOfStatistic(a.AMIN),
      largest: areaOfStatistic(a.AMAX),
      area: areaOfStatistic(a.ASUM),
    };
    inventory.set(key, Object.values(value).every((v) => v !== null) ? value : null);
  });
  return { inventory, refused };
}

/** The grid's counts of legal subdivisions for one query (F-364). */
async function askCounts(site, params) {
  const body = new URLSearchParams({
    ...params,
    outStatistics: INVENTORY_STATISTICS,
    groupByFieldsForStatistics: 'M,RGE,TWP,SEC',
    f: 'json',
  });
  const answer = await (await site.get(LSDS_URL, { method: 'POST', body })).json();
  checkAnswer(answer, 'counts');
  return answer;
}

/**
 * What the grid counts of the legal subdivisions of each section given (F-364, F-364-D1-01):
 * first square by square of the area (`TILE` degrees, a square the grid cuts short halved, at
 * most `MAX_SPLITS` times), then, for a section counted in more than one square or in none (its
 * subdivisions in several squares, or outside the area), by its numbers. A section in no answer
 * has no inventory, so it is placed from its subdivisions. Throws, so nothing is written, on an
 * error, a group refused or a square still cut short.
 */
export async function fetchInventory(area, sections, site) {
  const found = new Map();
  const refused = [];
  const squares = [];
  for (let x = area.west; x < area.east; x += TILE) {
    for (let y = area.south; y < area.north; y += TILE) {
      squares.push({
        box: [x, y, Math.min(x + TILE, area.east), Math.min(y + TILE, area.north)],
        depth: 0,
      });
    }
  }
  let asked = 0;
  while (squares.length > 0) {
    const { box, depth } = squares.shift();
    if (asked > 0) await site.sleep(300);
    asked += 1;
    const answer = await askCounts(site, {
      where: "RA = ' '",
      geometry: box.map(String).join(','),
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
    });
    if (cutShort(answer) || answer.features.length >= PAGE) {
      if (depth >= MAX_SPLITS) {
        throw new Error(
          'The township grid cut a count of subdivisions short; nothing was written.',
        );
      }
      const [w, s, e, n] = box;
      const mx = (w + e) / 2;
      const my = (s + n) / 2;
      for (const half of [
        [w, s, mx, my],
        [mx, s, e, my],
        [w, my, mx, n],
        [mx, my, e, n],
      ]) {
        squares.push({ box: half, depth: depth + 1 });
      }
      continue;
    }
    const read = readInventoryFeatures(answer.features, `square ${String(asked)}`, null);
    refused.push(...read.refused);
    for (const [key, value] of read.inventory) {
      found.set(key, [...(found.get(key) ?? []), value]);
    }
  }
  refuse(refused, 'count(s)');
  const inventory = new Map();
  const again = [];
  for (const section of sections) {
    const counts = found.get(section.key);
    if (counts?.length === 1) inventory.set(section.key, counts[0]);
    else again.push(section);
  }
  for (let i = 0; i < again.length; i += COUNT_BATCH) {
    const batch = again.slice(i, i + COUNT_BATCH);
    await site.sleep(300);
    const answer = await askCounts(site, { where: numbersWhere(batch.map((b) => b.numbers)) });
    if (cutShort(answer)) {
      throw new Error('The township grid cut a count of subdivisions short; nothing was written.');
    }
    const name = `count ${String(i / COUNT_BATCH + 1)}`;
    const read = readInventoryFeatures(answer.features, name, new Set(batch.map((b) => b.key)));
    refused.push(...read.refused);
    for (const [key, value] of read.inventory) inventory.set(key, value);
  }
  refuse(refused, 'count(s)');
  return inventory;
}

/**
 * One answer of the grid's legal subdivisions read (F-364): for each section, its subdivisions
 * by number with their outlines, and the sections with one not read (`readSectionOutline`). A
 * feature whose numbers cannot be read, of a section not asked, or a subdivision twice is
 * refused, named by the answer's name and position only (F-363-D1-03).
 */
export function readLsdFeatures(features, name, asked) {
  const lsds = new Map();
  const unreadable = new Set();
  const refused = [];
  features.forEach((feature, i) => {
    const where = `${name}, feature ${String(i + 1)}`;
    const p = feature?.properties ?? {};
    const numbers = sectionNumbers(p);
    if (!numbers || !Number.isInteger(p.LS) || p.LS < 1 || p.LS > 16) {
      refused.push(`${where} (numbers not readable)`);
      return;
    }
    const key = numbers.join('-');
    if (!asked.has(key)) {
      refused.push(`${where} (a section not asked)`);
      return;
    }
    const of = lsds.get(key) ?? new Map();
    lsds.set(key, of);
    if (of.has(p.LS)) {
      refused.push(`${where} (a subdivision answered twice)`);
      return;
    }
    const read = readSectionOutline(feature?.geometry);
    if (typeof read === 'string') {
      unreadable.add(key);
      of.set(p.LS, null);
    } else of.set(p.LS, read.ring);
  });
  return { lsds, unreadable, refused };
}

/**
 * The legal subdivisions of the sections given, read from the grid (F-364, F-364-D1-02): in
 * batches of `LSD_BATCH` sections, each batch counted and then read by the sections' numbers.
 * A section's subdivisions are kept only when every one is read and they are those the grid
 * counts, as many and their numbers summing the same; otherwise the section is not read
 * (null), never drawn from a part of its subdivisions. Throws, so nothing is written, on an
 * error, an answer cut short or a feature refused.
 */
export async function fetchSubdivisions(sections, site) {
  const out = new Map();
  const refused = [];
  for (let i = 0; i < sections.length; i += LSD_BATCH) {
    const batch = sections.slice(i, i + LSD_BATCH);
    const name = `batch ${String(i / LSD_BATCH + 1)}`;
    const keys = new Set(batch.map((b) => b.key));
    const where = numbersWhere(batch.map((b) => b.numbers));
    await site.sleep(300);
    const counted = await askCounts(site, { where });
    if (cutShort(counted)) {
      throw new Error('The township grid cut a count of subdivisions short; nothing was written.');
    }
    const counts = readInventoryFeatures(counted.features, name, keys);
    refused.push(...counts.refused);
    await site.sleep(300);
    const body = new URLSearchParams({
      where,
      outFields: 'M,RGE,TWP,SEC,LS',
      returnGeometry: 'true',
      outSR: '4326',
      geometryPrecision: '5',
      orderByFields: 'OBJECTID',
      resultRecordCount: String(PAGE),
      f: 'geojson',
    });
    const answer = await (await site.get(LSDS_URL, { method: 'POST', body })).json();
    checkAnswer(answer, 'subdivisions');
    if (cutShort(answer) || answer.features.length >= PAGE) {
      throw new Error(`The township grid cut ${name} of subdivisions short; nothing was written.`);
    }
    const read = readLsdFeatures(answer.features, name, keys);
    refused.push(...read.refused);
    for (const { key } of batch) {
      const count = counts.inventory.get(key);
      const lsds = read.lsds.get(key);
      const matches =
        count !== undefined &&
        count !== null &&
        lsds !== undefined &&
        !read.unreadable.has(key) &&
        lsds.size === count.count &&
        [...lsds.keys()].reduce((sum, n) => sum + n, 0) === count.numberSum;
      out.set(key, matches ? [...lsds].sort(([a], [b]) => a - b) : null);
    }
  }
  refuse(refused, 'feature(s)');
  return out;
}

/**
 * The file `sections` writes (F-363, F-364): every section touching the area, one line each,
 * `[key, value]` in the grid's order: null for a section not read; its four corners for one
 * placed by them (`placedByCorners`); `{ outline, lsds }` for one placed from its legal
 * subdivisions, each `[number, ring]` in order of number. Counts for the log.
 */
export async function fetchGrid(area, site) {
  const { sections, unread } = await fetchSections(area, site);
  const readable = sections.filter((s) => s.outline !== null);
  const inventory = await fetchInventory(area, readable, site);
  const uneven = readable.filter(
    (s) => !placedByCorners(s.outline, s.area, inventory.get(s.key) ?? undefined),
  );
  const subdivided = await fetchSubdivisions(uneven, site);
  const lines = [];
  let notMatching = 0;
  for (const s of sections) {
    let value = null;
    if (s.outline === null) value = null;
    else if (!subdivided.has(s.key)) value = s.outline.corners;
    else {
      const lsds = subdivided.get(s.key);
      if (lsds === null) notMatching += 1;
      else value = { outline: s.outline.ring, lsds };
    }
    lines.push(JSON.stringify([s.key, value]));
  }
  return {
    lines,
    unread,
    byCorners: readable.length - uneven.length,
    bySubdivisions: uneven.length - notMatching,
    notMatching,
  };
}

async function mainSections(argv) {
  const [west, south, east, north, out] = argv;
  const area = areaOf(west, south, east, north);
  if (!area || !out) fail(usage(), 2);
  const grid = await fetchGrid(area, { get, sleep });
  const { lines, unread } = grid;
  writeFileSync(out, `${lines.join('\n')}\n`);
  const notRead = unread.pieces + unread.holes + unread['no-area'] + unread['not-readable'];
  console.error(
    `Sections: ${String(lines.length)} in the area, ${String(notRead)} of them not read (${String(unread.pieces)} in several pieces, ${String(unread.holes)} with land cut out, ${String(unread['no-area'])} enclosing no area, ${String(unread['not-readable'])} in another form); a parcel on one refuses the load.`,
  );
  console.error(
    `Placed by their corners: ${String(grid.byCorners)}; from the grid's own legal subdivisions: ${String(grid.bySubdivisions)}; not read, their subdivisions not as the grid counts them: ${String(grid.notMatching)}.`,
  );
}

/** A value for COPY's CSV format: empty for null, quoted otherwise, always on one line. */
function csv(value) {
  if (value === null || value === undefined) return '';
  return `"${String(value)
    .replace(/[\r\n]+/g, ' ')
    .replaceAll('"', '""')}"`;
}

/** A ring of the file `sections` writes: closed, enclosing an area, every point in Alberta. */
function fileRing(ring) {
  if (!Array.isArray(ring)) return null;
  const read = readSectionOutline({ type: 'Polygon', coordinates: [ring] });
  if (typeof read === 'string') return null;
  const inAlberta = read.ring.every(
    ([x, y]) => x >= ALBERTA.west && x <= ALBERTA.east && y >= ALBERTA.south && y <= ALBERTA.north,
  );
  return inAlberta ? read.ring : null;
}

/** A section's value in the file `sections` writes, as `placeParcel` takes it; null if not. */
function fileSection(value) {
  if (Array.isArray(value)) {
    const ok =
      value.length === 4 &&
      value.every(
        (c) =>
          Array.isArray(c) &&
          c.length === 2 &&
          c[0] >= ALBERTA.west &&
          c[0] <= ALBERTA.east &&
          c[1] >= ALBERTA.south &&
          c[1] <= ALBERTA.north,
      );
    return ok ? value : null;
  }
  // Placed from its legal subdivisions (F-364): its outline, and at least one subdivision,
  // numbered 1 to 16, each once.
  if (typeof value !== 'object' || value === null) return null;
  if (Object.keys(value).length !== 2 || !Array.isArray(value.lsds)) return null;
  const outline = fileRing(value.outline);
  if (!outline || value.lsds.length === 0) return null;
  const lsds = new Map();
  for (const entry of value.lsds) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [n, ring] = entry;
    if (!Number.isInteger(n) || n < 1 || n > 16 || lsds.has(n)) return null;
    const read = fileRing(ring);
    if (!read) return null;
    lsds.set(n, read);
  }
  return { outline, lsds };
}

/**
 * The sections `sections` wrote: each key's four corners or its legal subdivisions (F-364),
 * and the keys whose outline was not read (F-363), each key once.
 */
function readSections(file) {
  const sections = new Map();
  const unread = new Set();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line === '') continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      row = null;
    }
    const [key, value] = Array.isArray(row) ? row : [];
    const section = value === null ? null : fileSection(value);
    const ok =
      Array.isArray(row) &&
      row.length === 2 &&
      typeof key === 'string' &&
      /^[4-6]-\d{1,2}-\d{1,3}-\d{1,2}$/.test(key) &&
      !sections.has(key) &&
      !unread.has(key) &&
      (value === null || section !== null);
    if (!ok) fail('A section is not in the form "sections" writes; nothing was loaded.', 2);
    if (section === null) unread.add(key);
    else sections.set(key, section);
  }
  return { sections, unread };
}

/**
 * The PDF links `fetch` kept, for the sales given: only dates, kinds and paths in the form the
 * department's page writes them; anything else in the file is left out.
 */
function readDocuments(dir, sales) {
  const file = join(dir, DOCUMENTS_FILE);
  if (!existsSync(file)) return {};
  let read;
  try {
    read = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    fail('The list of PDF links is not in the form "fetch" writes; nothing was loaded.', 2);
  }
  const documents = {};
  for (const date of sales) {
    const links = read?.[date];
    const kept = {};
    if (saleDocumentPath(links?.notice)) kept.notice = links.notice;
    if (saleDocumentPath(links?.results)) kept.results = links.results;
    if (Object.keys(kept).length > 0) documents[date] = kept;
  }
  return documents;
}

/**
 * The sale files fetch listed, each read whole: the list must be fetch's, every file on it in
 * <dir>, no other sale file beside them, and each one a whole sale file (F-334). Anything else
 * refuses the load before any SQL is written.
 */
function readSaleFiles(dir) {
  let listed;
  try {
    listed = JSON.parse(readFileSync(join(dir, LISTED_FILE), 'utf8'));
  } catch {
    fail(
      'The list of sale files is missing or not in the form "fetch" writes; nothing was loaded.',
      2,
    );
  }
  if (
    !Array.isArray(listed) ||
    listed.length === 0 ||
    !listed.every((name) => typeof name === 'string' && SALE_NAME.test(name)) ||
    new Set(listed).size !== listed.length
  ) {
    fail('The list of sale files is not in the form "fetch" writes; nothing was loaded.', 2);
  }
  const names = new Set(listed);
  for (const file of readdirSync(dir)) {
    const name = file.replace(/\.xml$/, '');
    if (file.endsWith('.xml') && !names.has(name)) {
      fail(
        `A sale file not on the list is among the files (${SALE_NAME.test(name) ? name : 'unnamed'}); nothing was loaded.`,
        2,
      );
    }
  }
  const notices = new Map();
  const results = new Map();
  for (const name of [...names].sort()) {
    const path = join(dir, `${name}.xml`);
    if (!existsSync(path)) fail(`The listed sale file ${name} is missing; nothing was loaded.`, 2);
    const text = readFileSync(path, 'utf8');
    const problem = saleFileProblem(name, text);
    if (problem) fail(`The sale file ${name} cannot be loaded: ${problem}; nothing was loaded.`, 2);
    if (name.endsWith('PON')) notices.set(name.slice(0, 8), parseSaleNotice(text));
    else results.set(name.slice(0, 8), parseSaleResults(text));
  }
  return { listed: names.size, notices, results };
}

/**
 * A parcel's restrictions as the database keeps them (F-555): each code with the land it
 * covers, and the shape of the land with no surface access. A portion of a piece of land has no
 * outline in the notice, so it is listed and not drawn; `whole` says whether the shape is all.
 */
function conditionsOf(parcel, notice, sections) {
  const codes = parcel.restrictions.slice(0, 60);
  if (codes.length === 0) return { entries: null, closed: null, whole: null };
  const own = new Set(parcel.lands);
  const closed = new Set();
  let whole = null;
  const entries = codes.map((code) => {
    const covered = parcel.conditionLands.get(code);
    const means = notice.conditions.get(code);
    if (means && surfaceAccess(means.access) === 'closed') {
      whole ??= true;
      if (!covered || covered.part.length > 0 || covered.land.length === 0) whole = false;
      for (const key of covered?.land ?? []) closed.add(key);
    }
    if (!covered || covered.land.length + covered.part.length === 0) return { code };
    const all =
      !parcel.portion &&
      covered.part.length === 0 &&
      covered.land.length === own.size &&
      covered.land.every((key) => own.has(key));
    return all ? { code, all } : { code, land: covered.land, part: covered.part };
  });
  const placed = closed.size > 0 ? placeParcel([...closed], sections) : null;
  const drawn = placed?.shape.filter(([ring]) => ringHasArea(ring)) ?? [];
  if (
    closed.size > 0 &&
    (!placed ||
      placed.placed < placed.of ||
      placed.approximate ||
      drawn.length < placed.shape.length)
  )
    whole = false;
  return { entries, closed: drawn.length > 0 ? packLandShape(drawn) : null, whole };
}

function mainSql(argv) {
  const [dir, sectionsFile, west, south, east, north, grainBytes] = argv;
  const area = areaOf(west, south, east, north);
  const bytes = /^\d{1,15}$/.test(grainBytes ?? '') ? Number(grainBytes) : Number.NaN;
  if (!dir || !sectionsFile || !area || !Number.isSafeInteger(bytes)) fail(usage(), 2);
  const { sections, unread } = readSections(sectionsFile);
  const files = readSaleFiles(dir);

  // Joined by contract within a sale. Three things the department's own files hold (seen in
  // them, 2026-12-01) are counted and named by file, not refused (F-334-D1-03): results in the
  // first year loaded whose notice was listed the year before; results matching no contract of
  // their notice; a held sale's contracts with no result. Results of a later year with no
  // notice on the list are a notice lost, and refuse the load.
  const firstYear = Math.min(
    ...[...files.notices.keys(), ...files.results.keys()].map((d) => Number(d.slice(0, 4))),
  );
  const results = new Map();
  const unjoined = [];
  const unmatched = [];
  const noResult = [];
  for (const [day, sale] of files.results) {
    const notice = files.notices.get(day);
    if (!notice && Number(day.slice(0, 4)) !== firstYear) {
      fail(`The results ${day}PSR have no notice on the list; nothing was loaded.`, 2);
    }
    if (!notice) {
      unjoined.push(`${day}PSR`);
      continue;
    }
    const contracts = new Set(notice.parcels.map((p) => p.contractNo));
    const other = sale.parcels.filter((p) => !contracts.has(p.contractNo)).length;
    if (other > 0) unmatched.push(`${day}PSR ${String(other)}`);
    const sold = new Map(sale.parcels.map((p) => [p.contractNo, p]));
    const missing = notice.parcels.filter(
      (p) => p.lands.length > 0 && !sold.has(p.contractNo),
    ).length;
    if (missing > 0) noResult.push(`${day}PON ${String(missing)}`);
    results.set(sale.saleDate, sold);
  }
  const rows = [];
  const sales = [];
  // What each restriction of the parcels kept means, once a sale; and those with no meaning in
  // their notice, counted and named by file, never refused: the code is still shown (F-555).
  const conditionRows = [];
  const unexplained = [];
  let outside = 0;
  // A parcel with land on a section whose outline was not read refuses the load (F-363; the
  // owner, 2026-12-01): its shape would be wrong, or it would be counted outside the area.
  let onUnread = 0;
  const salesOnUnread = new Set();
  // So does a parcel any part of which, placed and rounded, encloses no area (F-363-R1-02).
  let noArea = 0;
  const salesNoArea = new Set();
  for (const day of [...files.notices.keys()].sort()) {
    const notice = files.notices.get(day);
    sales.push(notice.saleDate);
    const sold = results.get(notice.saleDate);
    const seen = new Set();
    const used = new Set();
    for (const parcel of notice.parcels) {
      if (seen.has(parcel.contractNo) || parcel.lands.length === 0) continue;
      seen.add(parcel.contractNo);
      const onSectionUnread = parcel.lands.some((key) => {
        const part = landKeyPart(key);
        return part !== null && unread.has(sectionKey(part));
      });
      if (onSectionUnread) {
        onUnread += 1;
        salesOnUnread.add(day);
        continue;
      }
      const placed = placeParcel(parcel.lands, sections);
      if (placed && placed.shape.some(([ring]) => !ringHasArea(ring))) {
        noArea += 1;
        salesNoArea.add(day);
        continue;
      }
      // The shape as whole numbers (F-310).
      const packed = placed ? packLandShape(placed.shape) : null;
      if (!placed || !packed) {
        outside += 1;
        continue;
      }
      const result = sold?.get(parcel.contractNo);
      const [w, s, e, n] = placed.bounds;
      const { entries, closed, whole } = conditionsOf(parcel, notice, sections);
      for (const entry of entries ?? []) used.add(entry.code);
      rows.push(
        [
          notice.saleDate,
          parcel.contractNo,
          parcel.contractType?.slice(0, 20),
          parcel.region?.slice(0, 40),
          parcel.hectares,
          parcel.zone,
          parcel.lands.join(' ').slice(0, 8000),
          parcel.portion || placed.placed < placed.of || placed.approximate ? 't' : 'f',
          result?.status,
          result?.bonus,
          result?.dollarsPerHectare,
          result?.buyers,
          parcel.restrictions.slice(0, 60).join(' ') || null,
          parcel.reversionZones.slice(0, 120).join(' ') || null,
          parcel.tractRights.length > 0 ? JSON.stringify(parcel.tractRights) : null,
          `(${String(e)},${String(n)}),(${String(w)},${String(s)})`,
          `{${packed.path.join(',')}}`,
          `{${packed.rings.join(',')}}`,
          entries ? JSON.stringify(entries) : null,
          closed ? `{${closed.path.join(',')}}` : null,
          closed ? `{${closed.rings.join(',')}}` : null,
          whole === null ? null : whole ? 't' : 'f',
        ]
          .map(csv)
          .join(','),
      );
    }
    let without = 0;
    for (const code of [...used].sort()) {
      const means = notice.conditions.get(code);
      if (means)
        conditionRows.push([notice.saleDate, code, means.says, means.access].map(csv).join(','));
      else without += 1;
    }
    if (without > 0) unexplained.push(`${day}PON ${String(without)}`);
  }
  if (onUnread > 0) {
    fail(
      `${String(onUnread)} parcel(s) of ${String(salesOnUnread.size)} sale(s) lie on a section whose outline the township grid answers in a form not read (F-363); nothing was loaded.`,
      2,
    );
  }
  if (noArea > 0) {
    fail(
      `${String(noArea)} parcel(s) of ${String(salesNoArea.size)} sale(s) would be drawn with a part enclosing no area (F-363); nothing was loaded.`,
      2,
    );
  }
  if (sales.length === 0) fail('No sale notice is on the list; nothing was loaded.', 2);
  if (rows.length === 0) fail('No parcel of any sale lies in the area; nothing was loaded.', 2);
  sales.sort();
  console.error(
    `Land sales: ${String(files.listed)} files listed and read; ${String(sales.length)} sales from ${sales[0]} to ${sales[sales.length - 1]}, ${String(results.size)} results files; ${String(rows.length)} parcels in the area, ${String(outside)} outside it.`,
  );
  const named = (list) => (list.length > 0 ? list.join(', ') : 'none');
  console.error(
    `Results of the first year with no notice on the list: ${named(unjoined)}. Results matching no contract of their notice: ${named(unmatched)}. Contracts of a held sale with no result: ${named(noResult)}.`,
  );

  console.error(
    `Meanings of restrictions: ${String(conditionRows.length)}. Codes with no meaning in their notice: ${named(unexplained)}.`,
  );
  // Codes and not one meaning: the notices are no longer written as they are read here.
  if (conditionRows.length === 0 && unexplained.length > 0)
    fail('No notice explains any of its restrictions; nothing was loaded.', 2);

  const columns =
    'sale_date, contract_no, contract_type, region, hectares, zone, land, inexact, status, bonus, dollars_per_hectare, buyers, restrictions, reversion_zones, tract_rights, bounds, path, rings, conditions, closed_path, closed_rings, closed_whole';
  const documents = readDocuments(dir, sales);
  const out = [
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    "select set_config('statement_timeout', '15min', true);",
    // Emptied at once (and put back if the load fails): a delete would leave the old rows
    // as dead weight that the size guard counts. The old copy's files stay on disk until the
    // commit and are counted by pg_database_size until then: its size, taken first, is left
    // out of the guard below (F-310), or a load that makes the table smaller could be refused.
    "select set_config('petro.load_freed', (pg_total_relation_size('petro.land_sale_parcels') + pg_total_relation_size('petro.land_sale_conditions'))::text, true);",
    // Every parcel on show, with whether it has a result, kept aside: the new copy must still
    // hold each sale (F-334-2-D1-01), each parcel (F-334-2-R1-01) and each result (F-334-R1-01,
    // R1-02). A run from a later first year, a notice lost, a section of the grid not read, a
    // results file lost or a result that no longer joins its contract would otherwise drop it.
    'create temporary table land_sale_parcels_before on commit drop as select sale_date, contract_no, status is not null as had_result from petro.land_sale_parcels;',
    'truncate petro.land_sale_parcels, petro.land_sale_conditions;',
    `copy petro.land_sale_parcels (${columns}) from stdin with (format csv);`,
  ];
  const flush = () => {
    writeSync(1, `${out.join('\n')}\n`);
    out.length = 0;
  };
  flush();
  for (let i = 0; i < rows.length; i += 2000) {
    out.push(...rows.slice(i, i + 2000));
    flush();
  }
  out.push(
    '\\.',
    'copy petro.land_sale_conditions (sale_date, code, says, access) from stdin with (format csv);',
    ...conditionRows,
    '\\.',
    'insert into petro.land_sale_loads (source_url, first_sale, last_sale, west, south, east, north, sales, parcels, documents)',
    // Only dates and paths of the department's own form are in it: no quote can be.
    `values ('${PAGE_URL}', '${sales[0]}', '${sales[sales.length - 1]}', ${String(area.west)}, ${String(area.south)}, ${String(area.east)}, ${String(area.north)}, ${String(sales.length)}, ${String(rows.length)}, '${JSON.stringify(documents).replaceAll("'", "''")}'::jsonb)`,
    // Its number, printed before the commit: a run can fail after it (the connection lost), so
    // the owner checks for it before any retry (as frac, F-333-2-D1-03).
    "returning 'Load ' || id || ' awaiting commit; if this run fails, check whether petro.land_sale_loads has load ' || id || ' before any retry.' as load;",
    // What the load keeps and loses, counts only, so the run's log says why a refusal below
    // came (the log shows a refusal's code alone).
    'create temporary table land_sale_lost on commit drop as select b.sale_date, b.contract_no, b.had_result, p.contract_no is null as parcel_lost, b.had_result and p.status is null as result_lost, not exists (select 1 from petro.land_sale_parcels s where s.sale_date = b.sale_date) as sale_lost from land_sale_parcels_before b left join petro.land_sale_parcels p on p.sale_date = b.sale_date and p.contract_no = b.contract_no;',
    "select format('Sales on show before this load: %s; lost by it: %s. Parcels on show before it: %s; lost by it: %s. Results on show before it: %s; lost by it: %s.', (select count(distinct sale_date) from land_sale_lost), (select count(distinct sale_date) from land_sale_lost where sale_lost), (select count(*) from land_sale_lost), (select count(*) from land_sale_lost where parcel_lost), (select count(*) from land_sale_lost where had_result), (select count(*) from land_sale_lost where result_lost)) as kept;",
    // Each refuses the load with its own code, the last good load staying: a sale on show of
    // which the new copy holds no parcel (PL002: a later first year, a notice lost; a narrower
    // reload is never made by accident, the owner, 2026-12-01, F-362); a parcel on show the new
    // copy lacks (PL004: a section not read, a contract gone from a notice; a withdrawal by the
    // department is for the owner to see first); a result on show the new copy lacks (PL001: a
    // results file lost, a result no longer joining its contract). Named by count and the
    // earliest sale only.
    ...[
      [
        'sale_lost',
        'Sales: % parcel(s) of sales on show, the earliest of the sale of %, would be lost by this load',
        'PL002',
      ],
      [
        'parcel_lost',
        'Parcels: % parcel(s) on show, the earliest of the sale of %, would be lost by this load',
        'PL004',
      ],
      [
        'result_lost',
        'Results: % result(s) on show, the earliest of the sale of %, would be lost by this load',
        'PL001',
      ],
    ].flatMap(([column, message, code]) => [
      'do $$',
      'declare',
      '  lost bigint;',
      '  earliest date;',
      'begin',
      `  select count(*), min(sale_date) into lost, earliest from land_sale_lost where ${column};`,
      '  if lost > 0 then',
      `    raise exception '${message}; nothing was loaded.', lost, earliest using errcode = '${code}';`,
      '  end if;',
      'end',
      '$$;',
    ]),
    // Its files, freed at the commit, are left out of the guard like the old copy's.
    "select set_config('petro.load_freed', (current_setting('petro.load_freed')::bigint + pg_total_relation_size('land_sale_parcels_before') + pg_total_relation_size('land_sale_lost'))::text, true);",
    'drop table land_sale_parcels_before, land_sale_lost;',
    // Measured inside the transaction, with the new rows written and the old copy's files, freed
    // at the commit, left out: over the guard, nothing stays.
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) - current_setting('petro.load_freed')::bigint + ${String(bytes)} > ${String(BUDGET_BYTES)} then`,
    // Its own code (PL003), so the log tells it from the migration check's (F-334-2-D1-02).
    "    raise exception 'Size guard: grain''s and the oil and gas databases together would pass 450 MB; nothing was loaded.' using errcode = 'PL003';",
    '  end if;',
    'end',
    '$$;',
    'commit;',
    "select count(*) as parcels, count(status) as with_results, min(sale_date) as first_sale, max(sale_date) as last_sale, pg_size_pretty(pg_total_relation_size('petro.land_sale_parcels')) as size, pg_size_pretty(pg_database_size(current_database())) as oil_and_gas_database from petro.land_sale_parcels;",
  );
  flush();
}

/**
 * The area a play's sales are loaded for (F-264): the box around its wells, widened to hold
 * every point of the play's outline, each edge to two decimals outward and no farther than
 * Alberta's. The map shows a play's sales inside its outline, which reaches beyond the wells.
 */
function mainArea(argv) {
  const [west, south, east, north, outlineFile] = argv;
  const box = areaOf(west, south, east, north);
  if (!box || !outlineFile) fail(usage(), 2);
  let outline;
  try {
    outline = JSON.parse(readFileSync(outlineFile, 'utf8'));
  } catch {
    fail('The outline could not be read; no area was worked out.', 2);
  }
  let points = 0;
  const walk = (value) => {
    if (!Array.isArray(value)) return;
    const [x, y] = value;
    if (typeof x === 'number' && typeof y === 'number') {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      box.west = Math.min(box.west, x);
      box.east = Math.max(box.east, x);
      box.south = Math.min(box.south, y);
      box.north = Math.max(box.north, y);
      points += 1;
      return;
    }
    for (const part of value) walk(part);
  };
  for (const feature of Array.isArray(outline?.features) ? outline.features : []) {
    walk(feature?.geometry?.coordinates);
  }
  if (points === 0) fail('The outline has no points; no area was worked out.', 2);
  const out = (edge, limit, round, keep) => keep(limit, round(edge * 100) / 100).toFixed(2);
  console.log(
    [
      out(box.west, ALBERTA.west, Math.floor, Math.max),
      out(box.south, ALBERTA.south, Math.floor, Math.max),
      out(box.east, ALBERTA.east, Math.ceil, Math.min),
      out(box.north, ALBERTA.north, Math.ceil, Math.min),
    ].join(' '),
  );
}

async function main(argv) {
  if (argv[0] === 'fetch') await mainFetch(argv.slice(1));
  else if (argv[0] === 'sections') await mainSections(argv.slice(1));
  else if (argv[0] === 'sql') mainSql(argv.slice(1));
  else if (argv[0] === 'area') mainArea(argv.slice(1));
  else fail(usage(), 2);
}

// Run as a command; imported by its tests, it runs nothing.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
