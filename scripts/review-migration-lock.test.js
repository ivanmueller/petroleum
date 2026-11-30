// Tests of the migration lock's rules (F-323): node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  APPLIED_QUERY,
  APPLIED_VARIABLE,
  LOAD_BEGIN,
  LOCK_KEY,
  beginLoad,
  MIGRATION_HEADER,
  deployDecision,
  hasLockHeader,
  leavesItsTransaction,
  loaderStatements,
  LOAD_TURN_KEY,
  LOAD_TURN_WAIT,
  ownStatements,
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
      // F-323-R1-02: every spelling PostgreSQL takes, wherever it stands on its line.
      'end;',
      'END transaction;',
      'select 1; end;',
      'select 1;end',
      'commit and chain;',
      "prepare transaction 'x';",
      '/* why */ commit;',
      'begin isolation level serializable;',
    ])
      assert.ok(leavesItsTransaction(`${HEADER}\n${sql}\n`), sql);
    const body = `${HEADER}\ncreate function f() returns int language plpgsql as $$\nbegin\n  return 1;\nend\n$$;\n-- commit;\ncreate temp table t (i int) on commit drop;\n`;
    assert.ok(!leavesItsTransaction(body));
    // Inside a body, a comment or quoted text it is not the migration's own statement.
    for (const sql of [
      'do $do$ begin perform 1; end $do$;',
      'create function g() returns void language plpgsql as $f$\nbegin\n  null;\nend;\n$f$;',
      "comment on table x is 'commit; end;';",
      '/* commit;\nend; */ select 1;',
      'select 1; -- end;',
      'alter table x add column ending integer;',
    ])
      assert.ok(!leavesItsTransaction(`${HEADER}\n${sql}\n`), sql);
  });

  // F-323-R2-01, F-323-R2-02, F-323-2-D1-04: the text is read as PostgreSQL reads it.
  test("a migration's own statements are found past quotes, comments and bodies", () => {
    // An escape string does not end at its escaped quote, so the commit after it is seen.
    assert.ok(leavesItsTransaction(`${HEADER}\nselect E'it\\'s';\ncommit;\nselect 'ok';\n`));
    assert.ok(leavesItsTransaction(`${HEADER}\nselect e'a\\\\';\nend;\n`));
    // A plain string does end there (standard strings take no backslash escapes).
    assert.ok(leavesItsTransaction(`${HEADER}\nselect 'a\\';\ncommit;\n`));
    // Block comments nest: the `end;` is still inside the outer one.
    assert.ok(!leavesItsTransaction(`${HEADER}\n/* outer /* inner */ ; end; */ select 1;\n`));
    assert.ok(leavesItsTransaction(`${HEADER}\n/* a /* b */ c */ commit;\n`));
    // A `$` inside a name opens nothing; a tagged quote beside it still closes.
    const named = `${HEADER}\ncreate table public.load$state$ (id integer);\ndo $x$ begin null; end $x$;\n`;
    assert.ok(!leavesItsTransaction(named));
    assert.deepEqual(ownStatements('create table t$a$ (i int); select $1; commit'), [
      'create table t$a$ (i int)',
      'select $1',
      'commit',
    ]);
    assert.ok(
      leavesItsTransaction(`${HEADER}\ncreate table public.load$state$ (id integer);\ncommit;\n`),
    );
    // F-323-2-R1-03: a string continued on the next line keeps the first part's escapes.
    assert.ok(!leavesItsTransaction(`${HEADER}\nselect E'first'\n  'it\\'s';\nselect 1;\n`));
    assert.ok(leavesItsTransaction(`${HEADER}\nselect E'first'\n  'it\\'s';\ncommit;\n`));
    // On the same line it is a new, plain string, which a backslash does not escape.
    assert.equal(ownStatements("select E'a' 'b\\'; commit")?.at(-1), 'commit');
    assert.equal(ownStatements("select 'a'\n'b\\'; commit")?.at(-1), 'commit');
    // The E must be a word of its own to make an escape string.
    assert.ok(leavesItsTransaction(`${HEADER}\nselect name'x\\';\ncommit;\n`));
    // What cannot be read is refused: a quote, a comment or a body that never ends.
    for (const open of [
      "select 'a",
      'select "a',
      '/* a',
      '/* a /* b */',
      'do $x$ begin',
      "select E'a\\'",
    ]) {
      assert.equal(ownStatements(open), null, open);
      assert.ok(leavesItsTransaction(`${HEADER}\n${open}`), open);
    }
    // Words that only begin like one of them are not it.
    for (const sql of [
      'select ending from x;',
      'create table beginning (i int);',
      'select 1 as "end";',
      'call end$x();',
    ])
      assert.ok(!leavesItsTransaction(`${HEADER}\n${sql}\n`), sql);
    // Linear: a long text of quotes and comment openers does not stall.
    const long = `${"'a''b' ".repeat(50_000)}${'/* x */ '.repeat(50_000)}; commit`;
    const start = Date.now();
    assert.ok(leavesItsTransaction(long));
    assert.ok(Date.now() - start < 5_000);
  });

  test('the key is one no other code in the repository takes', () => {
    // The other advisory locks hash a text (hashtextextended); none names a number.
    const root = fileURLToPath(new URL('..', import.meta.url));
    const grep = spawnSync('git', ['grep', '-l', LOCK_KEY, '--', '.'], { cwd: root }).stdout;
    const files = String(grep).split('\n').filter(Boolean).sort();
    for (const file of files)
      assert.ok(
        file === 'scripts/review-migration-lock.js' ||
          /^scripts\/load-[a-z0-9-]+\.test\.js$/.test(file) ||
          file.endsWith('.md') ||
          /^petroleum\/supabase\/migrations\//.test(file) ||
          // The Worker's AER job takes the lock too (F-329-2), and its database test holds it.
          file === 'apps/api/src/aer-lists-db.ts' ||
          file === 'apps/api/src/aer-lists.db.test.ts',
        `${file} names the key`,
      );
  });

  // F-329-2: the Worker's twice-daily AER job signs in as petro_api, which cannot read the
  // migration history, so a function answers the fingerprint; every transaction of the job takes
  // the lock, shared, and compares it.
  test("the Worker's AER job takes the same lock and compares the same fingerprint", () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const migration = readFileSync(
      join(root, 'petroleum/supabase/migrations/20261215020000_petro_migrations_applied.sql'),
      'utf8',
    );
    assert.ok(hasLockHeader(migration));
    // The function's query is the loaders', word for word, and its only statement.
    assert.equal(migration.split(`return (${APPLIED_QUERY});`).length - 1, 1);
    assert.match(
      migration,
      /^revoke all on function petro\.migrations_applied\(\) from public, anon, authenticated, service_role;$/m,
    );
    assert.match(
      migration,
      /^grant execute on function petro\.migrations_applied\(\) to petro_api;$/m,
    );
    assert.equal(migration.split(/\bgrant\b/).length - 1, 1, 'one grant');

    const worker = readFileSync(join(root, 'apps/api/src/aer-lists-db.ts'), 'utf8');
    assert.equal(worker.split(`const LOAD_LOCK_KEY = '${LOCK_KEY}';`).length - 1, 1);
    assert.equal(worker.split(LOCK_KEY).length - 1, 1, 'the key is written once');
    // asJob: read committed, the shared lock, then the comparison, before the job's own work.
    const asJob = worker.slice(
      worker.indexOf('async function asJob<T>('),
      worker.indexOf('async function asMember<T>('),
    );
    const begin = asJob.indexOf("sql.begin('isolation level read committed'");
    const lock = asJob.indexOf('select pg_advisory_xact_lock_shared(${LOAD_LOCK_KEY}::bigint)');
    const compare = asJob.indexOf('select petro.migrations_applied() as applied');
    const refuse = asJob.indexOf('if (now?.applied !== applied) throw new MigratedDuringRun();');
    const work = asJob.indexOf('return fn(tx);');
    assert.ok(begin > 0 && lock > begin && compare > lock && refuse > compare && work > refuse);
    // The job opens no transaction of its own: each of its queries goes through asJob.
    const queries = worker.slice(worker.indexOf('export function aerListsQueries('));
    assert.equal(queries.split('asJob(').length - 1, 1, 'asJob is called from one place, `job`');
    const begins = [...queries.matchAll(/\b(sql|tx)\.begin\(/g)].length;
    assert.equal(begins, 1, 'one transaction opened directly: the start of the run');
    assert.match(queries, /async aerStartRun\(\) \{[^}]*sql\.begin\(/s);
    assert.equal(queries.split('asMember(sql, ctx').length - 1, 2, 'two reads for members');
  });

  test('pending: the files whose version is not applied, sorted; nothing guessed', () => {
    assert.deepEqual(pendingMigrations(['2_b.sql', '1_a.sql', '3_c.sql'], ['1', '3']), ['2_b.sql']);
    assert.deepEqual(pendingMigrations(['1_a.sql'], ['1', '9']), []);
    assert.deepEqual(pendingMigrations(['10_a.sql', '9_b.sql'], []), ['10_a.sql', '9_b.sql']);
    assert.throws(() => pendingMigrations(['notes.sql'], []), /not named as a migration/);
    assert.throws(() => pendingMigrations(['1_a.sql'], ['ERROR']), /not a number/);
  });

  test('the deploy applies a pending migration only with the header, its transaction kept and the loads locked', () => {
    const pending = ['2_b.sql'];
    assert.ok(deployDecision({ pending: [], withoutHeader: [], loads: '' }).apply);
    assert.ok(deployDecision({ pending, withoutHeader: [], loads: 'locked' }).apply);
    // F-323-R1-01: no value means a pause for one migration; a queued run could carry it to the next.
    for (const loads of ['', 'paused', 'yes', 'Locked', 'locked ', 'true'])
      assert.match(
        deployDecision({ pending, withoutHeader: [], loads }).reason,
        /Nothing was applied/,
      );
    const bare = deployDecision({ pending, withoutHeader: pending, loads: 'locked' });
    assert.equal(bare.apply, false);
    const ending = deployDecision({
      pending,
      withoutHeader: [],
      leavingTransaction: pending,
      loads: 'locked',
    });
    assert.equal(ending.apply, false);
    assert.match(ending.reason, /ending their own transaction/);
    assert.match(bare.reason, /without the lock header/);
  });

  test("a loader's opening: begin, its turn, the shared lock, then the migrations it started with", () => {
    const applied = '0123456789abcdef0123456789abcdef';
    const [lock, check] = loaderStatements(applied);
    assert.equal(lock, `select pg_advisory_xact_lock_shared(${LOCK_KEY});`);
    assert.ok(check.includes(`(${APPLIED_QUERY}) is distinct from '${applied}'`));
    assert.match(check, /^do \$\$ begin if .* then raise exception '.*'; end if; end \$\$;$/);
    // F-344: the turn, bounded, before the shared lock, under a key of its own.
    assert.deepEqual(beginLoad({ [APPLIED_VARIABLE]: applied }), [
      LOAD_BEGIN,
      "set local lock_timeout = '10min';",
      `select pg_advisory_xact_lock(${LOAD_TURN_KEY});`,
      lock,
      check,
    ]);
    assert.equal(LOAD_TURN_WAIT, '10min');
    assert.notEqual(LOAD_TURN_KEY, LOCK_KEY);
    assert.notEqual(LOAD_TURN_KEY, '732303230324', "not the database tests' barrier");
    // F-323-2-R1-02: the comparison must see what was committed while the load waited.
    assert.equal(LOAD_BEGIN, 'begin isolation level read committed;');
    // Not given, malformed or hostile: nothing is printed.
    for (const bad of [
      undefined,
      '',
      '21',
      21,
      applied.toUpperCase(),
      `${applied} `,
      `${applied}0`,
      "1'; drop table x; --",
      `${applied.slice(0, 31)}'`,
    ]) {
      assert.throws(() => loaderStatements(bad), /nothing was written/, String(bad));
      assert.throws(() => beginLoad({ [APPLIED_VARIABLE]: bad }), /nothing was written/);
    }
    assert.throws(() => beginLoad({}), new RegExp(APPLIED_VARIABLE));
  });

  // F-323-2: no loader writes outside the lock, now or later.
  test('every loader opens each of its write transactions with beginLoad', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    const loaders = readdirSync(dir).filter(
      (name) => /^load-.*\.js$/.test(name) && !name.endsWith('.test.js'),
    );
    assert.equal(loaders.length, 11);
    for (const name of loaders) {
      const source = readFileSync(join(dir, name), 'utf8');
      const opens = source.split('...beginLoad(),').length - 1;
      const commits = source.split("'commit;'").length - 1;
      assert.ok(opens >= 1, `${name}: a write transaction`);
      assert.equal(opens, commits, `${name}: one beginLoad for each commit`);
      assert.doesNotMatch(
        source,
        /['"`]\s*(begin|start transaction)\s*;/i,
        `${name}: no begin of its own`,
      );
      assert.match(source, /^import \{ beginLoad \} from '\.\/review-migration-lock\.js';$/m, name);
    }
  });

  // F-323-D1-03: a loader workflow reads the fingerprint before anything is prepared and hands it
  // to every later step, switched on or off. Nine are switched on (seven since the switch-over,
  // F-329-3, Petrinex since F-331-2 and prices since F-332-2); two are held off until their loaders
  // are fixed (F-333, F-334).
  test('every loader workflow hands the applied migrations to its writes, on or off', () => {
    const folder = (name) => fileURLToPath(new URL(`../.github/${name}/`, import.meta.url));
    const loaders = (name) =>
      readdirSync(folder(name))
        .filter((file) => /^load-.*\.ya?ml$/.test(file))
        .map((file) => [file, join(folder(name), file)]);
    const files = [...loaders('workflows'), ...loaders('workflows-off')];
    assert.equal(files.length, 11);
    assert.equal(new Set(files.map(([file]) => file)).size, 11);
    for (const [name, path] of files) {
      const text = readFileSync(path, 'utf8');
      const set = `echo "${APPLIED_VARIABLE}=$applied" >> "$GITHUB_ENV"`;
      assert.equal(text.split(APPLIED_VARIABLE).length - 1, 1, `${name}: set once, nowhere else`);
      assert.equal(text.split(set).length - 1, 1, name);
      assert.equal(text.split(`-c "${APPLIED_QUERY}")`).length - 1, 1, `${name}: the query`);
      assert.ok(text.includes('if ! [[ "$applied" =~ ^[0-9a-f]{32}$ ]]; then'), name);
      // In an earlier step than any that sends SQL to the database (psql -f): a later step sees
      // what an earlier one wrote to $GITHUB_ENV, the same step does not.
      const steps = text.split(/^ {6}- /m);
      const setAt = steps.findIndex((step) => step.includes(set));
      const firstWrite = steps.findIndex((step) => /psql [^\n]* -f /.test(step));
      assert.ok(firstWrite > 0, `${name}: sends SQL to the database`);
      assert.ok(setAt > 0 && setAt < firstWrite, `${name}: read before the first write step`);
      // And every run of a generator that prints a write is in a step after it too.
      steps.forEach((step, at) => {
        if (/node [^\n]*scripts\/load-[a-z0-9-]+\.js/.test(step) && /\.sql\b/.test(step))
          assert.ok(at > setAt, `${name}: a generator runs before the fingerprint is read`);
      });
    }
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
      assert.equal(run({ '1_a.sql': 'x', '2_b.sql': locked }, '1\n', 'paused').status, 1);
      assert.equal(
        run({ '1_a.sql': 'x', '2_b.sql': `${locked}end;\n` }, '1\n', 'locked').status,
        1,
      );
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
