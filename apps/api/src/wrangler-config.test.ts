import { readFileSync } from 'node:fs';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// F-247-1b-D1-01: the staging Worker's Hyperdrive bindings, read from wrangler.jsonc itself. CI's
// local Worker also has PETROLEUM_DATABASE_URL, so a browser test alone would pass with the
// PETROLEUM binding missing or outside env.staging; this test fails then.

interface HyperdriveBinding {
  binding: string;
  id: string;
  localConnectionString?: string;
}

interface Staging {
  name: string;
  vars: Record<string, string>;
  hyperdrive: HyperdriveBinding[];
  triggers?: { crons: string[] };
  send_email?: unknown;
  r2_buckets?: unknown;
}

function staging(): Staging {
  const path = new URL('../wrangler.jsonc', import.meta.url);
  const parsed = ts.parseConfigFileTextToJson('wrangler.jsonc', readFileSync(path, 'utf8'));
  expect(parsed.error).toBeUndefined();
  return (parsed.config as { env: { staging: Staging } }).env.staging;
}

/** The other platform's Worker, sign-in project and accounts database connection (F-313). */
const OTHER_PLATFORM = [
  'grain-trading-api',
  'nfwizbcpjpqxdoojfbdr',
  'bbc915879c6848abaa08605ff7d7825c',
];

describe('apps/api/wrangler.jsonc, env.staging', () => {
  it("is this platform's Worker and project, with nothing of the other platform", () => {
    const config = staging();
    expect(config.name).toBe('petroleum');
    expect(config.vars.SUPABASE_URL).toBe('https://ubgyatbzjctsgzcsvwgc.supabase.co');
    const text = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
    for (const value of OTHER_PLATFORM) expect(text).not.toContain(value);
    // No mail and no received-mail bucket.
    expect(config.send_email).toBeUndefined();
    expect(config.r2_buckets).toBeUndefined();
  });

  // F-329-3: the one schedule is the AER job's, and it is on only while every transaction of that
  // job takes the load lock and compares the applied migrations (F-329-2), so the schedule cannot
  // reach `main` without the lock.
  it('runs the AER job twice a day, and only a job that takes the load lock', () => {
    expect(staging().triggers?.crons).toEqual(['15 14,22 * * *']);
    const worker = readFileSync(new URL('./aer-lists-db.ts', import.meta.url), 'utf8');
    const asJob = worker.slice(
      worker.indexOf('async function asJob<T>('),
      worker.indexOf('async function asMember<T>('),
    );
    const lock = asJob.indexOf('select pg_advisory_xact_lock_shared(${LOAD_LOCK_KEY}::bigint)');
    const compare = asJob.indexOf('if (now?.applied !== applied) throw new MigratedDuringRun();');
    const work = asJob.indexOf('return fn(tx);');
    expect(lock).toBeGreaterThan(0);
    expect(compare).toBeGreaterThan(lock);
    expect(work).toBeGreaterThan(compare);
    const index = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    expect(index).toContain('ctx.waitUntil(refreshAerLists(env, postgresPetroleum));');
  });

  it('binds the oil and gas data, with a local address on this machine only, as petro_api', () => {
    const petroleum = staging().hyperdrive.find((b) => b.binding === 'PETROLEUM');
    // gss-petroleum-staging: petroleum-staging as petro_api, in the owner's Cloudflare account.
    expect(petroleum?.id).toBe('b78486b05a3e4a7bab6037599af5c97b');
    const local = new URL(petroleum?.localConnectionString ?? '');
    expect(local.hostname).toBe('127.0.0.1');
    expect(local.username).toBe('petro_api');
    // One database holds both schemas.
    expect(local.pathname).toBe('/postgres');
  });
});
