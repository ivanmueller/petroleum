#!/usr/bin/env node
// A backup of petroleum-staging on the owner's computer (F-398; docs/BACKUP.md).
//
//   pnpm backup:db        (node scripts/backup-db.js)
//
// Run by the owner only, never by a thread or a workflow: the backup holds real records, so it
// stays in the owner's private folder (C:\petroleum-backups by default; PETROLEUM_BACKUP_DIR to
// change it), outside the repository, CI, logs and anything given to Codex. Sign-in is left out
// (the owner, 2026-12-03): the schemas petro and app only.
//
// The login is asked for at a hidden prompt (or read from PETROLEUM_BACKUP_DB_URL). It must be
// petroleum-staging's postgres login (scripts/backup-lib.js), every connection verifies the server
// against Supabase's root certificate, and the password reaches Docker through the environment
// only: never a file, a command line or the screen.
//
// The order: the loaders' turn and the migration lock are taken first, at session level, so no
// load writes (a licence load empties and refills its table) and no migration runs while the
// backup reads; then one repeatable-read snapshot, exported; the counts of every table are taken in
// it; pg_dump reads the same snapshot; the archive's contents are checked against the counts; only
// then is the backup complete (its manifest written) and are old ones deleted.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { clearTimeout, setImmediate, setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';

import {
  archiveGaps,
  checkManifest,
  checkName,
  countQuery,
  DEFAULT_DIR_WIN32,
  icaclsOthers,
  isInside,
  KEEP,
  MANIFEST_FORMAT,
  modeIsPrivate,
  parseArchiveList,
  parseCounts,
  parseStagingUrl,
  PG_IMAGE,
  PG_IMAGE_MAJOR,
  pgEnvironment,
  readErrorLines,
  retention,
  stampOf,
} from './backup-lib.js';
import { APPLIED_QUERY, LOAD_TURN_KEY, LOCK_KEY } from './review-migration-lock.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CERT = join(REPO, '.github', 'certs', 'supabase-root-2021.crt');
const CERT_IN_CONTAINER = '/certs/supabase-root.crt';
/** How long the locks may be waited for; a load in progress usually ends well within it. */
const LOCK_WAIT = '2min';
/** How long pg_dump may run while the loaders wait for their turn (theirs is 10 min). */
const DUMP_LIMIT_MS = 8 * 60_000;
/**
 * The longest the locks are held, end to end. The server ends the session by itself past it (each
 * statement and the idle transaction are bounded), and the script removes both containers, which
 * closes the session and so releases the locks, if it is still running then.
 */
const HOLD_LIMIT = '9min';
const HOLD_LIMIT_MS = 9 * 60_000;
const PG_ENV_NAMES = [
  'PGHOST',
  'PGPORT',
  'PGUSER',
  'PGPASSWORD',
  'PGDATABASE',
  'PGSSLMODE',
  'PGSSLROOTCERT',
  'PGAPPNAME',
];

export class Refusal extends Error {}

/**
 * Runs a command, its output held in memory only. Never through a shell. With `input`, the run
 * succeeds only when the input was written in full: a stream error (a write after the child closed
 * its input, a read error of the file) or a child that ended before taking it all is a failure, with
 * a fixed note and never a value, and the promise always resolves, so the caller's own cleanup runs
 * (F-416).
 */
export function run(cmd, args, { env, input, limitMs } = {}) {
  return new Promise((resolveRun) => {
    const child = spawn(cmd, args, { env: env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let inputFailed = false;
    let inputDone = !input;
    const timer = limitMs ? setTimeout(() => ((timedOut = true), child.kill()), limitMs) : null;
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.stdin.on('error', () => (inputFailed = true));
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      resolveRun({ code: -1, stdout, stderr: String(error.message), timedOut });
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      // Let a last 'finish' or 'error' of the input land before judging it.
      setImmediate(() => {
        if (inputFailed || !inputDone)
          resolveRun({
            code: code === 0 || code === null ? -1 : code,
            stdout,
            stderr: `${stderr}\nthe input could not be written in full`,
            timedOut,
          });
        else resolveRun({ code, stdout, stderr, timedOut });
      });
    });
    if (input) {
      input.on('error', () => {
        inputFailed = true;
        child.kill();
      });
      child.stdin.on('finish', () => (inputDone = true));
      input.pipe(child.stdin);
    } else child.stdin.end();
  });
}

/** `docker run` arguments that pass the connection by variable names only, never by value. */
function dockerPg(name, extra, image = PG_IMAGE) {
  return [
    'run',
    '--rm',
    '-i',
    '--name',
    name,
    ...PG_ENV_NAMES.flatMap((n) => ['-e', n]),
    ...extra,
    image,
  ];
}

/**
 * One psql session in Docker, kept open: each query's output is read up to a marker line. psql
 * stops at the first error (ON_ERROR_STOP), which ends the session and fails the pending query.
 */
export class PsqlSession {
  constructor({ name, env, dockerArgs }) {
    this.name = name;
    this.buffer = '';
    this.stderr = '';
    this.pending = null;
    this.seq = 0;
    this.closed = false;
    this.child = spawn(
      'docker',
      [...dockerPg(name, dockerArgs), 'psql', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'],
      { env, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    // A write after psql has ended fails here, not as a crash: the close handler below then
    // rejects the pending query, and the caller's cleanup runs (F-416).
    this.child.stdin.on('error', () => (this.stdinFailed = true));
    this.child.stdout.on('data', (d) => {
      this.buffer += d;
      this.drain();
    });
    this.child.stderr.on('data', (d) => (this.stderr += d));
    const end = () => {
      this.closed = true;
      if (this.pending) {
        const { reject } = this.pending;
        this.pending = null;
        reject(new Error('the database session ended'));
      }
    };
    this.child.on('close', end);
    this.child.on('error', end);
  }

  drain() {
    if (!this.pending) return;
    const at = this.buffer.indexOf(this.pending.marker);
    if (at === -1) return;
    const out = this.buffer.slice(0, at);
    this.buffer = this.buffer.slice(at + this.pending.marker.length).replace(/^\r?\n/, '');
    const { resolve: done } = this.pending;
    this.pending = null;
    done(out.replace(/\r?\n$/, ''));
  }

  query(sql) {
    if (this.closed) return Promise.reject(new Error('the database session ended'));
    const marker = `__petroleum_backup_${process.pid}_${++this.seq}__`;
    return new Promise((resolveQuery, reject) => {
      this.pending = { marker, resolve: resolveQuery, reject };
      this.child.stdin.write(`${sql.trim().replace(/;?$/, ';')}\n\\echo ${marker}\n`);
    });
  }

  async close() {
    if (!this.closed) {
      this.child.stdin.end('\\q\n');
      await new Promise((r) => (this.closed ? r() : this.child.on('close', r)));
    }
    await run('docker', ['rm', '-f', this.name]);
  }
}

function sha256File(path) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (d) => hash.update(d))
      .on('error', reject)
      .on('end', () => resolveHash(hash.digest('hex')));
  });
}

/** The backup folder, made private before anything is written into it. */
export async function privateFolder(dir) {
  if (isInside(dir, REPO))
    throw new Refusal(
      'The backup folder is inside the repository; choose one outside it. Nothing was read.',
    );
  mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32') {
    const user = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
    const set = await run('icacls', [
      dir,
      '/inheritance:r',
      '/grant:r',
      `${user}:(OI)(CI)F`,
      '/grant:r',
      'NT AUTHORITY\\SYSTEM:(OI)(CI)F',
      '/grant:r',
      'BUILTIN\\Administrators:(OI)(CI)F',
    ]);
    if (set.code !== 0)
      throw new Refusal('The backup folder could not be made private. Nothing was read.');
    const read = await run('icacls', [dir]);
    const others = icaclsOthers(read.stdout, dir, user);
    if (read.code !== 0 || others.length > 0)
      throw new Refusal(
        `Others can still reach the backup folder (${others.join(', ')}). Nothing was read.`,
      );
  } else {
    chmodSync(dir, 0o700);
    if (!modeIsPrivate(statSync(dir).mode))
      throw new Refusal('The backup folder could not be made private. Nothing was read.');
  }
}

/** The login, from PETROLEUM_BACKUP_DB_URL or a prompt that does not show what is typed. */
async function askLogin() {
  if (process.env.PETROLEUM_BACKUP_DB_URL) return process.env.PETROLEUM_BACKUP_DB_URL;
  if (!process.stdin.isTTY)
    throw new Refusal('No login given (PETROLEUM_BACKUP_DB_URL), and no terminal to ask in.');
  process.stdout.write(
    "Paste petroleum-staging's session pooler login (it will not be shown), then Enter: ",
  );
  return await new Promise((resolveLogin) => {
    let text = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const onData = (chunk) => {
      for (const ch of String(chunk)) {
        if (ch === '\r' || ch === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          resolveLogin(text);
          return;
        }
        if (ch === '\u0003') process.exit(130);
        if (ch === '\u007f' || ch === '\b') text = text.slice(0, -1);
        else text += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}

/**
 * Takes one backup into `dir` through the connection `env` describes (variables only, see
 * pgEnvironment). `dockerArgs` are the extra `docker run` arguments: the certificate's mount.
 * Returns the manifest.
 */
export async function takeBackup({ dir, env, dockerArgs, now = new Date(), log = console.log }) {
  const stamp = stampOf(now);
  const partial = join(dir, `${stamp}.dump.partial`);
  const session = new PsqlSession({
    name: `petroleum-backup-read-${stamp.toLowerCase()}`,
    env,
    dockerArgs,
  });
  const dumpName = `petroleum-backup-dump-${stamp.toLowerCase()}`;
  let ok = false;
  let watchdog = null;
  let expired = false;
  try {
    let phase = 'connecting and taking the locks';
    try {
      await session.query(`set lock_timeout = '${LOCK_WAIT}'`);
      await session.query(`set idle_in_transaction_session_timeout = '${HOLD_LIMIT}'`);
      await session.query(`set statement_timeout = '${HOLD_LIMIT}'`);
      // One deadline from before the first lock until both are released: the loaders' turn is
      // never held longer than HOLD_LIMIT_MS, waits for the second lock included.
      watchdog = setTimeout(() => {
        expired = true;
        void run('docker', ['rm', '-f', session.name, dumpName]);
      }, HOLD_LIMIT_MS);
      await session.query(`select pg_advisory_lock(${LOAD_TURN_KEY})`);
      await session.query(`select pg_advisory_lock_shared(${LOCK_KEY})`);
      phase = 'reading the snapshot';
      await session.query('begin isolation level repeatable read read only');
      const snapshot = (await session.query('select pg_export_snapshot()')).trim();
      if (!/^[0-9A-F]+-[0-9A-F]+-[0-9]+$/i.test(snapshot)) throw new Error('no snapshot');
      const serverNum = Number(
        (await session.query("select current_setting('server_version_num')")).trim(),
      );
      const serverMajor = Math.floor(serverNum / 10000);
      if (!(serverMajor >= 13 && serverMajor <= PG_IMAGE_MAJOR))
        throw new Refusal(
          `The database runs PostgreSQL ${serverMajor}, which ${PG_IMAGE} cannot back up. Nothing was saved.`,
        );
      const migrations = (await session.query(APPLIED_QUERY)).trim();
      const tables = (
        await session.query(
          "select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('petro', 'app') and c.relkind = 'r' order by 1",
        )
      )
        .split(/\r?\n/)
        .filter(Boolean)
        .map(checkName);
      const sequences = (
        await session.query(
          "select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('petro', 'app') and c.relkind = 'S' order by 1",
        )
      )
        .split(/\r?\n/)
        .filter(Boolean)
        .map(checkName);
      const counts = parseCounts(await session.query(countQuery(tables)));
      const aerHashMismatches = tables.includes('petro.aer_list_files')
        ? Number(
            (
              await session.query(
                "select count(*) from petro.aer_list_files where body_sha256 <> encode(sha256(convert_to(body, 'UTF8')), 'hex')",
              )
            ).trim(),
          )
        : 0;

      phase = 'dumping';
      log(`Dumping ${tables.length} tables (${sumOf(counts)} rows) at one moment…`);
      const dump = await run(
        'docker',
        [
          ...dockerPg(dumpName, [...dockerArgs, '-v', `${dir}:/backup`]),
          'pg_dump',
          `--snapshot=${snapshot}`,
          '--format=custom',
          '--schema=petro',
          '--schema=app',
          '--no-owner',
          '--no-privileges',
          `--file=/backup/${stamp}.dump.partial`,
        ],
        { env, limitMs: DUMP_LIMIT_MS },
      );
      if (dump.timedOut) await run('docker', ['rm', '-f', dumpName]);
      if (dump.code !== 0 || !existsSync(partial)) {
        const lines = readErrorLines(dump.stderr);
        throw new Error(
          dump.timedOut
            ? `pg_dump took more than ${DUMP_LIMIT_MS / 60_000} minutes and was stopped`
            : `pg_dump failed${lines.length ? `: ${lines.join(' / ')}` : ''}`,
        );
      }
      // The session still holds its transaction and its locks: the dump saw the counted moment.
      phase = 'confirming the snapshot was held';
      if ((await session.query('select 1')).trim() !== '1') throw new Error('the session was lost');
      await session.query('commit');
      await session.query('select pg_advisory_unlock_all()');
      clearTimeout(watchdog);
      watchdog = null;

      phase = 'checking the archive';
      const list = await run('docker', [
        'run',
        '--rm',
        '-v',
        `${dir}:/backup:ro`,
        PG_IMAGE,
        'pg_restore',
        '--list',
        `/backup/${stamp}.dump.partial`,
      ]);
      if (list.code !== 0) throw new Error('the archive could not be listed');
      const gaps = archiveGaps(parseArchiveList(list.stdout), tables, sequences);
      if (gaps.length > 0) throw new Error(`the archive is incomplete: ${gaps.join('; ')}`);

      phase = 'writing the manifest';
      const manifest = checkManifest({
        format: MANIFEST_FORMAT,
        stamp,
        takenAt: now.toISOString(),
        serverMajor,
        serverVersionNum: serverNum,
        migrations,
        counts,
        sequences,
        aerHashMismatches,
        bytes: statSync(partial).size,
        sha256: await sha256File(partial),
      });
      renameSync(partial, join(dir, `${stamp}.dump`));
      writeFileSync(join(dir, `${stamp}.json.partial`), `${JSON.stringify(manifest, null, 2)}\n`);
      renameSync(join(dir, `${stamp}.json.partial`), join(dir, `${stamp}.json`));
      ok = true;
      return manifest;
    } catch (error) {
      if (error instanceof Refusal) throw error;
      if (expired)
        throw new Refusal(
          `The backup took more than ${HOLD_LIMIT_MS / 60_000} minutes while the loads waited, and was stopped. Nothing was kept; the earlier backups are as they were.`,
        );
      const lines = readErrorLines(session.stderr);
      throw new Refusal(
        `The backup failed while ${phase}: ${error.message}${lines.length ? ` (${lines.join(' / ')})` : ''}. Nothing was kept; the earlier backups are as they were.`,
      );
    }
  } finally {
    if (watchdog) clearTimeout(watchdog);
    await session.close();
    if (!ok)
      for (const f of [partial, join(dir, `${stamp}.json.partial`)])
        if (existsSync(f)) unlinkSync(f);
  }
}

const sumOf = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);

/** Deletes what retention() names, and says how many backups are kept. */
export function prune(dir, keep = KEEP) {
  const remove = retention(readdirSync(dir), keep);
  for (const f of remove) unlinkSync(join(dir, f));
  return remove;
}

async function main() {
  const dir = resolve(
    process.env.PETROLEUM_BACKUP_DIR ||
      (process.platform === 'win32' ? DEFAULT_DIR_WIN32 : join(homedir(), 'petroleum-backups')),
  );
  if (!existsSync(CERT))
    throw new Refusal(
      "Supabase's root certificate is missing from the repository. Nothing was read.",
    );
  const docker = await run('docker', ['version', '--format', '{{.Server.Version}}']);
  if (docker.code !== 0)
    throw new Refusal('Docker is not running. Start Docker Desktop and run this again.');
  await privateFolder(dir);
  const conn = parseStagingUrl(await askLogin());
  const env = { ...process.env, ...pgEnvironment(conn, CERT_IN_CONTAINER) };
  const manifest = await takeBackup({
    dir,
    env,
    dockerArgs: ['-v', `${CERT}:${CERT_IN_CONTAINER}:ro`],
  });
  const removed = prune(dir);
  console.log(
    `Backup ${manifest.stamp} saved: ${Object.keys(manifest.counts).length} tables, ${sumOf(manifest.counts)} rows, ${(manifest.bytes / 1024 / 1024).toFixed(1)} MB, in ${join(dir, `${manifest.stamp}.dump`)}.`,
  );
  if (removed.length > 0)
    console.log(`Older backups removed: ${removed.filter((f) => f.endsWith('.dump')).length}.`);
  console.log('Next: pnpm backup:restore-check');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(
      error instanceof Refusal ? error.message : `The backup stopped: ${error.message}`,
    );
    process.exit(1);
  });
}
