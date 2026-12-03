// The parts of the local backup that decide something, kept pure so they are tested (F-398).
// scripts/backup-db.js takes a backup of petroleum-staging on the owner's computer, and
// scripts/backup-restore-check.js restores it into a throwaway local database and compares counts.
// Nothing here connects to anything. The tests use made-up values only.

import { isAbsolute, relative, resolve, win32 } from 'node:path';

/** petroleum-staging's project reference, as the Deploy workflow names it. */
export const STAGING_REF = 'ubgyatbzjctsgzcsvwgc';

// The two forms the Deploy workflow accepts for petroleum-staging's postgres login: the session
// pooler (port 5432; the transaction pooler on 6543 cannot hold an exported snapshot) or the direct
// host. Nothing else, so a login for another project, or any other server, is refused.
const POOLER = new RegExp(
  `^postgres(?:ql)?://postgres\\.${STAGING_REF}:([^@:/?#]+)@(aws-[0-9]+-[a-z0-9-]+\\.pooler\\.supabase\\.com):5432/postgres$`,
);
const DIRECT = new RegExp(
  `^postgres(?:ql)?://postgres:([^@:/?#]+)@(db\\.${STAGING_REF}\\.supabase\\.co):5432/postgres$`,
);

/** How many complete backups are kept (the owner, 2026-12-03: weekly, the last 8). */
export const KEEP = 8;
/** The default folder (the owner, 2026-12-03). */
export const DEFAULT_DIR_WIN32 = 'C:\\petroleum-backups';
/** The Docker image whose pg_dump, pg_restore and psql the backup uses. */
export const PG_IMAGE = 'postgres:17';
export const PG_IMAGE_MAJOR = 17;
/** The throwaway restore instance's project, never the normal local one (`petroleum`). */
export const RESTORE_PROJECT = 'petroleum-restore-check';
export const RESTORE_DB_PORT = 55322;
/** The services the restore instance does not start: it needs the database only. */
export const RESTORE_EXCLUDED =
  'gotrue,realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor';

export const MANIFEST_FORMAT = 1;
const STAMP = /^\d{8}T\d{6}Z$/;
const QUALIFIED = /^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/;
const FINGERPRINT = /^[0-9a-f]{32}$/;
const SHA256 = /^[0-9a-f]{64}$/;

/**
 * The connection to petroleum-staging, from the URL the owner gives. Throws, naming no part of the
 * URL, when it is not one of the two accepted forms. The password is returned for the environment
 * of the Docker command only.
 */
export function parseStagingUrl(url) {
  const text = typeof url === 'string' ? url.trim() : '';
  const pooler = POOLER.exec(text);
  const direct = pooler ? null : DIRECT.exec(text);
  const match = pooler ?? direct;
  if (!match)
    throw new Error(
      `This is not petroleum-staging's postgres login in an accepted form: the session pooler (postgres.${STAGING_REF}@aws-…pooler.supabase.com:5432/postgres) or the direct host (db.${STAGING_REF}.supabase.co:5432/postgres), with no parameters. Nothing was read.`,
    );
  let password;
  try {
    password = decodeURIComponent(match[1]);
  } catch {
    throw new Error('The password in the login could not be read (a stray %). Nothing was read.');
  }
  return {
    host: match[2],
    port: '5432',
    user: pooler ? `postgres.${STAGING_REF}` : 'postgres',
    password,
    database: 'postgres',
  };
}

/**
 * The environment a Docker container gets for the connection: every connection verifies the
 * server by name and chain against Supabase's root certificate, mounted at `certPath`.
 */
export function pgEnvironment(conn, certPath) {
  return {
    PGHOST: conn.host,
    PGPORT: conn.port,
    PGUSER: conn.user,
    PGPASSWORD: conn.password,
    PGDATABASE: conn.database,
    PGSSLMODE: 'verify-full',
    PGSSLROOTCERT: certPath,
    PGAPPNAME: 'petroleum-local-backup',
  };
}

/** Whether `dir` is `root` or inside it; on Windows, letter case is ignored. */
export function isInside(dir, root, platform = process.platform) {
  const path = platform === 'win32' ? win32 : { resolve, relative, isAbsolute };
  const a = path.resolve(dir);
  const b = path.resolve(root);
  const rel =
    platform === 'win32' ? path.relative(b.toLowerCase(), a.toLowerCase()) : path.relative(b, a);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Reads `icacls <dir>` and says whether only the owner, SYSTEM and Administrators may reach the
 * folder. `user` is DOMAIN\name of the person running it. Returns the entries that are not
 * allowed (empty when the folder is private).
 */
export function icaclsOthers(output, dir, user) {
  const allowed = new Set(
    [user, 'NT AUTHORITY\\SYSTEM', 'BUILTIN\\Administrators'].map((s) => s.toLowerCase()),
  );
  const others = [];
  let seen = 0;
  for (const raw of String(output).split(/\r?\n/)) {
    let line = raw;
    if (line.toLowerCase().startsWith(dir.toLowerCase())) line = line.slice(dir.length);
    line = line.trim();
    if (line === '' || /^Successfully processed/i.test(line)) continue;
    const entry = /^(.+?):(\([^)]*\))+$/.exec(line);
    if (!entry) {
      others.push(line);
      continue;
    }
    seen += 1;
    if (!allowed.has(entry[1].toLowerCase())) others.push(entry[1]);
  }
  if (seen === 0) others.push('(no access entries could be read)');
  return others;
}

/** Whether a folder's mode bits let anyone but its owner in (POSIX). */
export function modeIsPrivate(mode) {
  return (mode & 0o077) === 0;
}

/** The time stamp of a backup, from a Date: 20261203T061500Z. */
export function stampOf(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/** A schema or table name the scripts will put into SQL: plain lower-case identifiers only. */
export function checkName(name) {
  if (!QUALIFIED.test(name))
    throw new Error(`An unexpected table name (${JSON.stringify(name)}); nothing was backed up.`);
  return name;
}

/** One statement that counts every table, each as `name|count`, in one read. */
export function countQuery(tables) {
  if (tables.length === 0) throw new Error('No table to count.');
  return (
    tables
      .map((t) => {
        const [schema, table] = checkName(t).split('.');
        return `select '${schema}.${table}' || '|' || count(*) from "${schema}"."${table}"`;
      })
      .join(' union all ') + ' order by 1'
  );
}

/** Reads `name|count` lines into { name: count }. */
export function parseCounts(text) {
  const counts = {};
  for (const line of String(text).split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const m = /^([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\|(\d+)$/.exec(line.trim());
    if (!m) throw new Error('A count could not be read.');
    counts[m[1]] = Number(m[2]);
  }
  return counts;
}

/**
 * Reads `pg_restore --list` of an archive: the tables whose data it holds and the sequences whose
 * values it sets.
 */
export function parseArchiveList(text) {
  const tableData = new Set();
  const sequenceSet = new Set();
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\d+; \d+ \d+ (TABLE DATA|SEQUENCE SET) (\S+) (\S+) /.exec(line);
    if (!m) continue;
    (m[1] === 'TABLE DATA' ? tableData : sequenceSet).add(`${m[2]}.${m[3]}`);
  }
  return { tableData, sequenceSet };
}

/**
 * What an archive lacks: a table counted without its data, a sequence without its value. Empty
 * when the archive holds everything counted.
 */
export function archiveGaps(list, tables, sequences) {
  const gaps = [];
  for (const t of tables) if (!list.tableData.has(t)) gaps.push(`no data for ${t}`);
  for (const s of sequences) if (!list.sequenceSet.has(s)) gaps.push(`no value for ${s}`);
  for (const t of list.tableData)
    if (!tables.includes(t)) gaps.push(`data for ${t}, which was not counted`);
  return gaps;
}

/** Refuses a manifest that is not one this script wrote. */
export function checkManifest(m) {
  const bad = (what) => {
    throw new Error(`The backup's manifest is not valid (${what}).`);
  };
  if (!m || typeof m !== 'object') bad('not an object');
  if (m.format !== MANIFEST_FORMAT) bad('format');
  if (!STAMP.test(m.stamp ?? '')) bad('stamp');
  if (!Number.isInteger(m.serverMajor) || m.serverMajor < 13) bad('server version');
  if (!FINGERPRINT.test(m.migrations ?? '')) bad('migrations fingerprint');
  if (!SHA256.test(m.sha256 ?? '')) bad('hash');
  if (!Number.isInteger(m.bytes) || m.bytes <= 0) bad('size');
  if (!m.counts || typeof m.counts !== 'object' || Object.keys(m.counts).length === 0)
    bad('counts');
  for (const [name, n] of Object.entries(m.counts)) {
    if (!QUALIFIED.test(name)) bad('a table name');
    if (!Number.isInteger(n) || n < 0) bad(`the count of ${name}`);
  }
  if (!Array.isArray(m.sequences) || m.sequences.some((s) => !QUALIFIED.test(s))) bad('sequences');
  if (m.aerHashMismatches !== 0) bad('stored AER files whose hash differs');
  return m;
}

/** Every difference between the counts the backup took and those of the restored database. */
export function compareCounts(expected, actual) {
  const diffs = [];
  for (const name of Object.keys(expected).sort()) {
    if (!(name in actual))
      diffs.push(`${name}: in the backup (${expected[name]} rows), not restored`);
    else if (actual[name] !== expected[name])
      diffs.push(`${name}: ${expected[name]} rows in the backup, ${actual[name]} restored`);
  }
  for (const name of Object.keys(actual).sort())
    if (!(name in expected))
      diffs.push(`${name}: restored (${actual[name]} rows), not in the backup`);
  return diffs;
}

/**
 * Which files of the backup folder to delete: complete backups (a .dump with its .json) beyond the
 * newest `keep`, and leftovers of failed runs (a .dump or .partial without its .json, a .json
 * without its .dump) older than the newest complete backup. Nothing newer than the newest complete
 * backup is touched. Other files are left alone.
 */
export function retention(files, keep = KEEP) {
  const by = new Map();
  for (const f of files) {
    const m = /^(\d{8}T\d{6}Z)\.(dump|json|dump\.partial|json\.partial)$/.exec(f);
    if (!m) continue;
    if (!by.has(m[1])) by.set(m[1], new Set());
    by.get(m[1]).add(m[2]);
  }
  const stamps = [...by.keys()].sort().reverse();
  const complete = stamps.filter((s) => by.get(s).has('dump') && by.get(s).has('json'));
  const newest = complete[0];
  const kept = new Set(complete.slice(0, keep));
  const remove = [];
  for (const s of stamps) {
    if (kept.has(s) || newest === undefined || s >= newest) continue;
    for (const ext of by.get(s)) remove.push(`${s}.${ext}`);
  }
  return remove.sort();
}

/**
 * The restore instance's configuration, from the repository's: its own project ID and database
 * port, so it never shares a container, a volume or a port with the normal local stack.
 */
export function restoreConfig(text) {
  const lines = String(text).split(/\r?\n/);
  let replaced = 0;
  const out = lines.map((line) => {
    if (/^project_id\s*=/.test(line)) {
      replaced += 1;
      return `project_id = "${RESTORE_PROJECT}"`;
    }
    return line;
  });
  if (replaced !== 1) throw new Error('The local configuration has no single project_id line.');
  if (out.some((l) => /^\[db\]\s*$/.test(l)))
    throw new Error(
      'The local configuration already has a [db] section; the restore check cannot set its port.',
    );
  return `${out.join('\n').trimEnd()}\n\n[db]\nport = ${RESTORE_DB_PORT}\nmajor_version = ${PG_IMAGE_MAJOR}\n`;
}

/**
 * What of the restore's error output may be shown: never a value. Only pg_restore's own line
 * "pg_restore: error: COPY failed for table "<name>"" is read, and the name is shown only when it is
 * one of the backup's own tables (`known`, schema.table); every other error, a DETAIL, a CONTEXT or
 * a primary message that may quote a value included, becomes one generic line.
 */
export function safeErrorSummary(stderr, known = []) {
  const names = new Set(known.map((t) => t.split('.')[1]));
  const out = [];
  let other = false;
  for (const line of String(stderr).split(/\r?\n/)) {
    const copy = /^pg_restore: error: COPY failed for table "([a-z_][a-z0-9_]*)":/.exec(line);
    if (copy && names.has(copy[1])) out.push(`loading ${copy[1]} failed`);
    else if (line.trim() !== '') other = true;
  }
  if (other || out.length === 0)
    out.push('an error whose text is not shown, since it may hold a value');
  return [...new Set(out)];
}

/**
 * The only access the restore instance may allow: its superuser over the container's own socket.
 * pg_hba_file_rules rows as `type|database|user_name|auth_method`; anything else is refused.
 */
export const RESTORE_HBA = 'local all supabase_admin trust\n';
export function hbaIsSocketOnly(rows) {
  const lines = String(rows)
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  return lines.length === 1 && lines[0].trim() === 'local|{all}|{supabase_admin}|trust';
}

/**
 * What of the hosted read's error output may be shown (a connection refused, a password wrong, a
 * lock not granted): the client's own error lines, without the DETAIL, CONTEXT, LINE and HINT lines
 * that come after them. A read of the hosted database prints no row.
 */
export function readErrorLines(stderr) {
  return String(stderr)
    .split(/\r?\n/)
    .filter((l) => /^(pg_dump|pg_restore|psql): error:/.test(l) || /^(ERROR|FATAL):/.test(l))
    .map((l) => l.slice(0, 300));
}

/**
 * Whether /proc/net/tcp or tcp6 text shows a socket listening on `port` (state 0A). Unreadable
 * text counts as listening.
 */
export function tcpListening(text, port) {
  if (!String(text).includes('local_address')) return true;
  const hex = port.toString(16).toUpperCase().padStart(4, '0');
  for (const line of String(text).split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 4 || cols[0] === 'sl') continue;
    if (cols[1].split(':').at(-1).toUpperCase() === hex && cols[3] === '0A') return true;
  }
  return false;
}
