// Tests of the ST37 loader's two write paths (F-323-2-D1-02): node --test 'scripts/*.test.js'
// Made-up input only.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { codesSql, sqlFor } from './load-st37.js';
import { beginLoad } from './review-migration-lock.js';

const APPLIED = 'b'.repeat(32);
const area = { west: -115, south: 53, east: -114, north: 54 };
const list = {
  fields: new Map([[1, 'A made-up field']]),
  pools: [{ fieldCode: 1, poolCode: 2, name: 'A made-up pool' }],
};
const paths = {
  'the wells': () => sqlFor([], area, 'https://example.test/st37', '2026-01-01', 0),
  'the fields and pools': () => codesSql(list, 'https://example.test/st103', '2026-01-01'),
};

describe('the ST37 loader writes under the load lock', () => {
  for (const [name, build] of Object.entries(paths)) {
    test(`${name}: the transaction, the lock and the comparison come before the first write`, () => {
      process.env.PETRO_MIGRATIONS_APPLIED = APPLIED;
      const lines = build().split('\n');
      assert.deepEqual(lines.slice(0, 6), ['\\set ON_ERROR_STOP on', ...beginLoad()]);
      const firstWrite = lines.findIndex((line) =>
        /^(delete|insert|copy|create|truncate|update)\b/.test(line),
      );
      assert.ok(firstWrite > 5, String(firstWrite));
      assert.equal(lines.filter((line) => /^begin [a-z ]+;$/.test(line)).length, 1);
      assert.equal(lines.filter((line) => line === 'commit;').length, 1);
    });
    test(`${name}: without the fingerprint no SQL is produced`, () => {
      delete process.env.PETRO_MIGRATIONS_APPLIED;
      assert.throws(build, /nothing was written/);
      process.env.PETRO_MIGRATIONS_APPLIED = 'not a fingerprint';
      assert.throws(build, /nothing was written/);
    });
  }
});

// F-365-1: the field and pool list refuses a line it cannot read; made-up names and codes.
describe('codes: the field and pool list (F-365-1)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'load-st37-'));
  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const SCRIPT = fileURLToPath(new URL('./load-st37.js', import.meta.url));
  const HEADER =
    'Field Name\tProduction Pool Name\tField Code\tProduction Pool Code\tGeological Pool Code\tGeological Pool Name\tConfidential';
  const good = 'EXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A\t';
  const codes = (content) => {
    const file = join(dir, 'FieldPoolList.txt');
    writeFileSync(file, content);
    return spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        SCRIPT,
        'codes',
        file,
        'https://static.aer.ca/x',
        '2026-01-01',
      ],
      { encoding: 'utf8', env: { ...process.env, PETRO_MIGRATIONS_APPLIED: APPLIED } },
    );
  };

  test('a whole list loads, with a UTF-8 byte order mark too (D1-03)', () => {
    const plain = codes(`${HEADER}\r\n${good}\r\n`);
    assert.equal(plain.status, 0, plain.stderr);
    assert.match(plain.stdout, /^990001,"EXAMPLE NORTH"$/m);
    assert.match(plain.stderr, /ST103: 1 fields, 1 pools, 0 lines not read/);
    const marked = codes(
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`${HEADER}\n${good}\n`)]),
    );
    assert.equal(marked.status, 0, marked.stderr);
    assert.equal(marked.stdout, plain.stdout);
  });

  test('an accented name is read as written: Latin-1, or UTF-8 after its mark (R1-01)', () => {
    const accented = 'ÉXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A\t';
    const latin1 = codes(Buffer.from(`${HEADER}\n${accented}\n`, 'latin1'));
    assert.equal(latin1.status, 0, latin1.stderr);
    assert.match(latin1.stdout, /^990001,"ÉXAMPLE NORTH"$/m);
    const utf8 = codes(
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`${HEADER}\n${accented}\n`)]),
    );
    assert.equal(utf8.status, 0, utf8.stderr);
    assert.equal(utf8.stdout, latin1.stdout);
    // Marked UTF-8 that is not UTF-8: nothing loaded.
    const broken = codes(
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(`${HEADER}\n${accented}\n`, 'latin1'),
      ]),
    );
    assert.equal(broken.status, 1);
    assert.equal(broken.stdout, '');
  });

  test('a line not read loads nothing, named by line number only', () => {
    const shifted = 'EXAMPLE SOUTH\tEXAMPLE\t123\t456\t789\t728001\tEXAMPLE A\t';
    const out = codes(`${HEADER}\n${good}\n${shifted}\n`);
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(
      out.stderr,
      /1 line\(s\) of the field and pool list cannot be read: line 3 \(cells\); nothing was loaded\./,
    );
    assert.doesNotMatch(out.stderr, /EXAMPLE SOUTH|123|456/);
    // Twenty named, the rest counted.
    const many = Array.from({ length: 25 }, () => '\t\t\t\t\t\t').join('\n');
    const counted = codes(`${HEADER}\n${many}\n`);
    assert.equal(counted.status, 1);
    assert.match(
      counted.stderr,
      /25 line\(s\) .*line 21 \(field\), and 5 more; nothing was loaded\./,
    );
    assert.doesNotMatch(counted.stderr, /line 22 /);
  });
});
