// The lock that keeps a migration and a load apart (F-323; docs/AI_WORKFLOW.md §11.6).
//
// One advisory lock in the database, by one fixed key. A migration takes it exclusively as its own
// first act, inside its own transaction, so the session that changes the database is the one that
// holds the lock, and it is released only when that transaction ends. A load takes it shared inside
// its write transaction (LOADER_STATEMENTS). So a migration waits for the loads that are writing,
// and a load waits for a migration and then sees the new schema version.
//
// Used by the gate (review-gate.js: a new migration without the header is refused) and by the
// Deploy workflow (the commands at the end of this file). No dependencies: the Merge policy runs it
// from main's checkout without an install.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The key. Never change it: every side must name the same one. */
export const LOCK_KEY = '732303230323';
/** How long a migration waits for the loads that are writing before it gives up, nothing applied. */
export const LOCK_WAIT = '20min';

/** The first two statements of every new migration, exactly. */
export const MIGRATION_HEADER = [
  `set local lock_timeout = '${LOCK_WAIT}';`,
  `select pg_advisory_xact_lock(${LOCK_KEY});`,
];

/**
 * The first statements of a loader's write transaction: the shared lock, then the schema version
 * compared with the one the run read at its start.
 */
export function loaderStatements(schemaVersion) {
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1)
    throw new Error('The schema version must be a positive whole number.');
  return [
    `select pg_advisory_xact_lock_shared(${LOCK_KEY});`,
    `do $$ begin if petro.schema_version() <> ${String(schemaVersion)} then raise exception 'The database changed while this load was being prepared (schema version %, expected ${String(schemaVersion)}); nothing was written.', petro.schema_version(); end if; end $$;`,
  ];
}

/**
 * Whether a migration's text begins with the header: after blank lines and whole-line `--`
 * comments only, its first two lines are the two statements, each alone on its line.
 */
export function hasLockHeader(sql) {
  const lines = sql
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('--'));
  return lines[0] === MIGRATION_HEADER[0] && lines[1] === MIGRATION_HEADER[1];
}

/**
 * Whether a migration ends or restarts its own transaction, which would give the lock up before
 * the migration is done: a statement of its own that begins with `commit`, `end`, `rollback`,
 * `abort`, `begin`, `start` or `prepare transaction`. Comments, quoted text and dollar-quoted
 * bodies (a function's `begin … end`) are set aside first, in one pass. A body written without
 * dollar quotes (`begin atomic`) is refused too: write it dollar-quoted.
 */
export function leavesItsTransaction(sql) {
  const bare = sql.replace(
    /--[^\n]*|\/\*[\s\S]*?\*\/|(\$[A-Za-z_]*\$)[\s\S]*?\1|'(?:[^']|'')*'|"(?:[^"]|"")*"/g,
    ' ',
  );
  return bare
    .split(';')
    .some((statement) =>
      /^\s*(commit|end|rollback|abort|begin|start\s+transaction|prepare\s+transaction)\b/i.test(
        statement,
      ),
    );
}

const MIGRATION_FILE = /^(\d+)_[^/]*\.sql$/;

/**
 * The migration files not yet applied: those whose version (the digits before the first
 * underscore) is not among the applied versions. Sorted. A file that is not named as a migration,
 * or an applied version that is not digits, is an error: nothing is guessed.
 */
export function pendingMigrations(fileNames, appliedVersions) {
  const applied = new Set();
  for (const version of appliedVersions) {
    if (!/^\d+$/.test(version)) throw new Error('An applied version is not a number.');
    applied.add(version);
  }
  const pending = [];
  for (const name of fileNames) {
    const version = MIGRATION_FILE.exec(name)?.[1];
    if (!version) throw new Error(`${name} is not named as a migration (<digits>_<name>.sql).`);
    if (!applied.has(version)) pending.push(name);
  }
  return pending.sort();
}

/** What the Deploy workflow's variable may say (the owner sets it; docs/AI_WORKFLOW.md §11.6). */
export const LOADS_LOCKED = 'locked';

/**
 * Whether the deploy may apply what is pending, and why not. `loads` is the repository variable
 * PETROLEUM_LOADS: `locked` is the owner's word that every loader that writes into this database
 * takes the lock. It is a standing fact, not a pause: a run that was queued earlier may still carry
 * the variable's earlier value, so no value means "for this one migration" (F-323-R1-01). Anything
 * else refuses a pending migration; with nothing pending there is nothing to refuse.
 */
export function deployDecision({ pending, withoutHeader, leavingTransaction = [], loads }) {
  if (pending.length === 0) return { apply: true, reason: 'No migration is pending.' };
  if (withoutHeader.length > 0)
    return {
      apply: false,
      reason: `Pending without the lock header (scripts/review-migration-lock.js): ${withoutHeader.join(', ')}. Nothing was applied.`,
    };
  if (leavingTransaction.length > 0)
    return {
      apply: false,
      reason: `Pending, and ending their own transaction, which gives the lock up: ${leavingTransaction.join(', ')}. Nothing was applied.`,
    };
  if (loads !== LOADS_LOCKED)
    return {
      apply: false,
      reason: `Pending: ${pending.join(', ')}. The repository variable PETROLEUM_LOADS is not "locked", so a load could run beside the migration. Nothing was applied (docs/AI_WORKFLOW.md §11.6).`,
    };
  return { apply: true, reason: `Pending: ${pending.join(', ')}. Loads: ${loads}.` };
}

// The Deploy workflow's command: `node scripts/review-migration-lock.js deploy-check <migrations
// folder>`, with the applied versions on standard input, one a line (psql -tA), and PETROLEUM_LOADS
// in the environment. Exit 0 when the deploy may go on; 1, with the reason, when it may not.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, folder] = process.argv.slice(2);
  if (command !== 'deploy-check' || !folder) {
    console.error('Usage: review-migration-lock.js deploy-check <migrations folder> < versions');
    process.exit(2);
  }
  try {
    const applied = readFileSync(0, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const pending = pendingMigrations(
      readdirSync(folder).filter((name) => name.endsWith('.sql')),
      applied,
    );
    const withoutHeader = pending.filter(
      (name) => !hasLockHeader(readFileSync(join(folder, name), 'utf8')),
    );
    const leavingTransaction = pending.filter((name) =>
      leavesItsTransaction(readFileSync(join(folder, name), 'utf8')),
    );
    const decision = deployDecision({
      pending,
      withoutHeader,
      leavingTransaction,
      loads: process.env.PETROLEUM_LOADS ?? '',
    });
    console.log(decision.reason);
    process.exit(decision.apply ? 0 : 1);
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)} Nothing was applied.`);
    process.exit(1);
  }
}
