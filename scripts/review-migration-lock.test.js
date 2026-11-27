// Tests of the migration lock's rules (F-323): node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LOCK_KEY,
  MIGRATION_HEADER,
  deployDecision,
  hasLockHeader,
  leavesItsTransaction,
  loaderStatements,
  pendingMigrations,
} from './review-migration-lock.js';

const HEADER = MIGRATION_HEADER.join('\n');
const SCRIPT = fileURLToPath(new URL('./review-migration-lock.js', import.meta.url));

describe('the migration lock', () => {
  test('the header is the first two statements, after comments and blank lines only', () => {
    assert.ok(hasLockHeader(`${HEADER}\ncreate table x ();\n`));
    assert.ok(hasLockHeader(`-- why\n\n  -- more\r\n${HEADER.replace('\n', '\r\n')}\r\nselect 1;`));
    // Missing, in the wrong order, after another statement, commented out, or another key.
    assert.ok(!hasLockHeader('create table x ();\n'));
    assert.ok(!hasLockHeader(`${MIGRATION_HEADER[1]}\n${MIGRATION_HEADER[0]}\n`));
    assert.ok(!hasLockHeader(`select 1;\n${HEADER}\n`));
    assert.ok(!hasLockHeader(`-- ${MIGRATION_HEADER[0]}\n-- ${MIGRATION_HEADER[1]}\nselect 1;`));
    assert.ok(!hasLockHeader(`/* ${HEADER} */\nselect 1;`));
    assert.ok(!hasLockHeader(HEADER.replace(LOCK_KEY, '1')));
    assert.ok(!hasLockHeader(`${MIGRATION_HEADER[0]} ${MIGRATION_HEADER[1]}\n`));
    assert.ok(!hasLockHeader(`${MIGRATION_HEADER[0]}\n${MIGRATION_HEADER[1]} commit;\n`));
    assert.ok(!hasLockHeader(''));
  });

  test('a migration that ends its own transaction would give the lock up', () => {
    for (const sql of [
      'commit;',
      '  COMMIT ;',
      'rollback;',
      'abort;',
      'begin;',
      'Begin transaction;',
      'start  transaction;',
      'x;\r\ncommit;',
    ])
      assert.ok(leavesItsTransaction(`${HEADER}\n${sql}\n`), sql);
    const body = `${HEADER}\ncreate function f() returns int language plpgsql as $$\nbegin\n  return 1;\nend\n$$;\n-- commit;\ncreate temp table t (i int) on commit drop;\n`;
    assert.ok(!leavesItsTransaction(body));
  });

  test('the key is one no other code in the repository takes', () => {
    // The other advisory locks hash a text (hashtextextended); none names a number.
    const root = fileURLToPath(new URL('..', import.meta.url));
    const grep = spawnSync('git', ['grep', '-l', LOCK_KEY, '--', '.'], { cwd: root }).stdout;
    const files = String(grep).split('\n').filter(Boolean).sort();
    for (const file of files)
      assert.ok(
        file === 'scripts/review-migration-lock.js' ||
          file.endsWith('.md') ||
          /^petroleum\/supabase\/migrations\//.test(file),
        `${file} names the key`,
      );
  });

  test('pending: the files whose version is not applied, sorted; nothing guessed', () => {
    assert.deepEqual(pendingMigrations(['2_b.sql', '1_a.sql', '3_c.sql'], ['1', '3']), ['2_b.sql']);
    assert.deepEqual(pendingMigrations(['1_a.sql'], ['1', '9']), []);
    assert.deepEqual(pendingMigrations(['10_a.sql', '9_b.sql'], []), ['10_a.sql', '9_b.sql']);
    assert.throws(() => pendingMigrations(['notes.sql'], []), /not named as a migration/);
    assert.throws(() => pendingMigrations(['1_a.sql'], ['ERROR']), /not a number/);
  });

  test('the deploy applies a pending migration only with the header and the loads locked or paused', () => {
    const pending = ['2_b.sql'];
    assert.ok(deployDecision({ pending: [], withoutHeader: [], loads: '' }).apply);
    for (const loads of ['locked', 'paused'])
      assert.ok(deployDecision({ pending, withoutHeader: [], loads }).apply);
    for (const loads of ['', 'yes', 'Locked', 'locked ', 'true'])
      assert.match(
        deployDecision({ pending, withoutHeader: [], loads }).reason,
        /Nothing was applied/,
      );
    const bare = deployDecision({ pending, withoutHeader: pending, loads: 'locked' });
    assert.equal(bare.apply, false);
    assert.match(bare.reason, /without the lock header/);
  });

  test("a loader's statements: the shared lock, then the version it started with", () => {
    const [lock, check] = loaderStatements(21);
    assert.equal(lock, `select pg_advisory_xact_lock_shared(${LOCK_KEY});`);
    assert.match(check, /petro\.schema_version\(\) <> 21 then raise exception/);
    for (const bad of [0, -1, 1.5, '21', Number.NaN, undefined])
      assert.throws(() => loaderStatements(bad), /whole number/);
  });

  describe('the deploy check, as the workflow runs it', () => {
    const run = (files, applied, loads) => {
      const dir = mkdtempSync(join(tmpdir(), 'migration-lock-'));
      try {
        for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
        const env = { ...process.env };
        delete env.PETROLEUM_LOADS;
        if (loads !== undefined) env.PETROLEUM_LOADS = loads;
        return spawnSync(process.execPath, [SCRIPT, 'deploy-check', dir], {
          input: applied,
          env,
          encoding: 'utf8',
        });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };
    const locked = `${HEADER}\nselect 1;\n`;

    test('nothing pending passes whatever the variable says', () => {
      const result = run({ '1_a.sql': 'select 1;\n' }, '1\n', undefined);
      assert.equal(result.status, 0);
      assert.match(result.stdout, /No migration is pending/);
    });
    test('pending passes with the header and the variable, and is refused without either', () => {
      assert.equal(run({ '1_a.sql': 'x', '2_b.sql': locked }, '1\n', 'locked').status, 0);
      assert.equal(run({ '1_a.sql': 'x', '2_b.sql': locked }, '1\n', 'paused').status, 0);
      assert.equal(run({ '1_a.sql': 'x', '2_b.sql': locked }, '1\n', undefined).status, 1);
      assert.equal(run({ '1_a.sql': 'x', '2_b.sql': 'select 1;' }, '1\n', 'locked').status, 1);
    });
    test('an answer that is not a list of versions, or none at all, refuses', () => {
      assert.equal(
        run({ '1_a.sql': locked }, 'ERROR: relation does not exist\n', 'locked').status,
        1,
      );
      // No versions at all means everything is pending: allowed only under the same conditions.
      assert.equal(run({ '1_a.sql': 'select 1;' }, '', 'locked').status, 1);
    });
    test('wrong usage exits 2', () => {
      assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
    });
  });

  test('every migration later than those applied before the lock begins with the header', () => {
    // Migrations are only added, so the 33 applied before F-323 stay without it; none later may.
    const dir = fileURLToPath(new URL('../petroleum/supabase/migrations/', import.meta.url));
    const without = readdirSync(dir)
      .filter((name) => name.endsWith('.sql'))
      .filter((name) => !hasLockHeader(readFileSync(join(dir, name), 'utf8')));
    assert.ok(
      without.every((name) => name < '20261216'),
      without.join(', '),
    );
  });
});
