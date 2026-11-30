// The lock that keeps a migration and a load apart (F-323; docs/AI_WORKFLOW.md §11.6).
//
// One advisory lock in the database, by one fixed key. A migration takes it exclusively as its own
// first act, inside its own transaction, so the session that changes the database is the one that
// holds the lock, and it is released only when that transaction ends. A load takes it shared inside
// its write transaction (beginLoad). So a migration waits for the loads that are writing,
// and a load waits for a migration and then sees the new schema version.
//
// Two loads never overlap either (F-344; AGENTS.md rule 7): before the shared lock, every loader's
// write transaction takes its turn, a second key held exclusively until the transaction ends. A
// load waiting for its turn holds nothing yet, so a migration waits only for the load that is
// writing. The Worker's AER job takes no turn (the owner left it to Claude, 2026-11-30): its many
// small transactions cannot wait out a load, it writes only its own aer_* tables, and it has no size
// guard; it still takes the shared lock, so it and a migration never overlap.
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

/**
 * The loaders' turn (F-344): one load writes at a time. Never change it, nor let it equal LOCK_KEY
 * or the database tests' barrier (732303230324).
 */
export const LOAD_TURN_KEY = '732303230325';
/**
 * How long a load waits for its turn (and, after it, for the other locks of its transaction)
 * before it gives up with nothing written. Short enough to leave each loader workflow time to
 * write within its job's limit (F-344-D1-03): a load that gives up is simply run again.
 */
export const LOAD_TURN_WAIT = '10min';

/** The first two statements of every new migration, exactly. */
export const MIGRATION_HEADER = [
  `set local lock_timeout = '${LOCK_WAIT}';`,
  `select pg_advisory_xact_lock(${LOCK_KEY});`,
];

/**
 * What a load compares before and after it prepares: every applied migration, as one fingerprint.
 * A migration's row in the history is written in the migration's own transaction, so this changes
 * with every migration applied, an older one applied late included (F-323-R1-03, F-323-2-D1-03),
 * with no rule for a migration's author to follow. A loader workflow reads it once, before it
 * downloads anything (psql -tA), and hands it on as PETRO_MIGRATIONS_APPLIED.
 */
export const APPLIED_QUERY =
  "select md5(coalesce(string_agg(version, ',' order by version), '')) from supabase_migrations.schema_migrations";
export const APPLIED_VARIABLE = 'PETRO_MIGRATIONS_APPLIED';
const FINGERPRINT = /^[0-9a-f]{32}$/;

/**
 * The first statements of a loader's write transaction, after `begin`: the shared lock, then the
 * applied migrations compared with the fingerprint the run read at its start. The lock comes first,
 * so a load that waited for a migration reads the history only after that migration is in.
 */
export function loaderStatements(applied) {
  if (typeof applied !== 'string' || !FINGERPRINT.test(applied))
    throw new Error(
      `${APPLIED_VARIABLE} is not the fingerprint of the applied migrations (32 hexadecimal characters); nothing was written.`,
    );
  return [
    `select pg_advisory_xact_lock_shared(${LOCK_KEY});`,
    `do $$ begin if (${APPLIED_QUERY}) is distinct from '${applied}' then raise exception 'The database was migrated while this load was being prepared; nothing was written by this transaction.'; end if; end $$;`,
  ];
}

/**
 * How a load's transaction begins. Read committed, said outright: each statement then sees what was
 * committed before it started, so the comparison made after the lock is granted sees the migration
 * the load waited for, whatever the session's default isolation level is (F-323-2-R1-02).
 */
export const LOAD_BEGIN = 'begin isolation level read committed;';

/**
 * How every loader opens a write transaction: `begin`, a bounded wait, its turn (F-344), the shared
 * lock, the comparison. The turn comes first, so a load still waiting for it holds no lock a
 * migration waits on. It throws when the run was not given the fingerprint, so a generator cannot
 * print a write without the locks.
 */
export function beginLoad(env = process.env) {
  const [shared, check] = loaderStatements(env[APPLIED_VARIABLE]);
  return [
    LOAD_BEGIN,
    `set local lock_timeout = '${LOAD_TURN_WAIT}';`,
    `select pg_advisory_xact_lock(${LOAD_TURN_KEY});`,
    shared,
    check,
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
 * A migration's own statements: its text outside comments, quoted text and dollar-quoted bodies,
 * split at `;`. One pass, linear in the text. It knows `--` comments, block comments with their
 * nesting, '…' with '' doubled, E'…' with backslash escapes, "…" and $tag$…$tag$ (a `$` inside a
 * name, as in load$state$, opens nothing). Returns null when a quote or a comment never ends:
 * nothing is guessed.
 */
export function ownStatements(sql) {
  const statements = [];
  let current = '';
  let i = 0;
  const n = sql.length;
  // Where the last '…' ended and whether it took escapes: a string continued on the next line
  // ('a'<newline>'b') is the same string, and keeps the first part's escapes (F-323-2-R1-03).
  let lastQuote = { end: -1, escapes: false };
  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === '-' && next === '-') {
      const end = sql.indexOf('\n', i);
      i = end < 0 ? n : end;
      current += ' ';
    } else if (c === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1;
          i += 2;
        } else i += 1;
      }
      if (depth > 0) return null;
      current += ' ';
    } else if (c === "'" || c === '"') {
      // E'…' takes backslash escapes; the E is the last character of `current`, alone as a word.
      const continued =
        c === "'" && lastQuote.end >= 0 && /^\s*\n\s*$/.test(sql.slice(lastQuote.end, i));
      const escapes =
        c === "'" && (continued ? lastQuote.escapes : /(^|[^A-Za-z0-9_$])[eE]$/.test(current));
      i += 1;
      for (;;) {
        if (i >= n) return null;
        if (escapes && sql[i] === '\\') i += 2;
        else if (sql[i] === c && sql[i + 1] === c) i += 2;
        else if (sql[i] === c) break;
        else i += 1;
      }
      i += 1;
      if (c === "'") lastQuote = { end: i, escapes };
      current += ' ';
    } else if (/[A-Za-z_\u0080-\uffff]/.test(c)) {
      // A name or keyword, with any digits and `$` it holds, taken whole.
      let end = i + 1;
      while (end < n && /[A-Za-z0-9_$\u0080-\uffff]/.test(sql[end])) end += 1;
      current += sql.slice(i, end);
      i = end;
    } else if (c === '$') {
      const tag = /^\$(?:[A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*)?\$/.exec(
        sql.slice(i, i + 130),
      )?.[0];
      if (!tag) {
        // A parameter ($1) or a stray sign.
        current += c;
        i += 1;
      } else {
        const end = sql.indexOf(tag, i + tag.length);
        if (end < 0) return null;
        i = end + tag.length;
        current += ' ';
      }
    } else if (c === ';') {
      statements.push(current);
      current = '';
      i += 1;
    } else {
      current += c;
      i += 1;
    }
  }
  statements.push(current);
  return statements.map((statement) => statement.trim()).filter(Boolean);
}

/**
 * Whether a migration ends or restarts its own transaction, which would give the lock up before
 * the migration is done: a statement of its own that begins with `commit`, `end`, `rollback`,
 * `abort`, `begin`, `start transaction` or `prepare transaction`. A text that cannot be read (a
 * quote or comment that never ends) counts as leaving. A function body written without dollar
 * quotes (`begin atomic`) is refused too: write it dollar-quoted.
 */
export function leavesItsTransaction(sql) {
  const statements = ownStatements(sql);
  if (statements === null) return true;
  return statements.some((statement) =>
    /^(commit|end|rollback|abort|begin|start\s+transaction|prepare\s+transaction)(?![A-Za-z0-9_$])/i.test(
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
