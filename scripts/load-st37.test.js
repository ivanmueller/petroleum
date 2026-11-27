// Tests of the ST37 loader's two write paths (F-323-2-D1-02): node --test 'scripts/*.test.js'
// Made-up input only.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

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
      assert.deepEqual(lines.slice(0, 4), ['\\set ON_ERROR_STOP on', ...beginLoad()]);
      const firstWrite = lines.findIndex((line) =>
        /^(delete|insert|copy|create|truncate|update)\b/.test(line),
      );
      assert.ok(firstWrite > 3, String(firstWrite));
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
