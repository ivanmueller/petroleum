// The migration lock against a real database and the pinned Supabase command (F-323). Run by CI's
// `database` job only: node --test scripts/review-migration-lock.db-test.js, with
// MIGRATION_LOCK_TEST_DB_URL set to the throwaway local database. Not named *.test.js, so the
// tests without a database do not pick it up and skip it unseen.
//
// What it holds: `supabase db push` applies a migration in one transaction on one session, so the
// header's lock is held from the migration's first act until it is applied or dropped whole. If a
// later version of the command stopped doing that, the lock would protect nothing.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { LOCK_KEY, MIGRATION_HEADER, loaderStatements } from './review-migration-lock.js';

const URL_ = process.env.MIGRATION_LOCK_TEST_DB_URL ?? '';
// Only ever this machine's throwaway database: the tests add and drop a table and history rows.
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error(
    'MIGRATION_LOCK_TEST_DB_URL must be the local database (127.0.0.1 or localhost).',
  );

const VERSION = '29990101000000';
const FILE = `${VERSION}_zz_migration_lock_test.sql`;
const TABLE = 'public.zz_migration_lock_test';
const HEADER = MIGRATION_HEADER.join('\n');

const sql = (text) => {
  const result = spawnSync('psql', [URL_, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-c', text], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};
const cleanUp = () =>
  sql(
    `drop table if exists ${TABLE}; delete from supabase_migrations.schema_migrations where version = '${VERSION}'`,
  );
const tableExists = () => sql(`select to_regclass('${TABLE}') is not null`) === 't';
const recorded = () =>
  sql(`select count(*) from supabase_migrations.schema_migrations where version = '${VERSION}'`);
// The lock as other sessions see it: 'false' while a migration waits for it, 'true' once it holds it.
const exclusive = () =>
  sql(
    `select coalesce(string_agg(granted::text, ','), '') from pg_locks where locktype = 'advisory' and mode = 'ExclusiveLock' and ((classid::bigint << 32) | objid::bigint) = ${LOCK_KEY}`,
  );
const until = async (what, check) => {
  for (let i = 0; i < 300; i += 1) {
    if (check()) return;
    await sleep(100);
  }
  assert.fail(`Timed out waiting until ${what}.`);
};

let work;
// Every session a test starts, so that a failed test leaves none holding or waiting for the lock.
const started = new Set();
const track = (child) => {
  started.add(child);
  child.on('close', () => started.delete(child));
  return child;
};
const stopAll = () => {
  for (const child of started) child.kill('SIGKILL');
  sql(
    `select pg_terminate_backend(pid) from pg_locks where locktype = 'advisory' and pid <> pg_backend_pid() and ((classid::bigint << 32) | objid::bigint) = ${LOCK_KEY}`,
  );
};
const push = (migration) => {
  writeFileSync(join(work, 'supabase', 'migrations', FILE), migration);
  const child = track(
    spawn('supabase', ['--workdir', work, 'db', 'push', '--db-url', URL_, '--yes'], {
      stdio: 'ignore',
    }),
  );
  return new Promise((resolve) => child.on('close', resolve));
};
/** A load: a session that holds the shared lock in an open transaction until `finish()`. */
const load = () => {
  const child = track(
    spawn('psql', [URL_, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'], {
      stdio: ['pipe', 'ignore', 'ignore'],
    }),
  );
  child.stdin.write(`begin;\nselect pg_advisory_xact_lock_shared(${LOCK_KEY});\n`);
  return {
    finish: () =>
      new Promise((resolve) => {
        child.on('close', resolve);
        child.stdin.end('commit;\n');
      }),
  };
};
const shared = () =>
  sql(
    `select count(*) from pg_locks where locktype = 'advisory' and mode = 'ShareLock' and granted and ((classid::bigint << 32) | objid::bigint) = ${LOCK_KEY}`,
  );

describe('the migration lock, against the database', { timeout: 120_000 }, () => {
  before(() => {
    work = mkdtempSync(join(tmpdir(), 'migration-lock-db-'));
    cpSync(
      fileURLToPath(new URL('../petroleum/supabase', import.meta.url)),
      join(work, 'supabase'),
      {
        recursive: true,
      },
    );
    cleanUp();
  });
  afterEach(() => {
    stopAll();
    cleanUp();
  });
  after(() => {
    rmSync(work, { recursive: true, force: true });
  });

  test('a migration waits for a load that is writing, then is applied', async () => {
    const running = load();
    await until('the load holds the lock', () => shared() === '1');
    const pushed = push(`${HEADER}\ncreate table ${TABLE} (i integer);\n`);
    await until('the migration waits for the lock', () => exclusive() === 'false');
    assert.equal(tableExists(), false);
    assert.equal(recorded(), '0');
    await running.finish();
    assert.equal(await pushed, 0);
    assert.equal(tableExists(), true);
    assert.equal(recorded(), '1');
    assert.equal(exclusive(), '');
    cleanUp();
  });

  test('a migration is one transaction: it holds the lock until it is done, and a failure leaves nothing', async () => {
    // While the migration sleeps after its change, the lock is held and the change is not visible.
    const pushed = push(`${HEADER}\ncreate table ${TABLE} (i integer);\nselect pg_sleep(3);\n`);
    await until('the migration holds the lock', () => exclusive() === 'true');
    assert.equal(tableExists(), false);
    assert.equal(await pushed, 0);
    assert.equal(tableExists(), true);
    cleanUp();
    const failed = await push(`${HEADER}\ncreate table ${TABLE} (i integer);\nselect 1 / 0;\n`);
    assert.notEqual(failed, 0);
    assert.equal(tableExists(), false);
    assert.equal(recorded(), '0');
    assert.equal(exclusive(), '');
  });

  test('a migration that cannot have the lock in time gives up with nothing applied', async () => {
    const running = load();
    await until('the load holds the lock', () => shared() === '1');
    // The same header with a short wait, to see the limit reached.
    const short = HEADER.replace(/'[^']+'/, "'1s'");
    assert.notEqual(short, HEADER);
    const code = await push(`${short}\ncreate table ${TABLE} (i integer);\n`);
    await running.finish();
    assert.notEqual(code, 0);
    assert.equal(tableExists(), false);
    assert.equal(recorded(), '0');
  });

  test('a load refuses itself when the schema version is not the one it started with', () => {
    const version = Number(sql('select petro.schema_version()'));
    const run = (expected) =>
      spawnSync(
        'psql',
        [
          URL_,
          '-X',
          '-q',
          '-tA',
          '-v',
          'ON_ERROR_STOP=1',
          '-c',
          `begin; ${loaderStatements(expected).join(' ')} commit;`,
        ],
        { encoding: 'utf8' },
      );
    assert.equal(run(version).status, 0);
    const refused = run(version + 1);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /database changed while this load was being prepared/);
  });
});
