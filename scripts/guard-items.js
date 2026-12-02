// The tracker's items, one file each (F-371-3): docs/items/F-<n>.md. A pull request writes its own
// item's file, so two pull requests never edit the same lines of the tracker, and nothing is left
// to record after a merge. This file reads them: `parseItem` checks one file's form (the documents'
// size check, scripts/guard-docs.test.js, runs it on every file in CI), and run as a command it
// lists the items:
//
//   node scripts/guard-items.js          the items not done, one line each
//   node scripts/guard-items.js --all    every item
//   node scripts/guard-items.js --next   the number a new item takes
//
// An item's file is a record and holds no rule. It reads the folder only: no network, no git.
import { Buffer } from 'node:buffer';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ITEMS_DIR = 'docs/items';
/** The same pattern as ITEM_PATH (scripts/review-register.js), on the file's name. */
const ITEM_NAME = /^F-([0-9]+)\.md$/;
export const STATUSES = ['To do', 'Under way', 'Done', 'Waits for the owner', 'Needs owner input'];
/** Bytes for a whole file; characters for its longest line and for its title. */
export const ITEM_LIMITS = { bytes: 4_000, line: 1_500, title: 200 };

/**
 * One item's file, read strictly:
 *
 *   # F-<n>: <title>
 *   (an empty line)
 *   - Status: <one of STATUSES>
 *   - Tier: <one line>
 *   (an empty line, then free text)
 *
 * `name` is the file's name within the folder. Returns { id, title, status, problems }; anything
 * unclear is a problem, never interpreted. "Done" means the whole item is done: a pull request
 * that does a part says so in the text and leaves the status (F-371-3-D1-04).
 */
export function parseItem(name, text) {
  const problems = [];
  const number = ITEM_NAME.exec(name)?.[1];
  if (number === undefined) return { problems: [`${name} is not named F-<number>.md.`] };
  const id = `F-${number}`;
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > ITEM_LIMITS.bytes)
    problems.push(`${bytes} bytes; the limit is ${ITEM_LIMITS.bytes}.`);
  // A checkout on Windows may hold CRLF line endings (F-371-3-R1-02); the bytes counted are the file's own.
  const lines = text.split(/\r?\n/);
  const longest = Math.max(...lines.map((line) => line.length));
  if (longest > ITEM_LIMITS.line)
    problems.push(`a line of ${longest} characters; the limit is ${ITEM_LIMITS.line}.`);
  const heading = /^# (F-[0-9]+): (\S.*)$/.exec(lines[0] ?? '');
  let title;
  if (!heading) problems.push(`its first line is not "# ${id}: <title>".`);
  else if (heading[1] !== id) problems.push(`its first line names ${heading[1]}, not ${id}.`);
  else {
    title = heading[2].trimEnd();
    if (title.length > ITEM_LIMITS.title)
      problems.push(`a title of ${title.length} characters; the limit is ${ITEM_LIMITS.title}.`);
  }
  if (lines[1] !== '') problems.push('its second line is not empty.');
  const statusLines = lines.filter((line) => /^- Status:/.test(line));
  const status = /^- Status: (.+)$/.exec(lines[2] ?? '')?.[1];
  if (statusLines.length !== 1 || !STATUSES.includes(status))
    problems.push(
      `its third line is not "- Status: " and one of: ${STATUSES.join(', ')}; or it has more than one Status line.`,
    );
  if (!/^- Tier: \S/.test(lines[3] ?? '') || lines.filter((l) => /^- Tier:/.test(l)).length !== 1)
    problems.push('its fourth line is not "- Tier: <text>", or it has more than one Tier line.');
  if (lines.length > 4 && lines[4] !== '') problems.push('its fifth line is not empty.');
  return { id, title, status, problems };
}

/** Every entry of the folder, parsed, in the order of the numbers; a folder that is missing has none. */
export function readItems(dir) {
  let names;
  try {
    names = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return names
    .map((entry) => {
      if (!entry.isFile() || !ITEM_NAME.test(entry.name))
        return {
          name: entry.name,
          problems: [`${entry.name} is not an item's file (F-<number>.md).`],
        };
      return {
        name: entry.name,
        ...parseItem(entry.name, readFileSync(`${dir}/${entry.name}`, 'utf8')),
      };
    })
    .sort(
      (a, b) =>
        Number(ITEM_NAME.exec(a.name)?.[1] ?? Infinity) -
          Number(ITEM_NAME.exec(b.name)?.[1] ?? Infinity) || (a.name < b.name ? -1 : 1),
    );
}

/**
 * The number a new item takes: one more than the highest among the item files and the `F-<n>` the
 * tracker document names. Files are never removed (scripts/review-gate.js), so a number is never
 * given out twice on one branch; two branches that take the same number add the same path, which
 * git reports as a conflict (docs/AI_WORKFLOW.md §11.4).
 */
export function nextNumber(items, trackerText) {
  const numbers = [
    ...items.map((item) => Number(ITEM_NAME.exec(item.name)?.[1] ?? 0)),
    ...[...(trackerText ?? '').matchAll(/\bF-([0-9]+)/g)].map((m) => Number(m[1])),
  ];
  return Math.max(0, ...numbers) + 1;
}

/** The listing's lines and exit code for a folder. */
export function listing(dir, { all = false } = {}) {
  const items = readItems(dir);
  const bad = items.filter((item) => item.problems.length);
  const lines = items
    .filter((item) => !item.problems.length && (all || item.status !== 'Done'))
    .map((item) => `${item.id} | ${item.status} | ${item.title}`);
  for (const item of bad) lines.push(`${dir}/${item.name}: ${item.problems.join(' ')}`);
  return { lines, code: bad.length ? 1 : 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dir = `${root}${ITEMS_DIR}`;
  const args = process.argv.slice(2);
  if (args.some((arg) => !['--all', '--next'].includes(arg))) {
    console.error('Usage: node scripts/guard-items.js [--all | --next]');
    process.exit(2);
  }
  if (args.includes('--next')) {
    let tracker = '';
    try {
      tracker = readFileSync(`${root}docs/FEATURES.md`, 'utf8');
    } catch {
      // no tracker document: the files alone decide
    }
    console.log(`F-${nextNumber(readItems(dir), tracker)}`);
  } else {
    const { lines, code } = listing(dir, { all: args.includes('--all') });
    console.log(lines.join('\n'));
    process.exitCode = code;
  }
}
