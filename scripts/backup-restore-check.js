#!/usr/bin/env node
// The restore check of a local backup (F-398; docs/BACKUP.md).
//
//   pnpm backup:restore-check [--stamp <stamp>]   (node scripts/backup-restore-check.js)
//
// Run by the owner, after each backup. It restores the newest complete backup (or the one named)
// into a throwaway local database of its own and compares every table's count with the counts the
// backup took inside its own snapshot; it also recomputes the hash of every stored AER file.
//
// The throwaway database: the Supabase CLI started from a temporary copy of the repository's
// configuration and migrations, under its own project (petroleum-restore-check) and port, so the
// normal local stack (project petroleum) is never touched; it is refused if one of that name is
// already running; it is stopped and its data volume deleted at the end, pass or fail. The archive
// is checked (its hash) and the migrations compared before any row moves; it is streamed into the
// database's own container, so no address is involved and it can reach nothing else. Errors are
// summarized without values, and the database is told to keep statements and details out of its
// log.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  checkManifest,
  compareCounts,
  countQuery,
  DEFAULT_DIR_WIN32,
  parseCounts,
  restoreConfig,
  RESTORE_EXCLUDED,
  RESTORE_PROJECT,
  safeErrorSummary,
} from './backup-lib.js';
import { Refusal, run } from './backup-db.js';
import { APPLIED_QUERY } from './review-migration-lock.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SUPABASE_DIR = join(REPO, 'petroleum', 'supabase');
/** The Supabase CLI, pinned: the version this check was proven with. */
export const SUPABASE_CLI = 'supabase@2.122.0';
const CONTAINER = `supabase_db_${RESTORE_PROJECT}`;
/** The restore's session: no statement and no detail of a failing row in the database's log. */
const QUIET = '-c log_error_verbosity=terse -c log_min_error_statement=panic';

function sha256File(path) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (d) => hash.update(d))
      .on('error', reject)
      .on('end', () => resolveHash(hash.digest('hex')));
  });
}

/** The Supabase CLI through npx (npx.cmd on Windows, which needs a shell; the arguments are fixed). */
function supabase(args) {
  const win = process.platform === 'win32';
  return new Promise((resolveRun) => {
    const child = spawn(win ? 'npx.cmd' : 'npx', ['--yes', SUPABASE_CLI, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: win,
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', () => resolveRun({ code: -1, out }));
    child.on('close', (code) => resolveRun({ code, out }));
  });
}

/** psql inside the restore container, as its superuser over the local socket. */
async function localQuery(sql) {
  const r = await run('docker', [
    'exec',
    '-i',
    CONTAINER,
    'psql',
    '-X',
    '-q',
    '-tA',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'supabase_admin',
    '-d',
    'postgres',
    '-c',
    sql,
  ]);
  if (r.code !== 0)
    throw new Error(
      `a query in the restored database failed (${safeErrorSummary(r.stderr).join(', ') || 'no detail kept'})`,
    );
  return r.stdout.trim();
}

/** The backup to check: the one named, or the newest whose manifest is present. */
export function pickBackup(dir, stamp) {
  if (stamp !== undefined) {
    if (!/^\d{8}T\d{6}Z$/.test(stamp))
      throw new Refusal("--stamp takes a backup's stamp, such as 20261203T061500Z.");
    return stamp;
  }
  const stamps = readdirSync(dir)
    .map((f) => /^(\d{8}T\d{6}Z)\.json$/.exec(f)?.[1])
    .filter(Boolean)
    .sort();
  if (stamps.length === 0)
    throw new Refusal(`No complete backup in ${dir}. Run pnpm backup:db first.`);
  return stamps.at(-1);
}

export async function restoreCheck({ dir, stamp, log = console.log }) {
  const manifest = checkManifest(JSON.parse(readFileSync(join(dir, `${stamp}.json`), 'utf8')));
  const dump = join(dir, `${stamp}.dump`);
  if (!existsSync(dump)) throw new Refusal(`The archive of backup ${stamp} is missing.`);
  if ((await sha256File(dump)) !== manifest.sha256)
    throw new Refusal(
      `The archive of backup ${stamp} is not the file the backup wrote (its hash differs). Nothing was restored.`,
    );

  const running = await run('docker', ['ps', '-a', '-q', '--filter', `name=^${CONTAINER}$`]);
  if (running.code !== 0)
    throw new Refusal('Docker is not running. Start Docker Desktop and run this again.');
  if (running.stdout.trim() !== '')
    throw new Refusal(
      `A restore-check database is already there (${CONTAINER}), left by an earlier run. Remove it with: docker rm -f ${CONTAINER}, then docker volume rm supabase_db_${RESTORE_PROJECT}; and run this again.`,
    );

  const work = mkdtempSync(join(tmpdir(), 'petroleum-restore-check-'));
  let started = false;
  try {
    mkdirSync(join(work, 'supabase', 'migrations'), { recursive: true });
    writeFileSync(
      join(work, 'supabase', 'config.toml'),
      restoreConfig(readFileSync(join(SUPABASE_DIR, 'config.toml'), 'utf8')),
    );
    for (const f of readdirSync(join(SUPABASE_DIR, 'migrations')))
      if (f.endsWith('.sql'))
        copyFileSync(join(SUPABASE_DIR, 'migrations', f), join(work, 'supabase', 'migrations', f));

    log(
      'Starting a throwaway local database and applying the migrations (a few minutes the first time)…',
    );
    started = true;
    const start = await supabase(['start', '--workdir', work, '-x', RESTORE_EXCLUDED]);
    if (start.code !== 0)
      throw new Refusal(
        'The throwaway database did not start (supabase start failed). Is Docker Desktop running?',
      );

    // The container is the one just started for this project, never another.
    const label = await run('docker', [
      'inspect',
      '--format',
      '{{index .Config.Labels "com.supabase.cli.project"}}',
      CONTAINER,
    ]);
    if (label.code !== 0 || label.stdout.trim() !== RESTORE_PROJECT)
      throw new Refusal(
        'The throwaway database is not the one this check started. Nothing was restored.',
      );

    const localMajor = Math.floor(
      Number(await localQuery("select current_setting('server_version_num')")) / 10000,
    );
    if (localMajor < manifest.serverMajor)
      throw new Refusal(
        `The local database runs PostgreSQL ${localMajor}, older than the backup's ${manifest.serverMajor}. Nothing was restored.`,
      );
    if ((await localQuery(APPLIED_QUERY)) !== manifest.migrations)
      throw new Refusal(
        `Backup ${stamp} was taken at other migrations than this copy of the repository has. Bring the repository up to date (git pull), or take a new backup, and run this again. Nothing was restored.`,
      );

    log(`Restoring backup ${stamp}…`);
    const restore = await run(
      'docker',
      [
        'exec',
        '-i',
        '-e',
        `PGOPTIONS=${QUIET}`,
        CONTAINER,
        'pg_restore',
        '--data-only',
        '--disable-triggers',
        '--single-transaction',
        '--exit-on-error',
        '--no-owner',
        '--no-privileges',
        '-U',
        'supabase_admin',
        '-d',
        'postgres',
      ],
      { input: createReadStream(dump) },
    );
    if (restore.code !== 0)
      throw new Refusal(
        `The restore failed (${safeErrorSummary(restore.stderr).join(', ') || 'no detail kept'}). Nothing of it was kept.`,
      );

    // Every table the migrations made is counted: one the backup lacks is a difference too.
    const localTables = (
      await localQuery(
        "select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('petro', 'app') and c.relkind = 'r' order by 1",
      )
    )
      .split(/\r?\n/)
      .filter(Boolean);
    const actual = parseCounts(await localQuery(countQuery(localTables)));
    const diffs = compareCounts(manifest.counts, actual);
    if (localTables.includes('petro.aer_list_files')) {
      const bad = Number(
        await localQuery(
          "select count(*) from petro.aer_list_files where body_sha256 <> encode(sha256(convert_to(body, 'UTF8')), 'hex')",
        ),
      );
      if (bad !== 0)
        diffs.push(
          `petro.aer_list_files: ${bad} stored files whose hash differs after the restore`,
        );
    }
    const rows = Object.values(manifest.counts).reduce((a, b) => a + b, 0);
    const result = diffs.length === 0 ? 'passed' : 'FAILED';
    appendFileSync(
      join(dir, 'restore-checks.log'),
      `${new Date().toISOString()} backup ${stamp} restore check ${result}\n`,
    );
    if (diffs.length > 0)
      throw new Refusal(`Restore check FAILED for backup ${stamp}:\n  ${diffs.join('\n  ')}`);
    log(
      `Restore check passed: ${Object.keys(manifest.counts).length} tables, ${rows} rows, backup ${stamp}.`,
    );
  } finally {
    if (started) {
      const stop = await supabase(['stop', '--no-backup', '--workdir', work]);
      if (stop.code !== 0)
        log(
          `The throwaway database could not be removed. Remove it with: docker rm -f ${CONTAINER}`,
        );
    }
    rmSync(work, { recursive: true, force: true });
  }
}

async function main() {
  const dir = resolve(
    process.env.PETROLEUM_BACKUP_DIR ||
      (process.platform === 'win32' ? DEFAULT_DIR_WIN32 : join(homedir(), 'petroleum-backups')),
  );
  const at = process.argv.indexOf('--stamp');
  const stamp = pickBackup(dir, at === -1 ? undefined : process.argv[at + 1]);
  await restoreCheck({ dir, stamp });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(
      error instanceof Refusal ? error.message : `The restore check stopped: ${error.message}`,
    );
    process.exit(1);
  });
}
