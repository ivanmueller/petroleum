#!/usr/bin/env node
// The waterflood analysis's local runner (F-523-2). It reads a pilot's well-month table, its well
// list and a facts file, all kept outside the repository, runs the calculations of F-523-1
// (packages/domain/src/waterflood.ts and waterfloodDecline.ts) on each group of wells, and writes
// the results into a new folder outside the repository. Nothing it reads or writes enters Git.
//
//   node --experimental-strip-types scripts/run-waterflood.js draft-facts \
//     --months <well_months.csv> --wells <wells.csv> --out <new folder>
//     writes facts.draft.json: every gap, every start, restart and switch to injection, for the
//     owner to confirm and save as the facts file.
//
//   node --experimental-strip-types scripts/run-waterflood.js run \
//     --months <well_months.csv> --wells <wells.csv> --facts <facts.json> --out <new folder>
//     writes the results (packages/domain/src/waterfloodRun.ts) and manifest.json.
//
// Refused: an output folder that exists, or that is inside this repository or any Git work tree;
// an input file inside them. Every check passes before anything is written; the files are written
// into a staging folder beside the output folder, then renamed into place. Messages name the file,
// line and column, never a value; the console shows counts and paths only.

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { register } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

register(new URL('./waterflood-resolve.js', import.meta.url));

const REPO = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const WINDOWS = process.platform === 'win32';

class Refused extends Error {}

/** The real path of a path that may not exist yet: its nearest existing ancestor's, then the rest. */
export function realPathOf(p) {
  let head = resolve(p);
  const rest = [];
  while (!existsSync(head)) {
    const up = dirname(head);
    if (up === head) break;
    rest.unshift(basename(head));
    head = up;
  }
  return join(realpathSync(head), ...rest);
}

/** Whether `inner` is `outer` or inside it; case ignored where the file system ignores it. */
export function isInside(inner, outer, windows = WINDOWS) {
  const a = windows ? inner.toLowerCase() : inner;
  const b = windows ? outer.toLowerCase() : outer;
  const rel = relative(b, a);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

/**
 * Git's environment for the check: no inherited GIT_* setting (a GIT_DIR or GIT_WORK_TREE would
 * make Git answer about another folder, F-523-2-R2-01), and Git's own words whatever the
 * computer's language.
 */
function gitEnv() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  return { ...env, LC_ALL: 'C', LANGUAGE: 'C' };
}

/** Git's answer when its search for a work tree finds none, and nothing else. */
const GIT_MISS =
  /^fatal: not a git repository \(or any (of the parent directories|parent up to mount point [^)]*)\): \.git$/m;

/**
 * Whether a path is inside a Git work tree: asked of Git from the path's folder (its own when it is
 * a folder), the nearest that exists. Only Git's own "not a git repository" counts as outside;
 * any other failure refuses, so a check that could not run never passes (F-523-2-R1-02).
 */
function inGitTree(p) {
  let dir = existsSync(p) && !statSync(p).isDirectory() ? dirname(p) : p;
  while (!existsSync(dir)) dir = dirname(dir);
  const r = spawnSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], {
    encoding: 'utf8',
    env: gitEnv(),
  });
  if (r.status === 0 && r.stdout.trim() === 'true') return true;
  if (r.status !== 0 && GIT_MISS.test(r.stderr ?? '')) return false;
  if (r.status === 0 && r.stdout.trim() === 'false') return true; // inside a .git folder
  throw new Refused('could not check with Git whether a path is inside a Git work tree');
}

/** Refuses a path inside the repository or any Git work tree. */
export function refuseInRepository(p, what, repo = REPO) {
  const real = realPathOf(p);
  if (isInside(real, repo)) throw new Refused(`${what}: inside the repository`);
  if (inGitTree(real)) throw new Refused(`${what}: inside a Git work tree`);
  return real;
}

function args(argv) {
  const [mode, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i += 2) {
    const k = rest[i];
    const v = rest[i + 1];
    if (!['--months', '--wells', '--facts', '--out'].includes(k) || v === undefined) {
      throw new Refused(
        'usage: run-waterflood.js draft-facts|run --months <csv> --wells <csv> [--facts <json>] --out <new folder>',
      );
    }
    if (k.slice(2) in opts) throw new Refused(`${k} given twice`);
    opts[k.slice(2)] = v;
  }
  const need = mode === 'run' ? ['months', 'wells', 'facts', 'out'] : ['months', 'wells', 'out'];
  if (!['run', 'draft-facts'].includes(mode) || need.some((k) => !(k in opts))) {
    throw new Refused(
      'usage: run-waterflood.js draft-facts|run --months <csv> --wells <csv> [--facts <json>] --out <new folder>',
    );
  }
  if (mode === 'draft-facts' && 'facts' in opts) throw new Refused('draft-facts takes no --facts');
  return { mode, opts };
}

function readInput(p, what) {
  const real = refuseInRepository(p, what);
  if (!existsSync(real)) throw new Refused(`${what}: not found`);
  const bytes = readFileSync(real);
  return {
    real,
    text: bytes.toString('utf8'),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    lines: bytes
      .toString('utf8')
      .split(/\r?\n/)
      .filter((l) => l !== '').length,
  };
}

/** Writes every file into a staging folder beside `out`, then renames it into place. */
function writeFolder(out, files) {
  const target = refuseInRepository(out, 'output folder');
  if (existsSync(target))
    throw new Refused('output folder: already exists; nothing is overwritten');
  mkdirSync(dirname(target), { recursive: true });
  const staging = `${target}.partial-${randomBytes(6).toString('hex')}`;
  mkdirSync(staging);
  try {
    for (const [name, content] of files) {
      if (!/^[A-Za-z0-9_.]+$/.test(name))
        throw new Refused('an output file name not of letters, digits, _ or .');
      const path = resolve(staging, name);
      if (dirname(path) !== staging) throw new Refused('an output file outside the output folder');
      writeFileSync(path, content, { flag: 'wx' });
    }
    if (existsSync(target))
      throw new Refused('output folder: already exists; nothing is overwritten');
    renameSync(staging, target);
  } catch (e) {
    rmSync(staging, { recursive: true, force: true });
    throw e;
  }
  return target;
}

function commitOf() {
  try {
    const head = execFileSync('git', ['-C', REPO, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
    const dirty =
      execFileSync('git', ['-C', REPO, 'status', '--porcelain'], { encoding: 'utf8' }).trim() !==
      '';
    return { commit: head, dirty };
  } catch {
    return { commit: null, dirty: null };
  }
}

async function main() {
  const { mode, opts } = args(process.argv.slice(2));
  const run = await import('../packages/domain/src/waterfloodRun.ts');
  const months = readInput(opts.months, 'months file');
  const wells = readInput(opts.wells, 'wells file');

  if (mode === 'draft-facts') {
    const draft = run.draftWaterfloodFacts(months.text, wells.text);
    const out = writeFolder(
      opts.out,
      new Map([['facts.draft.json', `${JSON.stringify(draft, null, 2)}\n`]]),
    );
    console.log(`Draft written: ${join(out, 'facts.draft.json')}`);
    console.log(
      `Breaks proposed: ${String(draft.breaks.length)}; interventions proposed: ${String(draft.interventions.length)}`,
    );
    return;
  }

  const facts = readInput(opts.facts, 'facts file');
  let factsJson;
  try {
    factsJson = JSON.parse(facts.text);
  } catch {
    throw new Refused('facts file: not JSON');
  }
  const prepared = run.prepareWaterfloodRun(months.text, wells.text, factsJson);
  const results = run.runWaterflood(prepared);
  const files = run.waterfloodRunFiles(prepared, results);
  const manifest = {
    item: 'F-523-2',
    runner: commitOf(),
    node: process.version,
    ranAt: new Date().toISOString(),
    inputs: Object.fromEntries(
      [
        ['months', months],
        ['wells', wells],
        ['facts', facts],
      ].map(([k, f]) => [k, { name: basename(f.real), sha256: f.sha256, lines: f.lines }]),
    ),
    facts: prepared.facts,
    files: [...files.keys()].sort(),
  };
  files.set('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
  const out = writeFolder(opts.out, files);
  console.log(`Written: ${out}`);
  console.log(
    `Rows read: ${String(prepared.counts.rows)}; groups: ${results.map((r) => `${r.group.label} (${String(r.group.wells.length)} wells, ${String(r.baseline.summedMonths)} months summed)`).join(', ')}`,
  );
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  main().catch((e) => {
    const known = e instanceof Refused || e?.constructor?.name === 'WaterfloodRunError';
    console.error(known ? `Refused: ${e.message}` : `Failed: ${e?.message ?? String(e)}`);
    process.exit(1);
  });
}
