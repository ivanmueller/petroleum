// The decisions of the local backup (F-398): which login is accepted, which folder, what an archive
// must hold, how counts compare, what is deleted, how the restore instance is set apart, and what of
// an error may be shown. node --test 'scripts/*.test.js', which CI runs. Made-up values only.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  archiveGaps,
  checkManifest,
  compareCounts,
  countQuery,
  hbaIsSocketOnly,
  tcpListening,
  icaclsOthers,
  isInside,
  modeIsPrivate,
  parseArchiveList,
  parseCounts,
  parseStagingUrl,
  pgEnvironment,
  readErrorLines,
  RESTORE_DB_PORT,
  RESTORE_HBA,
  RESTORE_PROJECT,
  restoreConfig,
  retention,
  safeErrorSummary,
  STAGING_REF,
  stampOf,
} from './backup-lib.js';

const POOLER = `postgresql://postgres.${STAGING_REF}:made-up-pass@aws-1-us-east-2.pooler.supabase.com:5432/postgres`;
const DIRECT = `postgres://postgres:made-up-pass@db.${STAGING_REF}.supabase.co:5432/postgres`;

describe('the login', () => {
  test("petroleum-staging's session pooler and direct host are accepted", () => {
    assert.deepEqual(parseStagingUrl(POOLER), {
      host: 'aws-1-us-east-2.pooler.supabase.com',
      port: '5432',
      user: `postgres.${STAGING_REF}`,
      password: 'made-up-pass',
      database: 'postgres',
    });
    assert.equal(parseStagingUrl(DIRECT).host, `db.${STAGING_REF}.supabase.co`);
    assert.equal(parseStagingUrl(` ${DIRECT}\n`).user, 'postgres');
  });

  test('a password with escapes is decoded', () => {
    assert.equal(parseStagingUrl(POOLER.replace('made-up-pass', 'a%25b')).password, 'a%b');
  });

  for (const [why, url] of [
    ['another project', POOLER.replaceAll(STAGING_REF, 'abcdefghijklmnopqrst')],
    ['the transaction pooler', POOLER.replace(':5432/', ':6543/')],
    ['parameters', `${POOLER}?sslmode=disable`],
    ['another host', DIRECT.replace('supabase.co', 'example.com')],
    ['http', DIRECT.replace('postgres://', 'http://')],
    ['another role', DIRECT.replace('postgres:made', 'reader:made')],
    ['no password', DIRECT.replace(':made-up-pass', '')],
    ['nothing', ''],
  ])
    test(`refused: ${why}, without naming the URL`, () => {
      assert.throws(
        () => parseStagingUrl(url),
        (e) => !String(e.message).includes('made-up-pass') && /Nothing was read/.test(e.message),
      );
    });

  test('a stray % in the password is refused', () => {
    assert.throws(
      () => parseStagingUrl(POOLER.replace('made-up-pass', 'a%zz')),
      /could not be read/,
    );
  });

  test('every connection verifies the server by name and chain', () => {
    const env = pgEnvironment(parseStagingUrl(POOLER), '/certs/root.crt');
    assert.equal(env.PGSSLMODE, 'verify-full');
    assert.equal(env.PGSSLROOTCERT, '/certs/root.crt');
  });
});

describe('the folder', () => {
  test('inside the repository is refused, letter case ignored on Windows', () => {
    assert.equal(isInside('C:\\Dev\\petroleum\\backups', 'C:\\Dev\\petroleum', 'win32'), true);
    assert.equal(isInside('c:\\dev\\PETROLEUM', 'C:\\Dev\\petroleum', 'win32'), true);
    assert.equal(isInside('C:\\petroleum-backups', 'C:\\Dev\\petroleum', 'win32'), false);
    assert.equal(isInside('C:\\Dev\\petroleum-old', 'C:\\Dev\\petroleum', 'win32'), false);
    assert.equal(isInside('/home/a/repo/x', '/home/a/repo', 'linux'), true);
    assert.equal(isInside('/home/a/backups', '/home/a/repo', 'linux'), false);
  });

  const dir = 'C:\\petroleum-backups';
  const user = 'DESKTOP-MADEUP\\someone';
  test('only the owner, SYSTEM and Administrators are accepted', () => {
    const out = `${dir} DESKTOP-MADEUP\\someone:(OI)(CI)(F)\n                    NT AUTHORITY\\SYSTEM:(OI)(CI)(F)\n                    BUILTIN\\Administrators:(OI)(CI)(F)\n\nSuccessfully processed 1 files; Failed processing 0 files\n`;
    assert.deepEqual(icaclsOthers(out, dir, user), []);
  });

  test('anyone else is named', () => {
    const out = `${dir} DESKTOP-MADEUP\\someone:(OI)(CI)(F)\n                    BUILTIN\\Users:(OI)(CI)(RX)\n                    Everyone:(R)\n`;
    assert.deepEqual(icaclsOthers(out, dir, user), ['BUILTIN\\Users', 'Everyone']);
  });

  test('output that cannot be read is not taken as private', () => {
    assert.notDeepEqual(icaclsOthers('', dir, user), []);
    assert.notDeepEqual(icaclsOthers(`${dir} something odd`, dir, user), []);
  });

  test('POSIX: only the owner', () => {
    assert.equal(modeIsPrivate(0o40700), true);
    assert.equal(modeIsPrivate(0o40750), false);
    assert.equal(modeIsPrivate(0o40701), false);
  });
});

describe('counts and the archive', () => {
  test('the stamp', () => {
    assert.equal(stampOf(new Date('2026-12-03T06:15:00.123Z')), '20261203T061500Z');
  });

  test('one query counts every table; an odd name is refused', () => {
    assert.equal(
      countQuery(['petro.a', 'app.b']),
      `select 'petro.a' || '|' || count(*) from "petro"."a" union all select 'app.b' || '|' || count(*) from "app"."b" order by 1`,
    );
    assert.throws(() => countQuery(['petro.a"; drop']), /unexpected table name/);
    assert.throws(() => countQuery(['Petro.A']), /unexpected table name/);
    assert.throws(() => countQuery([]), /No table/);
  });

  test('counts are read, and a stray line is refused', () => {
    assert.deepEqual(parseCounts('app.b|0\npetro.a|12\n'), { 'app.b': 0, 'petro.a': 12 });
    assert.throws(() => parseCounts('petro.a|twelve'), /could not be read/);
  });

  const LIST = [
    ';',
    '; Archive created at 2026-12-03 06:00:00 UTC',
    '4001; 0 16400 TABLE DATA petro aer_list_files postgres',
    '4002; 0 16410 TABLE DATA app organizations postgres',
    '4003; 0 0 SEQUENCE SET petro some_seq postgres',
    '300; 1259 16400 TABLE petro aer_list_files postgres',
  ].join('\n');

  test('an archive holding every table and sequence has no gap', () => {
    const list = parseArchiveList(LIST);
    assert.deepEqual(
      archiveGaps(list, ['app.organizations', 'petro.aer_list_files'], ['petro.some_seq']),
      [],
    );
  });

  test("a table's data or a sequence's value missing is a gap", () => {
    const list = parseArchiveList(LIST.replace(/^4001.*$/m, ''));
    assert.deepEqual(
      archiveGaps(list, ['app.organizations', 'petro.aer_list_files'], ['petro.other_seq']),
      ['no data for petro.aer_list_files', 'no value for petro.other_seq'],
    );
  });

  test('an archive holding a table that was not counted is a gap', () => {
    assert.deepEqual(archiveGaps(parseArchiveList(LIST), ['petro.aer_list_files'], []), [
      'data for app.organizations, which was not counted',
    ]);
  });

  test('counts compare: equal, different, missing either side', () => {
    assert.deepEqual(compareCounts({ 'petro.a': 1 }, { 'petro.a': 1 }), []);
    assert.deepEqual(
      compareCounts({ 'petro.a': 2, 'petro.b': 0 }, { 'petro.a': 1, 'petro.c': 0 }),
      [
        'petro.a: 2 rows in the backup, 1 restored',
        'petro.b: in the backup (0 rows), not restored',
        'petro.c: restored (0 rows), not in the backup',
      ],
    );
  });
});

describe('the manifest', () => {
  const good = () => ({
    format: 1,
    stamp: '20261203T061500Z',
    serverMajor: 17,
    migrations: 'a'.repeat(32),
    sha256: 'b'.repeat(64),
    bytes: 10,
    counts: { 'petro.a': 1 },
    sequences: [],
    aerHashMismatches: 0,
  });
  test('a valid one passes', () => assert.ok(checkManifest(good())));
  for (const [why, change] of [
    ['format', (m) => (m.format = 2)],
    ['stamp', (m) => (m.stamp = 'yesterday')],
    ['fingerprint', (m) => (m.migrations = 'x')],
    ['hash', (m) => (m.sha256 = 'c')],
    ['negative count', (m) => (m.counts['petro.a'] = -1)],
    ['no counts', (m) => (m.counts = {})],
    ['odd table name', (m) => (m.counts = { 'petro.A b': 1 })],
    ['stored AER files with a wrong hash', (m) => (m.aerHashMismatches = 1)],
  ])
    test(`refused: ${why}`, () => {
      const m = good();
      change(m);
      assert.throws(() => checkManifest(m), /not valid/);
    });
});

describe('retention', () => {
  const pair = (s) => [`${s}.dump`, `${s}.json`];
  const stamps = Array.from(
    { length: 10 },
    (_, i) => `202612${String(i + 1).padStart(2, '0')}T000000Z`,
  );

  test('the newest 8 complete backups are kept', () => {
    assert.deepEqual(
      retention(stamps.flatMap(pair)),
      [...pair(stamps[0]), ...pair(stamps[1])].sort(),
    );
  });

  test("a failed run's leftovers are removed only when older than the newest complete backup", () => {
    const files = [
      ...pair(stamps[5]),
      `${stamps[3]}.dump`,
      `${stamps[4]}.dump.partial`,
      `${stamps[6]}.dump.partial`,
      'restore-checks.log',
      'notes.txt',
    ];
    assert.deepEqual(retention(files), [`${stamps[3]}.dump`, `${stamps[4]}.dump.partial`]);
  });

  test('with no complete backup nothing is removed', () => {
    assert.deepEqual(retention([`${stamps[0]}.dump.partial`, `${stamps[1]}.dump`]), []);
  });
});

describe('the restore instance', () => {
  const HEAD =
    '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode';
  test('a PostgreSQL port listening is seen, in tcp or tcp6', () => {
    assert.equal(
      tcpListening(
        `${HEAD}\n   0: 00000000:1538 00000000:0000 0A 00000000:00000000 00:00000000 00000000   101        0 1 1`,
        5432,
      ),
      true,
    );
    assert.equal(
      tcpListening(
        `${HEAD}\n   0: 00000000000000000000000000000000:1538 00000000000000000000000000000000:0000 0A 0 0 0 0 0 1`,
        5432,
      ),
      true,
    );
  });
  test('no listener, or only a connection on the port, is not listening; unreadable text is', () => {
    assert.equal(tcpListening(`${HEAD}\n`, 5432), false);
    assert.equal(
      tcpListening(`${HEAD}\n   0: 0100007F:1538 0100007F:9C40 01 0 0 0 0 0 1`, 5432),
      false,
    );
    assert.equal(
      tcpListening(`${HEAD}\n   0: 00000000:1F90 00000000:0000 0A 0 0 0 0 0 1`, 5432),
      false,
    );
    assert.equal(tcpListening('', 5432), true);
  });

  test('only its superuser over the socket may connect', () => {
    assert.equal(hbaIsSocketOnly('local|{all}|{supabase_admin}|trust\n'), true);
    assert.equal(
      hbaIsSocketOnly('local|{all}|{supabase_admin}|trust\nhost|{all}|{all}|scram-sha-256'),
      false,
    );
    assert.equal(hbaIsSocketOnly('host|{all}|{all}|trust'), false);
    assert.equal(hbaIsSocketOnly('local|{all}|{supabase_admin}|trust|a parse error'), false);
    assert.equal(hbaIsSocketOnly(''), false);
    assert.equal(RESTORE_HBA, 'local all supabase_admin trust\n');
  });

  const CONFIG = '# made-up\nproject_id = "petroleum"\n\n[api]\nschemas = ["public"]\n';
  test('its own project and port, nothing else changed', () => {
    assert.equal(
      restoreConfig(CONFIG),
      `# made-up\nproject_id = "${RESTORE_PROJECT}"\n\n[api]\nschemas = ["public"]\n\n[db]\nport = ${RESTORE_DB_PORT}\nmajor_version = 17\n`,
    );
  });
  test('refused when it cannot be set apart', () => {
    assert.throws(() => restoreConfig('[api]\n'), /project_id/);
    assert.throws(() => restoreConfig(`${CONFIG}[db]\nport = 1\n`), /\[db\]/);
  });
});

describe('errors without values', () => {
  const MARKER = 'MADE-UP-MARKER-7731';
  const KNOWN = ['petro.aer_list_files', 'app.organizations'];
  test('a failed restore names a known table only', () => {
    const stderr = [
      'pg_restore: while PROCESSING TOC:',
      'pg_restore: from TOC entry 4001; 0 16400 TABLE DATA aer_list_files postgres',
      `pg_restore: error: COPY failed for table "aer_list_files": ERROR:  duplicate key value violates unique constraint`,
      `DETAIL:  Key (report, body_sha256)=(st1, ${MARKER}) already exists.`,
      `CONTEXT:  COPY aer_list_files, line 1: "1\tst1\t${MARKER}"`,
    ].join('\n');
    const out = safeErrorSummary(stderr, KNOWN);
    assert.deepEqual(out, [
      'loading aer_list_files failed',
      'an error whose text is not shown, since it may hold a value',
    ]);
    assert.ok(!out.join(' ').includes(MARKER));
  });

  test('a value shaped like a table name in any other line is never shown', () => {
    for (const stderr of [
      `DETAIL: error table ${MARKER.toLowerCase().replaceAll('-', '_')}`,
      `pg_restore: error: COPY failed for table "${MARKER.toLowerCase().replaceAll('-', '_')}": x`,
      `pg_restore: error: could not execute query: ERROR:  invalid input syntax for type integer: "${MARKER}"`,
      `ERROR:  value too long: ${MARKER}`,
    ]) {
      const out = safeErrorSummary(stderr, KNOWN).join(' ');
      assert.ok(!out.toLowerCase().includes('made_up') && !out.includes(MARKER), stderr);
    }
  });

  test('an empty error output still says it failed', () => {
    assert.deepEqual(safeErrorSummary('', KNOWN), [
      'an error whose text is not shown, since it may hold a value',
    ]);
  });

  test("a hosted read's errors keep the error lines and drop what follows them", () => {
    const stderr = [
      'pg_dump: error: query failed: ERROR:  permission denied for table x',
      `DETAIL:  ${MARKER}`,
      `LINE 1: select ${MARKER}`,
      'psql: error: connection to server failed: FATAL:  password authentication failed',
    ].join('\n');
    const out = readErrorLines(stderr);
    assert.equal(out.length, 2);
    assert.ok(!out.join(' ').includes(MARKER));
  });
});
