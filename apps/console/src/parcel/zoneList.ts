// docs/design/console/parcel-frame-rights-short-1798797513-18e2.dc.html
// The zones of Rights and geology, kept short (F-566): where a notice offers more than a few, those
// most wells nearby produce from are named, and neighbours among the rest that say the same are one row.

import { ordinary, zoneText } from '../home/names';
import type { ZoneRow } from './ground';

/** Up to this many offered, every one has its own row. */
export const FEW = 6;
/** Of more, this many are named. */
const MOST = 4;

export interface Fold {
  /** From the top down; two at least, offered alike and held alike. */
  rows: ZoneRow[];
  offered: ZoneRow['offered'];
  holders: ZoneRow['holders'];
}
export const isFold = (entry: ZoneRow | Fold): entry is Fold => 'rows' in entry;

const isOffered = (r: ZoneRow) => r.offered !== null && r.offered !== 'none';
const alike = (a: ZoneRow, b: ZoneRow) =>
  a.offered === b.offered && JSON.stringify(a.holders) === JSON.stringify(b.holders);

/** Those with the most wells nearby, from the top down; none until a well is known. */
export const mostWells = (offered: readonly ZoneRow[]): ZoneRow[] =>
  offered
    .filter((r) => (r.wells ?? 0) > 0)
    .sort((a, b) => (b.wells ?? 0) - (a.wells ?? 0) || a.zone - b.zone)
    .slice(0, MOST)
    .sort((a, b) => a.zone - b.zone);

/**
 * Every zone under the parcel, from the top down. `opening` is the one the map opens on: always named.
 * A zone not offered is never folded, and ends a fold: what is offered on each side of it is two things.
 */
export function zoneList(rows: readonly ZoneRow[], opening: number | null): (ZoneRow | Fold)[] {
  const offered = rows.filter(isOffered);
  if (offered.length <= FEW) return [...rows];
  const named = new Set([...mostWells(offered).map((r) => r.zone), opening]);
  const runs: ZoneRow[][] = [];
  let open = false;
  for (const row of rows) {
    const folds = isOffered(row) && !named.has(row.zone);
    const run = runs.at(-1);
    const before = run?.at(-1);
    if (open && folds && run && before && alike(before, row)) run.push(row);
    else runs.push([row]);
    open = folds;
  }
  return runs.flatMap((run): (ZoneRow | Fold)[] => {
    const [first] = run;
    if (!first || run.length === 1) return run;
    return [{ rows: run, offered: first.offered, holders: first.holders }];
  });
}

/**
 * Where some zones lie: from the highest of their tops to the lowest of their bases. They may not fill
 * it, as each zone's middle is of the points that have it: words beside it say "within".
 */
export function depthsOf(rows: readonly ZoneRow[]): { top: number; base: number } | null {
  if (rows.length === 0) return null;
  return {
    top: Math.min(...rows.map((r) => r.depth.middle)),
    base: Math.max(...rows.map((r) => r.depth.middle + r.thickness.middle)),
  };
}

/**
 * What is offered of a parcel's zones, all of them given, fills its depths: each is offered whole, with
 * none not offered between, and starts where the one above it ends.
 */
export function unbroken(all: readonly ZoneRow[]): boolean {
  const first = all.findIndex(isOffered);
  const rows = first < 0 ? [] : all.slice(first, all.map(isOffered).lastIndexOf(true) + 1);
  return rows.every((r, i) => {
    const over = rows[i - 1];
    return (
      r.offered === 'all' &&
      (!over || Math.abs(over.depth.middle + over.thickness.middle - r.depth.middle) < 0.01)
    );
  });
}

/** How thick some zones are together. */
export const thickOf = (rows: readonly ZoneRow[]) =>
  rows.reduce((n, r) => n + r.thickness.middle, 0);

/** "Wells nearby produce from 4 of the 19 zones."; null while that is not known. */
export function wellsLine(offered: readonly ZoneRow[]): string | null {
  const some = offered.filter((r) => (r.wells ?? 0) > 0).length;
  const all = offered.every((r) => r.counted);
  if (some === 0) return all ? 'No well nearby produces from them.' : null;
  return `Wells nearby produce from ${all ? '' : 'at least '}${String(some)} of the ${String(offered.length)} zones.`;
}

/** What the "i" says of the named ones. */
export function namedLine(offered: readonly ZoneRow[], opening: number | null): string {
  const most = mostWells(offered);
  const apart = opening !== null && !most.some((r) => r.zone === opening);
  const map = 'the one the map opens on';
  // Not every well counted: another zone could have more.
  const found = offered.every((r) => r.counted) ? '' : ' found so far';
  const wells =
    most.length === 1
      ? `The zone with wells nearby${found}`
      : `The ${String(most.length)} zones with the most wells${found}`;
  if (most.length === 0) return `Of those offered, only ${map} is listed by name.`;
  return `${wells}${apart ? `, and ${map},` : ''} ${most.length === 1 && !apart ? 'is' : 'are'} listed by name.`;
}

/**
 * The depths the notice itself names, "Everything below the Cardium": read from its words, never from the zones, which
 * say nothing of a depth the model does not have. Null where its tracts differ or its words say more.
 */
export function depthsNamed(words: readonly string[]): string | null {
  const each = new Set(
    words.map((w) =>
      w
        .replace(/;(?=\s|$)/g, ' ')
        .replace(/\s*\(D\d+\)/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    ),
  );
  const [only] = each;
  if (only === undefined || each.size > 1) return null;
  const text = zoneText(only);
  if (!/^(?:All depths|Below |Surface to )/.test(text) || text.includes('exceptions')) return null;
  // To the basement, in the notice's words: nothing under it is left out.
  const below = only.endsWith('TO BASEMENT') ? /^Below (.+?)( top)?$/.exec(text) : null;
  return below
    ? `Everything below the ${below[2] === undefined ? '' : 'top of the '}${below[1] ?? ''}`
    : text;
}

const plain = (text: string) => text.replace(/[;\s]+/g, ' ').trim();
/** The layers not read, where each is a name in the notice's own words; null where any is not. */
export function quotedNames(words: readonly string[], unread: readonly string[]): string[] | null {
  const whole = plain(words.join(' '));
  const names = unread.map(plain);
  return names.length > 0 &&
    names.every((n) => n !== '' && whole.includes(n) && !/PETROLEUM|NATURAL GAS/.test(n))
    ? names
    : null;
}

/** What of a notice was not read, as it is told: `quoted` only where the words are the notice's own. */
export function unreadLine(
  words: readonly string[],
  unread: readonly string[],
  zones: number,
): string {
  if (plain(words.join(' ')) === '')
    return 'No rights are given for this parcel in what is loaded.';
  const names = quotedNames(words, unread);
  const among = `we can’t place among the ${String(zones)} zones here.`;
  return names
    ? `The notice says ${names.map((text) => `“${ordinary(text)}”`).join(' and ')}, which ${among}`
    : `The notice’s words are ones ${among}`;
}
