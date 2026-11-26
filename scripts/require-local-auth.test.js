// Tests of the local-only start of the Worker (scripts/require-local-auth.js): node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import { notLocal } from './require-local-auth.js';

const SCRIPT = fileURLToPath(new URL('require-local-auth.js', import.meta.url));
const local =
  'SUPABASE_URL=http://127.0.0.1:54321\nDATABASE_URL=postgresql://app_api:x@127.0.0.1:54322/postgres\n';

describe('the Worker starts with the staging configuration only on local sign-in', () => {
  test('local values pass', () => {
    assert.deepEqual(notLocal(local), []);
    assert.deepEqual(notLocal(local.replaceAll('127.0.0.1', 'localhost')), []);
  });
  test('a missing or hosted value is refused', () => {
    assert.match(
      notLocal('DATABASE_URL=postgresql://x@127.0.0.1/p\n').join(' '),
      /SUPABASE_URL is not set/,
    );
    assert.match(
      notLocal(local.replace('http://127.0.0.1:54321', 'https://example.supabase.co')).join(' '),
      /SUPABASE_URL points at example\.supabase\.co/,
    );
    assert.match(notLocal('SUPABASE_URL=nonsense\nDATABASE_URL=x\n').join(' '), /not an address/);
  });
  test('the command exits 1 without a local file, 0 with one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'local-auth-'));
    try {
      assert.equal(spawnSync('node', [SCRIPT, join(dir, 'none')]).status, 1);
      writeFileSync(join(dir, 'vars'), local);
      assert.equal(spawnSync('node', [SCRIPT, join(dir, 'vars')]).status, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
