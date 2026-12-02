// Tests of what .claude/settings.json lets Claude Code do with the hosted database (F-369):
// node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const { permissions } = JSON.parse(
  readFileSync(new URL('../.claude/settings.json', import.meta.url), 'utf8'),
);
const READS = [
  'execute_sql',
  'list_tables',
  'list_migrations',
  'list_extensions',
  'search_docs',
  'get_project_url',
];
const WRITES = [
  'apply_migration',
  'deploy_edge_function',
  'create_edge_function_secret',
  'create_project',
  'pause_project',
  'restore_project',
  'create_branch',
  'delete_branch',
  'merge_branch',
  'reset_branch',
  'rebase_branch',
  'update_storage_config',
];

test('every tool that writes is refused on both Supabase connectors, and the old one runs no SQL', () => {
  for (const server of ['Supabase', 'SupabaseRead']) {
    for (const tool of WRITES) {
      assert.ok(permissions.deny.includes(`mcp__${server}__${tool}`), `${server} ${tool}`);
    }
  }
  assert.ok(permissions.deny.includes('mcp__Supabase__execute_sql'));
});

// F-369-R1-01: no log or advisor tool (sign-in logs hold account identifiers and addresses).
test('only the read-only connector is allowed without a prompt, and only its read tools', () => {
  const database = permissions.allow.filter((rule) => /^mcp__/.test(rule));
  assert.deepEqual([...database].sort(), READS.map((tool) => `mcp__SupabaseRead__${tool}`).sort());
  for (const rule of database) {
    assert.doesNotMatch(rule, /\*/, `no wildcard in an allowed tool: ${rule}`);
    assert.ok(!permissions.deny.includes(rule), `allowed and refused at once: ${rule}`);
  }
});
