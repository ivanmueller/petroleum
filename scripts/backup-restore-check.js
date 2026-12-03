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
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import {
  checkManifest,
  compareCounts,
  countQuery,
  DEFAULT_DIR_WIN32,
  parseCounts,
  restoreConfig,
  hbaIsSocketOnly,
  tcpListening,
  RESTORE_EXCLUDED,
  RESTORE_HBA,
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
const QUIET =
  '-c log_min_messages=panic -c log_error_verbosity=terse -c log_min_error_statement=panic';
const LABEL = `label=com.supabase.cli.project=${RESTORE_PROJECT}`;

/** Whether anything of the restore instance is left: its containers or its volumes. */
async function leftovers() {
  const containers = await run('docker', ['ps', '-a', '-q', '--filter', LABEL]);
  const named = await run('docker', ['ps', '-a', '-q', '--filter', `name=^${CONTAINER}$`]);
  const volumes = await run('docker', ['volume', 'ls', '-q', '--filter', LABEL]);
  if (containers.code !== 0 || named.code !== 0 || volumes.code !== 0) return null;
  return [containers.stdout, named.stdout, volumes.stdout].join('').trim() !== '';
}
const CLOSE_FAILED =
  'The throwaway database could not be closed to the network. Nothing was restored.';
const CLEANUP = `docker rm -f ${CONTAINER}, then: docker volume rm supabase_db_${RESTORE_PROJECT}`;

function sha256File(path) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (d) => hash.update(d))
      .on('error', reject)
      .on('end', () => resolveHash(hash.digest('hex')));
  });
}

/**
 * The Supabase CLI through npx, run in the instance's folder (`--workdir .`), so no path is ever
 * part of the command: npx.cmd on Windows needs a shell, and the arguments are fixed words.
 */
function supabase(args, cwd) {
  const win = process.platform === 'win32';
  return new Promise((resolveRun) => {
    const child = spawn(win ? 'npx.cmd' : 'npx', ['--yes', SUPABASE_CLI, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: win,
      cwd,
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
    throw new Error('a query in the restored database failed (its text is not shown)');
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

  const before = await leftovers();
  if (before === null)
    throw new Refusal('Docker is not running. Start Docker Desktop and run this again.');
  if (before)
    throw new Refusal(
      `A restore-check database is already there, left by an earlier run. Remove it with: ${CLEANUP}; and run this again.`,
    );

  const work = mkdtempSync(join(tmpdir(), 'petroleum-restore-check-'));
  let started = false;
  let outcome;
  let failure = null;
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
    const start = await supabase(['start', '--workdir', '.', '-x', RESTORE_EXCLUDED], work);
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

    // Closed before any row moves: the CLI publishes the database's port with development
    // passwords. The database is set to listen on no TCP address and to admit only its superuser
    // over the container's own socket, then restarted, so every earlier connection is gone and the
    // settings are the ones in force; both are then read back from the running server, and the
    // container's own table of listening sockets must show no PostgreSQL port.
    const hbaFile = await localQuery('show hba_file');
    const write = await run('docker', [
      'exec',
      '-u',
      'root',
      CONTAINER,
      'sh',
      '-c',
      'printf "%s" "$1" > "$2"',
      'sh',
      RESTORE_HBA,
      hbaFile,
    ]);
    if (write.code !== 0) throw new Refusal(CLOSE_FAILED);
    await localQuery("alter system set listen_addresses = ''");
    if ((await run('docker', ['restart', CONTAINER])).code !== 0) throw new Refusal(CLOSE_FAILED);
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      ready =
        (
          await run('docker', [
            'exec',
            CONTAINER,
            'pg_isready',
            '-U',
            'supabase_admin',
            '-d',
            'postgres',
          ])
        ).code === 0;
      if (!ready) await sleep(1000);
    }
    if (!ready) throw new Refusal(CLOSE_FAILED);
    const listen = await localQuery("select current_setting('listen_addresses')");
    const rules = await localQuery(
      "select type || '|' || database::text || '|' || user_name::text || '|' || auth_method || coalesce('|' || error, '') from pg_hba_file_rules",
    );
    // tcp6 is absent where IPv6 is off; tcp must be readable.
    const sockets = await run('docker', [
      'exec',
      CONTAINER,
      'sh',
      '-c',
      'cat /proc/net/tcp && { cat /proc/net/tcp6 2>/dev/null || true; }',
    ]);
    if (
      listen !== '' ||
      !hbaIsSocketOnly(rules) ||
      sockets.code !== 0 ||
      tcpListening(sockets.stdout, 5432)
    )
      throw new Refusal(
        'The throwaway database is still open to the network. Nothing was restored.',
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
        `The restore failed (${safeErrorSummary(restore.stderr, Object.keys(manifest.counts)).join(', ')}). Nothing of it was kept.`,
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
    outcome = diffs;
  } catch (error) {
    failure = error;
  }
  // On every exit after the start, the copy of the records must be gone before anything is said.
  let stopped = true;
  if (started)
    stopped = (await supabase(['stop', '--no-backup', '--workdir', '.'], work)).code === 0;
  rmSync(work, { recursive: true, force: true });
  const left = started ? await leftovers() : false;
  if (left !== false || !stopped) {
    const what = `The throwaway database could not be removed, and it may hold a copy of the records. Remove it with: ${CLEANUP}`;
    throw new Refusal(failure ? `${failure.message}\n${what}` : what);
  }
  if (failure) throw failure;
  const rows = Object.values(manifest.counts).reduce((a, b) => a + b, 0);
  const result = outcome.length === 0 ? 'passed' : 'FAILED';
  appendFileSync(
    join(dir, 'restore-checks.log'),
    `${new Date().toISOString()} backup ${stamp} restore check ${result}\n`,
  );
  if (outcome.length > 0)
    throw new Refusal(`Restore check FAILED for backup ${stamp}:\n  ${outcome.join('\n  ')}`);
  log(
    `Restore check passed: ${Object.keys(manifest.counts).length} tables, ${rows} rows, backup ${stamp}. The throwaway copy is deleted.`,
  );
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
