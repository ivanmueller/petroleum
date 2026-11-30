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

import {
  APPLIED_QUERY,
  APPLIED_VARIABLE,
  LOAD_TURN_KEY,
  LOCK_KEY,
  MIGRATION_HEADER,
  beginLoad,
} from './review-migration-lock.js';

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

// A second key, the tests' own: a migration that asks for it stops there, holding the load lock,
// until the test lets it go. No sleep decides what a test sees (F-323-2-R1-01).
const BARRIER = '732303230324';
const AT_BARRIER = `select pg_advisory_xact_lock(${BARRIER});`;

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
    `select pg_terminate_backend(pid) from pg_locks where locktype = 'advisory' and pid <> pg_backend_pid() and ((classid::bigint << 32) | objid::bigint) in (${LOCK_KEY}, ${BARRIER}, ${LOAD_TURN_KEY})`,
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
const barrier = () => {
  const child = track(
    spawn('psql', [URL_, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'], {
      stdio: ['pipe', 'ignore', 'ignore'],
    }),
  );
  child.stdin.write(`select pg_advisory_lock(${BARRIER});\n`);
  return {
    lift: () =>
      new Promise((resolve) => {
        child.on('close', resolve);
        child.stdin.end();
      }),
  };
};
// How many sessions hold (true) or wait for (false) the barrier.
const atBarrier = (granted) =>
  sql(
    `select count(*) from pg_locks where locktype = 'advisory' and mode = 'ExclusiveLock' and granted = ${granted} and ((classid::bigint << 32) | objid::bigint) = ${BARRIER}`,
  );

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
const sharedWaiting = () =>
  sql(
    `select count(*) from pg_locks where locktype = 'advisory' and mode = 'ShareLock' and not granted and ((classid::bigint << 32) | objid::bigint) = ${LOCK_KEY}`,
  );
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
    // While the migration is stopped after its change, the lock is held and the change is not visible.
    const stop = barrier();
    await until('the barrier is up', () => atBarrier(true) === '1');
    const pushed = push(`${HEADER}\ncreate table ${TABLE} (i integer);\n${AT_BARRIER}\n`);
    await until('the migration has made its change', () => atBarrier(false) === '1');
    assert.equal(exclusive(), 'true');
    assert.equal(tableExists(), false);
    await stop.lift();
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

  // F-323-R1-03, F-323-2-D1-01: a migration that leaves petro.schema_version() as it is, applied
  // while a load prepared before it is waiting to write.
  test('a load that waited for a migration refuses itself and writes nothing', async () => {
    const before = sql(APPLIED_QUERY);
    const version = sql('select petro.schema_version()');
    sql(`create table ${TABLE}_dest (i integer)`);
    try {
      // The migration holds the lock, stopped after its change, which is not yet in.
      const stop = barrier();
      await until('the barrier is up', () => atBarrier(true) === '1');
      const pushed = push(`${HEADER}\ncreate table ${TABLE} (i integer);\n${AT_BARRIER}\n`);
      await until('the migration has made its change', () => atBarrier(false) === '1');
      assert.equal(exclusive(), 'true');
      // The load, written as a loader writes it and run as the workflows run it (psql -f).
      const file = join(work, 'load.sql');
      writeFileSync(
        file,
        [
          '\\set ON_ERROR_STOP on',
          ...beginLoad({ [APPLIED_VARIABLE]: before }),
          `insert into ${TABLE}_dest values (1);`,
          'commit;',
          '',
        ].join('\n'),
      );
      let stderr = '';
      const child = track(
        spawn('psql', [URL_, '-X', '-q', '-f', file], { stdio: ['ignore', 'ignore', 'pipe'] }),
      );
      child.stderr.on('data', (chunk) => (stderr += String(chunk)));
      const loaded = new Promise((resolve) => child.on('close', resolve));
      await until('the load waits for the lock', () => sharedWaiting() === '1');
      assert.equal(sql(`select count(*) from ${TABLE}_dest`), '0');
      await stop.lift();
      assert.equal(await pushed, 0);
      assert.notEqual(await loaded, 0);
      assert.match(stderr, /database was migrated while this load was being prepared/);
      assert.equal(sql(`select count(*) from ${TABLE}_dest`), '0');
      // The migration did not change the schema version: only the history shows it.
      assert.equal(sql('select petro.schema_version()'), version);
      assert.notEqual(sql(APPLIED_QUERY), before);
      // A load prepared now is written.
      writeFileSync(
        file,
        [
          '\\set ON_ERROR_STOP on',
          ...beginLoad({ [APPLIED_VARIABLE]: sql(APPLIED_QUERY) }),
          `insert into ${TABLE}_dest values (1);`,
          'commit;',
          '',
        ].join('\n'),
      );
      assert.equal(spawnSync('psql', [URL_, '-X', '-q', '-f', file]).status, 0);
      assert.equal(sql(`select count(*) from ${TABLE}_dest`), '1');
    } finally {
      stopAll();
      sql(`drop table if exists ${TABLE}_dest`);
    }
  });
});

// F-344: two loads never overlap. Each takes its turn before the shared lock, so a load waiting for
// its turn holds nothing a migration waits on.
describe('the loads take turns, against the database', { timeout: 120_000 }, () => {
  const DEST = `${TABLE}_turns`;
  /** Sessions holding (true) or waiting for (false) the turn. */
  const turn = (granted) =>
    sql(
      `select count(*) from pg_locks where locktype = 'advisory' and mode = 'ExclusiveLock' and granted = ${granted} and ((classid::bigint << 32) | objid::bigint) = ${LOAD_TURN_KEY}`,
    );
  /** A load that opens as a loader does and holds its turn until `finish()`. */
  const holding = (applied) => {
    const child = track(
      spawn('psql', [URL_, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'], {
        stdio: ['pipe', 'ignore', 'ignore'],
      }),
    );
    child.stdin.write(`${beginLoad({ [APPLIED_VARIABLE]: applied }).join('\n')}\n`);
    return {
      finish: () =>
        new Promise((resolve) => {
          child.on('close', resolve);
          child.stdin.end(`insert into ${DEST} values (1);\ncommit;\n`);
        }),
    };
  };
  /** A load run as the workflows run it (psql -f), writing `value`; its exit code and stderr. */
  const loadFile = (applied, value, opening = beginLoad({ [APPLIED_VARIABLE]: applied })) => {
    const file = join(work, `load-${String(value)}.sql`);
    writeFileSync(
      file,
      [
        '\\set ON_ERROR_STOP on',
        ...opening,
        `insert into ${DEST} values (${String(value)});`,
        'commit;',
        '',
      ].join('\n'),
    );
    let stderr = '';
    const child = track(
      spawn('psql', [URL_, '-X', '-q', '-f', file], { stdio: ['ignore', 'ignore', 'pipe'] }),
    );
    child.stderr.on('data', (chunk) => (stderr += String(chunk)));
    return new Promise((resolve) => child.on('close', (code) => resolve({ code, stderr })));
  };
  const rows = () => sql(`select coalesce(string_agg(i::text, ',' order by i), '') from ${DEST}`);

  before(() => {
    work = mkdtempSync(join(tmpdir(), 'load-turns-db-'));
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
    sql(`drop table if exists ${DEST}`);
  });
  after(() => rmSync(work, { recursive: true, force: true }));

  test('a load waits for the load that is writing, holding nothing, then writes', async () => {
    sql(`create table ${DEST} (i integer)`);
    const applied = sql(APPLIED_QUERY);
    const first = holding(applied);
    await until('the first load has its turn', () => turn(true) === '1' && shared() === '1');
    const second = loadFile(applied, 2);
    await until('the second load waits for its turn', () => turn(false) === '1');
    // Waiting, it holds no shared lock: only the first load does.
    assert.equal(shared(), '1');
    assert.equal(rows(), '');
    await first.finish();
    const { code, stderr } = await second;
    assert.equal(code, 0, stderr);
    assert.equal(rows(), '1,2');
  });

  // F-344-D1-04: three at once. A migration already waiting goes before a load that waited for
  // its turn, and that load then refuses itself, nothing written.
  test('a migration waiting goes before the next load, which then refuses itself', async () => {
    sql(`create table ${DEST} (i integer)`);
    const applied = sql(APPLIED_QUERY);
    const first = holding(applied);
    await until('the first load has its turn', () => turn(true) === '1' && shared() === '1');
    const second = loadFile(applied, 2);
    await until('the second load waits for its turn', () => turn(false) === '1');
    const pushed = push(`${HEADER}\ncreate table ${TABLE} (i integer);\n`);
    await until('the migration waits for the lock', () => exclusive() === 'false');
    await first.finish();
    assert.equal(await pushed, 0);
    assert.equal(tableExists(), true);
    const { code, stderr } = await second;
    assert.notEqual(code, 0);
    assert.match(stderr, /database was migrated while this load was being prepared/);
    assert.equal(rows(), '1');
  });

  test('a load that cannot have its turn in time gives up with nothing written', async () => {
    sql(`create table ${DEST} (i integer)`);
    const applied = sql(APPLIED_QUERY);
    const first = holding(applied);
    await until('the first load has its turn', () => turn(true) === '1');
    // The same opening with a short wait, to see the limit reached.
    const opening = beginLoad({ [APPLIED_VARIABLE]: applied }).map((line) =>
      line.startsWith('set local lock_timeout') ? "set local lock_timeout = '1s';" : line,
    );
    const { code, stderr } = await loadFile(applied, 2, opening);
    assert.notEqual(code, 0);
    assert.match(stderr, /lock timeout/);
    await first.finish();
    assert.equal(rows(), '1');
  });

  // The owner left the AER job to Claude (2026-11-30): it takes the shared lock only, no turn, so a
  // load holding its turn does not hold it up.
  test("the AER job's transaction is not held up by a load's turn", async () => {
    sql(`create table ${DEST} (i integer)`);
    const first = holding(sql(APPLIED_QUERY));
    await until('the load has its turn', () => turn(true) === '1');
    sql(
      `begin; select pg_advisory_xact_lock_shared(${LOCK_KEY}); insert into ${DEST} values (3); commit;`,
    );
    await first.finish();
    assert.equal(rows(), '1,3');
  });
});
