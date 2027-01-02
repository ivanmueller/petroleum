#!/usr/bin/env node
// Chooses the wells whose monthly production is looked for (F-569-6); run by
// .github/workflows/load-petrinex.yml, before any file is downloaded:
//
//   node --experimental-strip-types scripts/near-production.js <wells.json> <uwis.txt>
//
// <wells.json> is one document, read from the database in one statement: every well of
// petro.st37_wells, the circles loaded around the parcels on sale, and the first month any production
// load read. It writes the wells to look for to <uwis.txt>, one a line, and prints the formation the load
// is labelled with: the one they are all of, else "-" (F-331-2-R1-02).
//
// Every well loaded for its play is looked for. Of those loaded only for lying near a parcel, those a
// parcel's page asks for (apps/console/src/parcel/chosen.ts; the owner, 2027-01-02) and no others, as
// production is kept for ever: around each parcel, the closest 24 of each zone, whose latest rates are
// listed, and the closest 24 of each started in the months loaded, which are compared (F-575). Those
// whose pool is placed in no zone, or that have none, are a group as a zone's are: they are listed apart
// (F-576). A commingled pool's are in none: its one volume is of several zones.
//
// The zones under a parcel are not known here, and some pools' zone depends on them (the Montney's). So
// the 24 are taken of each group of wells that are always settled alike (zonesOfWellPool): a zone's wells
// are some of those groups whole, and its closest 24 are among theirs.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import './domain-imports.js';

const { isCommingledPool, isProducer, kilometresApart } =
  await import('../packages/domain/src/st37.ts');
const { wellTypeOf, zonesOfWellPool } = await import('../packages/domain/src/wellMonths.ts');

/** WELLS_ASKED of the page (chosen.ts): a test holds the two together. */
export const WELLS_ASKED = 24;
/** NEAR_KM of the page: how far around a parcel it looks. */
export const NEAR_KM = 10;
const UWI = /^[0-9A-Z]{2}\/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]\/[0-9A-Z]$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const FORMATION = /^[a-z][a-z_]{1,39}$/;

const textOrNull = (v) => v === null || typeof v === 'string';
const isWell = (w) =>
  UWI.test(w?.uwi) &&
  [w.lon, w.lat].every(Number.isFinite) &&
  (w.formation === null || FORMATION.test(w.formation)) &&
  typeof w.near === 'boolean' &&
  typeof w.class === 'string' &&
  [w.type, w.fluid, w.poolName].every(textOrNull) &&
  (w.spud === null || DATE.test(w.spud)) &&
  (w.poolCode === null || Number.isInteger(w.poolCode));
const isCircle = (c) =>
  [c?.lon, c?.lat, c?.km].every(Number.isFinite) && c.km >= NEAR_KM && c.km <= 50;

/**
 * The first months the page may compare from: the earliest any load read, this run's with it. This run
 * starts at the first month Petrinex still gives, from January of the fifth year before to January of the
 * fourth, which is not known yet (F-569-6-D1-01, R1-01). One month, once any load began before those.
 */
export function startsFrom(from, year) {
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const first = [...months.map((m) => `${String(year - 5)}-${m}`), `${String(year - 4)}-01`];
  return [...new Set(first.map((m) => (from !== null && from < m ? from : m)))];
}

/** The wells around the circles that a page may ask for, by their identifiers. */
export function askedNear(wells, circles, starts) {
  const read = wells.flatMap((w) => {
    if (!isProducer({ statusClass: w.class, statusType: w.type })) return [];
    if (wellTypeOf(w.fluid) === null) return [];
    if (isCommingledPool(w.poolName)) return [];
    // Empty for a pool placed nowhere, wherever it lies: never settled, so a group of its own.
    const zones = zonesOfWellPool(w);
    const began = starts.filter((m) => w.spud !== null && w.spud >= `${m}-01`);
    // What it takes a place in: its group's wells, and those of them with a start, for each start. The
    // closest 24 of several zones together are among the closest 24 of each one's own.
    const lists = ['any', ...began].map((m) => `${m} ${zones.join(',')}`);
    return [{ uwi: w.uwi, at: [w.lon, w.lat], lists }];
  });
  const asked = new Set();
  for (const { lon, lat, km } of circles) {
    // A little over in degrees, so that only the wells close by are measured.
    const up = km / 110;
    const across = up / Math.cos(((Math.abs(lat) + up) * Math.PI) / 180);
    const lists = new Map();
    for (const w of read) {
      if (Math.abs(w.at[1] - lat) > up || Math.abs(w.at[0] - lon) > across) continue;
      const away = kilometresApart([lon, lat], w.at);
      if (away > km) continue;
      for (const list of w.lists)
        lists.set(list, [...(lists.get(list) ?? []), { uwi: w.uwi, away }]);
    }
    for (const list of lists.values()) {
      list.sort((a, b) => a.away - b.away);
      // The page's own middle may lie as far from the circle's as the circle is wider than what the
      // page looks at: each distance may then be that much more or less.
      const furthest = (list[WELLS_ASKED - 1]?.away ?? Infinity) + 2 * (km - NEAR_KM) + 1e-6;
      for (const w of list) if (w.away <= furthest) asked.add(w.uwi);
    }
  }
  return asked;
}

/** The wells to look for, sorted, the label, and how many are there only for a parcel. */
export function wellsToLookFor({ wells, circles, from }, year) {
  if (
    !Array.isArray(wells) ||
    !Array.isArray(circles) ||
    !(from === null || MONTH.test(from)) ||
    !wells.every(isWell) ||
    !circles.every(isCircle)
  )
    throw new Error('The wells or the circles are not in the form expected; nothing was loaded.');
  if (wells.length === 0)
    throw new Error('No wells in the oil and gas database: run Load ST37 wells first.');
  if (new Set(wells.map((w) => w.uwi)).size !== wells.length)
    throw new Error('A well is in the list twice; nothing was loaded.');
  const own = (w) => w.formation !== null || !w.near;
  if (circles.length === 0 && !wells.every(own))
    throw new Error('Wells near a parcel, and no parcel; nothing was loaded.');
  const asked = askedNear(wells, circles, startsFrom(from, year));
  const chosen = wells.filter((w) => own(w) || asked.has(w.uwi));
  const kinds = new Set(chosen.map((w) => w.formation));
  const [only] = kinds;
  return {
    uwis: chosen.map((w) => w.uwi).sort(),
    formation: kinds.size === 1 && only ? only : '-',
    near: chosen.filter((w) => !own(w)).length,
    left: wells.length - chosen.length,
  };
}

function main([file, uwisFile]) {
  if (!file || !uwisFile) throw new Error('usage: near-production.js <wells.json> <uwis.txt>');
  let read;
  try {
    read = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // Never the parser's words: they can quote the document.
    throw new Error('The list of wells could not be read; nothing was loaded.');
  }
  const { uwis, formation, near, left } = wellsToLookFor(read ?? {}, new Date().getUTCFullYear());
  if (uwis.length === 0) throw new Error('No wells to look for; nothing was loaded.');
  writeFileSync(uwisFile, `${uwis.join('\n')}\n`);
  // Counts only.
  console.error(
    `${String(uwis.length)} wells to look for (formation: ${formation}), ${String(near)} of them only for a parcel on sale; ${String(left)} near one are not asked for by any page.`,
  );
  process.stdout.write(`${formation}\n`);
}

// Run as a script, not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
