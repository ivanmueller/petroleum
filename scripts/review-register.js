// The review findings register (docs/reviews/<ID>.md, docs/AI_WORKFLOW.md §11.5): reading it, and
// sorting a pull request's changed files into risk tiers (§11.6); and the audit register of a review
// section (docs/reviews/AUDIT-<A to H>.md, §11.7), which the unlock check reads (§11.8). Shared by
// the Codex review runner (.claude/skills/codex-review/run-review.js) and the GitHub check
// (scripts/review-gate.js). No dependencies: it runs from a bare checkout in GitHub Actions.
import { createHash } from 'node:crypto';

/**
 * Finding statuses. `confirmed` and `requires-decision` block a merge: a finding is fixed, or given
 * one of the other statuses with its evidence. A serious finding (`isSerious`) that is fixed needs
 * Codex's check.
 */
export const STATUSES = [
  'confirmed',
  'fixed',
  'duplicate',
  'rejected',
  'accepted-limitation',
  'requires-decision',
  // F-251: real, but in code the pull request did not change and the same on the base branch;
  // recorded in the tracker instead of blocking (checked against git by review-gate.js).
  'pre-existing',
  // F-324: real, not serious, and left for the tracker item its Evidence names. Never for a P1 or
  // a security finding, and never in an audit.
  'deferred',
];
export const BLOCKING_STATUSES = ['confirmed', 'requires-decision'];
export const SEVERITIES = ['P1', 'P2', 'P3'];
/**
 * Code review rounds of a pull request that run in any case (the owner's rule, 2026-11-26, F-324):
 * three, the full review and two verifications. It was 5 (F-251).
 */
export const AUTO_ROUNDS = 3;
/**
 * The most rounds that run without the owner (the owner, 2026-12-02, F-389: "keep reviewing if it's
 * recommended"): a fourth and a fifth run only when one is needed (extraRoundNeed), never to polish.
 * Beyond it only with the owner's label.
 */
export const EXTENDED_ROUNDS = 5;
export const MAX_ROUNDS = EXTENDED_ROUNDS;
/** Rounds of a section's audit that run without the owner's approval: unchanged by F-324. */
export const AUDIT_ROUNDS = 5;
/**
 * A serious finding (F-324, R2): a P1, or one Codex marked security-sensitive, which the register
 * records as `/S` after the severity (`P2/S`). Only a serious finding the change itself introduces
 * holds a pull request; every other finding is fixed, or set aside with its evidence.
 */
export const isSerious = (finding) =>
  finding.severity === 'P1' || finding.security === true || finding.security_sensitive === true;
/**
 * The tracker items a finding's Evidence names: `F-320`, `F-319-2`. A finding's own ID
 * (`F-324-R1-01`) is not one.
 */
export const trackerIds = (text) => (text ?? '').match(/\bF-\d+(?:-\d+)?(?![\w-])/g) ?? [];
/**
 * Whether a finding counts as pre-existing (F-324, R3, as the owner settled it after the design
 * review): its lines are the same at the merge base, which the runner and the gate check against
 * git; and, for a serious finding, Codex itself says the change neither introduces, exposes nor
 * worsens it. Unchanged lines alone are not enough there: a change elsewhere can open old code to
 * more people.
 */
export const preExistingVerdict = ({ unchanged, codexFlag, serious }) =>
  unchanged === true && (!serious || codexFlag === true);
/**
 * The record of findings carried to the audits (docs/reviews/CARRIED.md): known problems in the
 * copied code, and every finding a pull request records as pre-existing (F-251). Rows are only
 * added, never changed or removed (review-gate.js); each is closed in its section's audit register.
 */
export const CARRIED_PATH = 'docs/reviews/CARRIED.md';
/** The tracker, where the item a deferred finding names must be (F-324). */
export const FEATURES_PATH = 'docs/FEATURES.md';
/**
 * Where findings set aside are recorded: a pre-existing finding's ID in the carried record, a
 * deferred finding's item in the tracker. Both may change after the last review: neither is
 * reviewed as part of a change (the carried record only gains rows, the tracker is an ordinary
 * document), and a finding of the last round could not be set aside otherwise.
 */
export const TRACKER_FILES = [CARRIED_PATH, FEATURES_PATH];
/**
 * A tracker item's own file (F-371-3): one file per item, so that two pull requests never edit the
 * same lines of the tracker. Exactly `docs/items/F-<n>.md`; any other path under docs/items/ is an
 * ordinary file of its kind. An item file is a record and holds no rule.
 */
export const ITEM_PATH = /^docs\/items\/F-[0-9]+\.md$/;
export const isItemPath = (path) => ITEM_PATH.test(path);
/** A file a finding may be set aside in after the last review: TRACKER_FILES, or an item's file. */
export const isTrackerFile = (path) => TRACKER_FILES.includes(path) || isItemPath(path);
/**
 * Whether the tracker at one commit holds the item `id` (`F-<n>` or `F-<n>-<m>`): the tracker
 * document mentions it, or the item's own file is there, headed by its number, and, for an ID
 * with a suffix, mentions that ID. `fileAt(path)` gives a file's text at that commit, or null.
 */
export function trackerHolds(id, fileAt) {
  const mentions = (text) => new RegExp(`\\b${id}(?![\\w-])`).test(text ?? '');
  if (mentions(fileAt(FEATURES_PATH))) return true;
  const item = /^F-\d+/.exec(id)?.[0];
  if (!item) return false;
  const text = fileAt(`docs/items/${item}.md`);
  if (text === null || text === undefined) return false;
  if (!text.startsWith(`# ${item}:`)) return false;
  return item === id || mentions(text);
}

/**
 * A finding's Where cell as a place in a file: `path:line` or `path:start-end` (backticks allowed).
 * Null for anything else (`PLAN`, a path without a line, several places).
 */
export function whereLines(where) {
  const m = /^([^\s:`]+):(\d+)(?:-(\d+))?$/.exec((where ?? '').replace(/`/g, '').trim());
  if (!m) return null;
  const start = Number(m[2]);
  const end = Number(m[3] ?? m[2]);
  if (start < 1 || end < start) return null;
  return { path: m[1], start, end };
}
/** The pull request label by which only the owner allows rounds beyond the limits. */
export const OWNER_APPROVAL_LABEL = 'owner-approved-extra-review-round';
/**
 * The pull request label by which only the owner approves merging a high-risk pull request (F-150).
 * It approves one head commit: a push after it removes it (the Merge policy workflow).
 */
export const OWNER_MERGE_LABEL = 'owner-approved-merge';

/**
 * Whether round `round` (1, 2, …) may run. `issues` is kept for callers and no longer read. Rounds
 * 1 to `limit` run in any case (3 for a pull request's code reviews, F-324; 5 for an audit). From
 * there to `extendedLimit` (F-389; the runner passes 5 for a pull request, and by default there is
 * no such span) a round runs only when it is needed: `need` is extraRoundNeed's answer. Beyond
 * that, or after an escalation, only with the owner's approval. The limit decides (R4): after the
 * last round a pull request merges if nothing serious is open, and stops for the owner if
 * something is.
 */
export function roundAllowed(
  round,
  issues,
  {
    ownerApproved = false,
    escalated = false,
    limit = AUTO_ROUNDS,
    extendedLimit = limit,
    need = null,
  } = {},
) {
  if (ownerApproved) return { allowed: true, reason: 'the owner approved more rounds' };
  if (escalated)
    return {
      allowed: false,
      reason: 'the loop was escalated to the owner; only the owner can continue it',
    };
  if (round <= limit) return { allowed: true, reason: `round ${round} of ${limit}` };
  if (round <= extendedLimit) {
    if (need?.refused) return { allowed: false, reason: need.refused };
    if (need?.needed)
      return {
        allowed: true,
        reason: `round ${round} of at most ${extendedLimit}: ${need.needed}`,
      };
    return {
      allowed: false,
      reason: `${limit} rounds ran and a round beyond them runs only when it is needed: nothing serious is open in the register (record the last round first) and nothing the pull request changed is left unread after taking the base branch in. Settle the findings (a small fix that would need a verification is deferred instead) and run the evidence check`,
    };
  }
  return {
    allowed: false,
    reason: `${extendedLimit} rounds ran, the last without the owner's approval; bring the owner the cause and the options`,
  };
}

/**
 * Whether a round beyond the third is needed (F-389), from the register in the working tree
 * (`outcome`: registerOutcome's answer) and from git (the runner): `unread`, what the pull request
 * itself changed since the last reviewed commit after taking the base branch in (ownChangesBetween,
 * without its register and the tracker; empty when the base branch was not taken in), and `undone`,
 * the base branch's changes that the merge threw away (baseChangesUndone).
 *   - A register that waits for the owner (escalated, a finding that requires a decision) gets no
 *     round by itself, whatever else holds (F-389-D1-01).
 *   - A change of the base branch thrown away is put back first: no round can read it, so a round
 *     spent before that is wasted (F-389-D1-02).
 *   - Needed: a serious finding still open (confirmed, or fixed and not yet verified), or files of
 *     the pull request's own left unread after the base branch was taken in (F-373).
 * Returns { needed: reason | null, refused: reason | null }.
 */
export function extraRoundNeed({ outcome, unread = [], undone = [] }) {
  if (outcome.state === 'owner')
    return {
      needed: null,
      refused:
        'the register waits for the owner (escalated, or a finding that requires a decision); only the owner can continue the loop',
    };
  if (undone.length)
    return {
      needed: null,
      refused: `a merge of the base branch kept this pull request's version over the base branch's change (${undone.join(', ')}), which no round can read: take the base branch's change into the file first`,
    };
  if (outcome.serious.length)
    return { needed: `${outcome.serious.join(', ')} is serious and still open`, refused: null };
  if (unread.length)
    return {
      needed: `the base branch was taken in and no round has read ${unread.join(', ')}`,
      refused: null,
    };
  return { needed: null, refused: null };
}

/**
 * The files whose change on main changes the merge rules GitHub enforces (F-151): the gate scripts
 * and the workflows that run them. A change to them withdraws automatic merging from other open pull
 * requests until they are checked again (policy-refresh.yml lists the same paths).
 */
export const RULE_PATHS = [
  'scripts/review-',
  '.github/workflows/merge-policy.yml',
  '.github/workflows/policy-refresh.yml',
];
export const changesRules = (paths) =>
  paths.some((path) => RULE_PATHS.some((rule) => path.startsWith(rule)));

/**
 * The review sections of the data layer (docs/PETROLEUM_SPLIT_PLAN.md §4.2, step 4). Each has an
 * audit register, docs/reviews/AUDIT-<letter>.md; owner-only mode can be left only when all of them
 * are reviewed (review-gate.js, the unlock check).
 */
export const AUDIT_SECTIONS = {
  A: 'Access, the import, the deploy',
  B: 'Wells and production',
  C: 'Land',
  D: 'Facilities, pipelines, operators',
  E: "The AER's daily lists",
  F: 'Geology, prices, frac, royalties',
  G: 'Remote layers and the grid',
  H: 'Ask the map',
};
export const auditRegisterPath = (section) => `docs/reviews/AUDIT-${section}.md`;
export const isAuditRegisterPath = (path) => /^docs\/reviews\/AUDIT-[A-Z]\.md$/.test(path);
/**
 * The owner-only lock's record (§11.8): `{ "ownerOnly": true }` while the platform is to serve the
 * owner alone. It is a record in Git: nothing at run time reads it until step 3 builds that.
 */
export const LOCK_PATH = 'scripts/review-lock.json';
/**
 * The lock's state in a file's text: 'on' or 'off' for a JSON object whose ownerOnly is a boolean,
 * 'invalid' for anything else (missing, unreadable, another value). An invalid lock is never read
 * as off: a pull request must leave it valid, and leaving 'on' or 'invalid' for 'off' is an unlock.
 */
export function lockState(text) {
  try {
    const lock = JSON.parse(text);
    if (lock && typeof lock === 'object' && typeof lock.ownerOnly === 'boolean')
      return lock.ownerOnly ? 'on' : 'off';
  } catch {
    // invalid
  }
  return 'invalid';
}
export const lockSaysOwnerOnly = (text) => lockState(text) === 'on';

/** Files that are never a register: the folder's guide, the accepted limits, the carried findings. */
export const REGISTER_EXCLUDED = [
  'docs/reviews/README.md',
  'docs/reviews/ACCEPTED.md',
  CARRIED_PATH,
];
/** A pull request's own register; a section's audit register is not one. */
export const isRegisterPath = (path) =>
  /^docs\/reviews\/[A-Za-z0-9._-]+\.md$/.test(path) &&
  !REGISTER_EXCLUDED.includes(path) &&
  !isAuditRegisterPath(path);

/**
 * The database folders: accounts (supabase/) and the oil and gas data (petroleum/supabase/). They
 * become one folder in step 2 of the plan; this list changes with it.
 */
export const DATABASE_ROOTS = ['supabase', 'petroleum/supabase'];

// The four tiers (docs/PETROLEUM_SPLIT_PLAN.md §3.2, docs/AI_WORKFLOW.md §11.6). A path's tier is
// the least a change to it can be; Codex's review names the tier it found, and a register that
// states a higher one is held to it (review-gate.js).
//
// Governance: what enforces the process and the rules it holds (the owner, 2026-12-01, F-371-1): the
// machinery that decides merging, the agents' instructions and configuration (Codex and Claude load
// them as instructions, and a skill's or command's header can grant permissions: F-371-1-D1-01, D1-02),
// the rules documents, the accepted limits and the audit registers. Held for the owner's approval of
// the exact commit, so the process can never loosen its own safeguards unattended; also meets every
// high-risk requirement.
const GOVERNANCE = [
  // Every workflow, switched on or off (.github/workflows-off/), loader workflows included.
  /^\.github\//,
  // Agent instructions and configuration at any depth (F-150-D1-04).
  /(^|\/)\.(claude|gemini|codex|cursor)\//,
  /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/,
  /(^|\/)\.cursorrules$/,
  // The gate's scripts and tests, the owner-only lock (scripts/review-lock.json), the merge guard
  // and the documents' size check.
  /^scripts\/(review-|guard-)/,
  // The rules documents that set the steps, the locks and the review sections. They keep the owner's
  // approval: the gate learns a higher tier only from the pull request's own register, which its
  // author writes, so a weakening recorded as normal would merge without the owner (F-371-1-R1-01).
  /^docs\/(PETROLEUM_SPLIT_PLAN|AI_WORKFLOW|AI_CODING_SYSTEM)\.md$/,
  /^docs\/reviews\/README\.md$/,
  // The accepted limits: the runner gives each to Codex as not to be raised again.
  /^docs\/reviews\/ACCEPTED\.md$/,
  // A section's audit register carries the owner's sign-off: it changes only with his approval.
  /^docs\/reviews\/AUDIT-[A-Z]\.md$/,
];
// High risk: a design review before the code and a final review of the whole pull request (§11.6).
const HIGH = [
  // The database: migrations, grants, policies, pgTAP tests, local configuration.
  /^supabase\//,
  /^petroleum\/supabase\//,
  /^packages\/database\//,
  // The whole Worker, its tests apart: every route, read-only ones too (a route decides who sees
  // data), the scheduled job, and everything sent to another company's service (F-150-R3-01).
  /^apps\/api\/(?!.*\.test\.ts$)/,
  // The loaders and the scripts that build shipped or loaded data, their tests apart. (Their
  // workflows are governance.)
  /^scripts\/(?!.*\.test\.js$)/,
  // The domain package, its tests apart: the readers of each publisher's files, the calculations
  // and the contracts between the Worker and the screens. The plan names "the calculation modules";
  // the whole package is taken, so that a new module is never normal for want of a line here.
  /^packages\/domain\/src\/(?!.*\.test\.ts$)/,
  // Files served with the app are open to anyone, with no sign-in: only open data may be among them.
  /^apps\/web\/public\//,
  // The web app's sign-in, its calls to the API, who it thinks is signed in, what it keeps from the
  // server and drops at sign-out, what it fetches from other services, and its calculations
  // (F-150-R1-03; Codex's review of 342c0cd). A component that computes is listed by name.
  /^apps\/web\/src\/auth\//,
  /^apps\/web\/src\/lib\/(api|supabase|useMe|useApiResource|layerApi|mapLayers|mapLayerPrepare|mapbox|download|wellRoyalty)\.(?!.*test\.)/,
  /^apps\/web\/src\/components\/(FacilityMap|WellRoyalty)\.tsx$/,
  // The new app (F-455-2), before its first code: files served without sign-in; its sign-in, its
  // calls to the Worker and what it keeps and drops at sign-out; and the map's requests.
  /^apps\/console\/public\//,
  /^apps\/console\/src\/(api|auth|map)\//,
  // The tests that hold safeguards: the API's routing and sign-in, its database access as the API
  // role (organization isolation, denials), and the browser tests' setup and configuration.
  /^apps\/api\/src\/(index|auth|members|logins|respond|db)\.test\.ts$/,
  /^apps\/api\/src\/.*\.db\.test\.ts$/,
  /^tests\/e2e\/(?!specs\/[^/]*\.spec\.ts$)/,
  // Configuration that decides what is built, checked or run.
  /(^|\/)tsconfig[^/]*\.json$/,
  /(^|\/)(vite|vitest|vitest\.db|playwright)\.config\.[cm]?[jt]s$/,
  /^eslint\.config\.js$/,
  // The other platform's money logic, until the strip removes it (step 2).
  /^apps\/web\/src\/lib\/(freight|fx|orderBook|quotes|workspaceQuotes)\./,
  /(^|\/)wrangler\.jsonc?$/,
  /(^|\/)package\.json$/,
  /^pnpm-(lock|workspace)\.yaml$/,
  /^\.env\.example$/,
];
// Never cosmetic, whatever their kind: documents that record the owner's decisions and the
// contracts (reviewed like code), every register, and every style sheet: the gate cannot tell
// spacing from a focus outline, a status colour or a source line's visibility, so no style sheet
// skips review by its path (Codex's review of 342c0cd). Tests changed on their own, and everything
// not named here, are normal too (fileTier's last line).
/** The records and the history: the only documents under docs/ or at the top that stay cosmetic. */
export const DOCUMENTS_CAN_BE_COSMETIC = new Set([
  // The records, edited by every pull request (docs/reviews/CARRIED.md is held by its own rule).
  'docs/HANDOFF.md',
  'docs/FEATURES.md',
  'docs/CHANGELOG.md',
  // The history, searched only.
  'docs/FEATURES_OIL_GAS.md',
  'docs/HANDOFF_HISTORY.md',
  'docs/FEATURES_DONE.md',
  // The other platform's, removed or rewritten in step 2 (AGENTS.md, "Read by task").
  'README.md',
  'MASTER_PROJECT_SPECIFICATION.md',
  'docs/PRODUCT.md',
  'docs/TRADING_RULES.md',
  'docs/ACCEPTANCE_TESTS.md',
  'docs/BUILD_PLAN.md',
  'docs/REFERENCES.md',
]);
const NORMAL = [
  /^docs\/(DECISIONS|DATA_MODEL|API|ARCHITECTURE)\.md$/,
  // Every document under docs/ and at the top of the repository, whatever its name, so a rules
  // document added under a new name is never cosmetic (F-371-1-D1-03): the review loop's plan, the
  // project's setup, the specification, the design system and any added later. Only the records and
  // the history, listed by name in DOCUMENTS_CAN_BE_COSMETIC, stay ordinary documents.
  (path) =>
    (/^docs\/.*\.md$/.test(path) || /^[^/]+\.md$/.test(path)) &&
    !DOCUMENTS_CAN_BE_COSMETIC.has(path) &&
    // A tracker item's own file is a record, as the tracker is (F-371-3).
    !isItemPath(path),
  /^docs\/reviews\//,
  /\.css$/,
  // Every screen path of the new app, Markdown included, so none takes the documents-only
  // exemption before the screen check (F-455-2-D1-03).
  (path) => isConsoleScreenPath(path),
];
// Cosmetic: CI and a look at the result, no Codex round. Ordinary documents only.
const COSMETIC = [/\.md$/];

export function fileTier(path) {
  if (GOVERNANCE.some((re) => re.test(path))) return 'governance';
  // The carried record only ever gains rows (review-gate.js checks that before any exemption), and a
  // row only adds an obligation: adding one needs no review of its own.
  if (path === CARRIED_PATH) return 'cosmetic';
  if (HIGH.some((re) => re.test(path))) return 'high';
  if (NORMAL.some((rule) => (typeof rule === 'function' ? rule(path) : rule.test(path))))
    return 'normal';
  if (COSMETIC.some((re) => re.test(path))) return 'cosmetic';
  return 'normal';
}

export const TIERS = ['cosmetic', 'normal', 'high', 'governance'];
const TIER_ORDER = Object.fromEntries(TIERS.map((tier, i) => [tier, i]));
/** The higher of two tiers; a name that is not a tier counts as the lowest. */
export const higherTier = (a, b) => ((TIER_ORDER[b] ?? 0) > (TIER_ORDER[a] ?? 0) ? b : a);
/** Tiers that must meet the stronger high-risk requirements. */
export const STRONG_TIERS = ['high', 'governance'];

/** The highest tier among the changed files, with the files that set it. */
export function changeTier(paths) {
  let tier = 'cosmetic';
  for (const path of paths) tier = higherTier(tier, fileTier(path));
  return { tier, because: paths.filter((path) => fileTier(path) === tier) };
}

/** An ordinary document: Markdown outside the governance files and the documents reviewed like code. */
export const isDocument = (path) => path.endsWith('.md') && fileTier(path) === 'cosmetic';
/** Documents only: no Codex review needed. */
export const documentsOnly = (paths) => paths.length > 0 && paths.every(isDocument);
/** Cosmetic only: no Codex review needed. By path, the same as documents only. */
export const cosmeticOnly = (paths) =>
  paths.length > 0 && paths.every((path) => fileTier(path) === 'cosmetic');

/**
 * The one table under a heading, read strictly (Codex's review of 342c0cd): the heading appears
 * once; its table's header names exactly `columns`, in order; every row has as many cells; nothing
 * else under the heading looks like a table row. Returns { rows, problems }; rows are keyed by the
 * lower-cased column names. A cell cannot hold a "|".
 */
export function readTable(lines, heading, columns) {
  const problems = [];
  const starts = lines
    .map((line, i) => (line.trim().toLowerCase() === heading.toLowerCase() ? i : -1))
    .filter((i) => i >= 0);
  if (starts.length !== 1)
    return {
      rows: [],
      problems: [
        starts.length ? `"${heading}" appears ${starts.length} times.` : `No "${heading}" table.`,
      ],
    };
  const split = (text) =>
    text
      .slice(1, text.endsWith('|') ? -1 : undefined)
      .split('|')
      .map((cell) => cell.trim());
  const rows = [];
  let header = null;
  let ended = false;
  for (const line of lines.slice(starts[0] + 1)) {
    const text = line.trim();
    if (text.startsWith('#')) break;
    if (!text.startsWith('|')) {
      if (header && text !== '') ended = true;
      continue;
    }
    if (ended) {
      problems.push(`"${heading}": a second table, or rows after text, under the same heading.`);
      break;
    }
    const cells = split(text);
    if (!header) {
      header = cells.map((cell) => cell.toLowerCase());
      if (header.join('|') !== columns.join('|'))
        problems.push(`"${heading}": the columns must be ${columns.join(', ')}.`);
      continue;
    }
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
    if (cells.length !== header.length)
      problems.push(
        `"${heading}": a row has ${cells.length} cells, not ${header.length}: ${text.slice(0, 60)}`,
      );
    rows.push(Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ''])));
  }
  if (!header) problems.push(`"${heading}" has no table.`);
  return { rows, problems };
}

/** The value of a "- Name: value" line, which must appear once. */
function oneLine(text, name, problems) {
  const found = [...text.matchAll(new RegExp(`^- ${name}: (.*)$`, 'gm'))].map((m) => m[1].trim());
  if (found.length > 1) problems.push(`"- ${name}:" appears ${found.length} times.`);
  return found[0] ?? null;
}

const REVIEW_COLUMNS = ['round', 'mode', 'base', 'reviewed commit', 'result', 'findings'];
const FINDING_COLUMNS = [
  'id',
  'sev',
  'status',
  'round',
  'commit',
  'where',
  'summary',
  'evidence',
  'fix',
  'test',
  'verified',
];

/**
 * The fixes a round found not fixed, from its Findings cell as the runner prints it: the number of
 * findings it raised, then, when there are any, `, not fixed: <ID>, <ID>`.
 */
export const notFixedIn = (cell) =>
  (/not fixed:(.*)$/.exec(cell ?? '')?.[1] ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

const shaOf = (cell) =>
  /^[0-9a-f]{7,40}$/.test(cell.replace(/`/g, '')) ? cell.replace(/`/g, '') : null;

/**
 * Reads a register. Returns { id, reviews, findings, problems }: `problems` lists what is malformed.
 * Reviews: { round, mode, base, reviewed, result, findings }. Findings: the table's columns.
 */
export function parseRegister(text) {
  const lines = text.split(/\r?\n/);
  const problems = [];
  const id = /^# Review register: ([A-Za-z0-9-]+)/.exec(lines[0] ?? '')?.[1] ?? null;
  if (!id) problems.push('The first line must be "# Review register: <ID> …".');
  const status = /^(\w+)/.exec(oneLine(text, 'Status', problems) ?? '')?.[1] ?? null;
  if (!['open', 'complete', 'escalated'].includes(status ?? ''))
    problems.push('No "- Status: open | complete | escalated" line.');
  // The tier the register states ("- Risk tier: high"): the paths' tier, or the higher one Codex's
  // review found. The gate holds the pull request to the higher of the two (§11.6). Its first word
  // must be a tier, exactly: a misspelt one is a problem, never silently no tier.
  const tierLine = oneLine(text, 'Risk tier', problems);
  const statedTier = tierLine === null ? null : (/^(\S+)/.exec(tierLine)?.[1] ?? '');
  if (statedTier !== null && !TIERS.includes(statedTier))
    problems.push(`"- Risk tier: ${statedTier}" is not one of ${TIERS.join(', ')}.`);
  const tier = TIERS.includes(statedTier) ? statedTier : null;

  const reviewTable = readTable(lines, '## Reviews', REVIEW_COLUMNS);
  const findingTable = readTable(lines, '## Findings', FINDING_COLUMNS);
  problems.push(...reviewTable.problems, ...findingTable.problems);
  const reviewRows = reviewTable.rows;
  const findingRows = findingTable.rows;

  const reviews = (reviewRows ?? []).map((row) => ({
    round: row.round,
    mode: row.mode,
    base: shaOf(row.base ?? ''),
    reviewed: shaOf(row['reviewed commit'] ?? ''),
    result: row.result,
    findings: row.findings,
    // "2, not fixed: F-320-R1-01, F-320-R1-03": the fixes this round found not fixed (F-324).
    notFixed: notFixedIn(row.findings),
  }));
  for (const review of reviews) {
    if (!/^(D\d+|\d+)$/.test(review.round))
      problems.push(`Review round "${review.round}" is not D<n> or <n>.`);
    if (!['design', 'checkpoint', 'rereview', 'final'].includes(review.mode))
      problems.push(
        `Review ${review.round}: mode "${review.mode}" is not design, checkpoint, rereview or final.`,
      );
    if (!review.reviewed) problems.push(`Review ${review.round}: no reviewed commit.`);
    if (review.mode !== 'design' && !review.base)
      problems.push(`Review ${review.round}: no base commit.`);
    if (!['approve', 'needs-attention', 'failed'].includes(review.result))
      problems.push(
        `Review ${review.round}: result "${review.result}" is not approve, needs-attention or failed.`,
      );
  }

  // Sev is P1, P2 or P3, with `/S` after it for a finding Codex marked security-sensitive (F-324).
  const findings = (findingRows ?? []).map((row) => ({
    id: row.id,
    severity: (row.sev ?? '').replace(/\/S$/, ''),
    security: /\/S$/.test(row.sev ?? ''),
    status: row.status,
    round: row.round,
    commit: shaOf(row.commit ?? ''),
    where: row.where,
    summary: row.summary,
    evidence: row.evidence,
    fix: row.fix,
    test: row.test,
    verified: row.verified,
  }));
  const seen = new Set();
  for (const finding of findings) {
    if (seen.has(finding.id)) problems.push(`Finding ${finding.id} is listed twice.`);
    seen.add(finding.id);
    if (!finding.id?.startsWith(`${id}-`))
      problems.push(`Finding "${finding.id}" does not start with ${id}-.`);
    if (!SEVERITIES.includes(finding.severity))
      problems.push(
        `Finding ${finding.id}: severity "${finding.severity}" is not P1, P2 or P3 (with /S for a security finding).`,
      );
    if (!STATUSES.includes(finding.status))
      problems.push(
        `Finding ${finding.id}: status "${finding.status}" is not one of ${STATUSES.join(', ')}.`,
      );
  }
  // A screen's pull request says which design record it builds (F-439).
  const designLine = oneLine(text, 'Design record', problems);
  const design = designLine === null ? null : parseDesignLine(designLine);
  if (design?.problem) problems.push(design.problem);
  return { id, status, tier, reviews, findings, problems, designLine, design };
}

// A screen's pull request and its design record (F-439; docs/DESIGN_REFERENCES.md, "A screen's
// design record"). The paths of a screen or a component: every file under the web app's pages and
// components, and the app's entry, which picks the page and its frame; and in the new app (F-455-2),
// every file of its source and its page, until its structure exists; tests apart, in either of the
// two names they take.
/** An approved board of the new app, frozen in the repository (F-456-2): only ever added. */
export const isFrozenBoardPath = (path) => /^docs\/design\/console\/[^/]+\.html$/.test(path);
export const isConsoleScreenPath = (path) =>
  (/^apps\/console\/src\//.test(path) || path === 'apps/console/index.html') &&
  !/\.test\.tsx?$/.test(path);
export const isScreenPath = (path) =>
  ((/^apps\/web\/src\/(pages|components)\//.test(path) || path === 'apps/web/src/App.tsx') &&
    !/\.test\.tsx?$/.test(path)) ||
  isConsoleScreenPath(path);

const RECORD_PATH = /^docs\/design\/screens\/(?!README\.md$)[a-z0-9-]+\.md$/;
const RECORD_ENTRY = /^(\S+) \((finishes the screen|in part)\)$/;
const FIX_LINE = /^none, a fix: (\S.*)$/;

/**
 * The register's "- Design record:" line: `{ fix: <reason> }`, or `{ records: [{ path, finishes,
 * kind }] }` from "<record> (finishes the screen | in part)", several separated by "; ", where a
 * record is a screen's design record, docs/design/screens/<screen>.md (kind 'screens', apps/web),
 * or the screen's item, docs/items/F-<n>.md (kind 'item', the new app: F-455-2). Anything else is
 * `{ problem }`.
 */
export function parseDesignLine(line) {
  const fix = FIX_LINE.exec(line);
  if (fix) return { fix: fix[1].trim() };
  const records = [];
  for (const entry of line.split('; ').map((part) => part.trim())) {
    const match = RECORD_ENTRY.exec(entry);
    if (!match || !(RECORD_PATH.test(match[1]) || ITEM_PATH.test(match[1])))
      return {
        problem: `"- Design record: ${line}" is not "none, a fix: <reason>" or "<record> (finishes the screen | in part)", several separated by "; ", a record being docs/design/screens/<screen>.md or the screen's item, docs/items/F-<n>.md.`,
      };
    if (records.some((record) => record.path === match[1]))
      return { problem: `"- Design record:" names ${match[1]} twice.` };
    records.push({
      path: match[1],
      finishes: match[2] === 'finishes the screen',
      kind: ITEM_PATH.test(match[1]) ? 'item' : 'screens',
    });
  }
  return { records };
}

/**
 * The lines of a record's section, from its "## <n>." heading to the next "## ", with HTML comments
 * and fenced blocks left out: a draft or an example there counts for nothing (F-439-R1-03).
 */
function recordSection(text, number) {
  return markdownPart(text, (line) => line.startsWith(`## ${number}. `));
}

/** The lines under the first heading `isHeading` accepts, to the next "## ", as recordSection reads them. */
function markdownPart(text, isHeading) {
  const lines = [];
  let fence = null;
  for (const line of text.replace(/<!--[\s\S]*?(-->|$)/g, '').split(/\r?\n/)) {
    // A fence opens with three or more backticks or tildes, indented at most three spaces, and
    // closes with at least as many of the same (CommonMark); everything between counts for nothing.
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        /^ {0,3}[`~]+\s*$/.test(line)
      )
        fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    lines.push(line);
  }
  const start = lines.findIndex(isHeading);
  if (start < 0) return null;
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines.slice(start + 1, end < 0 ? lines.length : end);
}

const COMPONENT_COLUMNS = [
  'Component',
  'File',
  'Reference',
  'Picture',
  'What was taken',
  'What is our own, or differs, and why',
];

const realDate = (date) => {
  const day = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === date;
};

/**
 * What a design record lacks for the pull request that names it: the owner's choice in part 5
 * ("- Chosen: <direction> (the owner, YYYY-MM-DD)"), and, for the one that finishes the screen,
 * part 6 with at least one component and no row with an empty cell.
 */
export function designRecordProblems(path, text, { finishes }) {
  const problems = [];
  const directions = recordSection(text, 5);
  const chosen = (directions ?? [])
    .map((line) => /^- Chosen: \S.* \(the owner, (\d{4}-\d{2}-\d{2})\)$/.exec(line.trim()))
    .filter(Boolean);
  if (!directions) problems.push(`${path} has no "## 5. Directions" part.`);
  else if (chosen.length === 0)
    problems.push(
      `${path}, part 5: no "- Chosen: <direction> (the owner, YYYY-MM-DD)" line: no code before the owner has chosen a direction.`,
    );
  else if (!chosen.every((match) => realDate(match[1])))
    problems.push(`${path}, part 5: the owner's choice has no real date.`);
  if (finishes) {
    // One table: the first line that starts with "|" and the lines straight after it that do too
    // (a blank line ends a Markdown table).
    const section = recordSection(text, 6) ?? [];
    const first = section.findIndex((line) => /^\|/.test(line.trim()));
    const after = first < 0 ? [] : section.slice(first);
    const stop = after.findIndex((line) => !/^\|/.test(line.trim()));
    const table = (stop < 0 ? after : after.slice(0, stop)).map((line) =>
      line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim()),
    );
    // The form's own header and separator, then one six-cell row a component (F-439-R1-03).
    const headed =
      table[0]?.join('|') === COMPONENT_COLUMNS.join('|') &&
      table[1]?.length === COMPONENT_COLUMNS.length &&
      table[1].every((cell) => /^:?-{3,}:?$/.test(cell));
    const rows = headed ? table.slice(2) : [];
    if (!headed)
      problems.push(
        `${path}, part 6: no table with the form's header (${COMPONENT_COLUMNS.join(' | ')}).`,
      );
    else if (rows.length === 0)
      problems.push(
        `${path}, part 6: the pull request that finishes the screen lists where each component came from.`,
      );
    else if (
      rows.some(
        (cells) => cells.length !== COMPONENT_COLUMNS.length || cells.some((cell) => blank(cell)),
      )
    )
      problems.push(`${path}, part 6: a component's row has an empty cell.`);
  }
  return problems;
}

const blank = (cell) => !cell || cell === '—' || cell === '-';

// A screen's item as its design record (F-455-2; docs/DESIGN_REFERENCES.md, "A screen, from the
// mock-up to the build"): in its part "## Design record", the mock-up the owner approved, the
// owner's "build it", and, for the pull request that finishes the screen, the owner's word that the
// built screen, at a named commit, matches the mock-up.
const MOCKUP_LINE =
  /^- Mock-up: https:\/\/claude\.ai\/artifact\/[A-Za-z0-9_-]+, version [0-9]+-[0-9a-f]+ \(approved by the owner, (\d{4}-\d{2}-\d{2})\)$/;
const BUILD_LINE = /^- Build it: ["“](\S.*)["”] \(the owner, (\d{4}-\d{2}-\d{2}); scope: (\S.*)\)$/;
const MATCHES_LINE = /^- Matches the mock-up: ([0-9a-f]{40}) \(the owner, (\d{4}-\d{2}-\d{2})\)$/;
const ITEM_RECORD_KINDS = [
  [
    '- Mock-up:',
    MOCKUP_LINE,
    '- Mock-up: https://claude.ai/artifact/<id>, version <version> (approved by the owner, YYYY-MM-DD)',
  ],
  [
    '- Build it:',
    BUILD_LINE,
    '- Build it: "<the owner\'s words>" (the owner, YYYY-MM-DD; scope: <what it covers>)',
  ],
  [
    '- Matches the mock-up:',
    MATCHES_LINE,
    '- Matches the mock-up: <the 40-character commit compared> (the owner, YYYY-MM-DD)',
  ],
];

/**
 * The item's "## Design record" part, read: `{ found, mockups, builds, matches, problems }`, each
 * list holding the lines' matches; `problems` the form's faults (a line of one of the three kinds
 * not in its form, or a date that is not a real one). HTML comments and fenced blocks count for
 * nothing, as in a screen's record.
 */
export function parseItemRecord(text) {
  const part = markdownPart(text, (line) => line.trimEnd() === '## Design record');
  const out = { found: part !== null, mockups: [], builds: [], matches: [], problems: [] };
  for (const raw of part ?? []) {
    const line = raw.trim();
    for (const [start, form, shape] of ITEM_RECORD_KINDS) {
      if (!line.startsWith(start)) continue;
      const match = form.exec(line);
      if (!match) out.problems.push(`"${line}" is not in the form "${shape}".`);
      else {
        const date = form === BUILD_LINE ? match[2] : form === MOCKUP_LINE ? match[1] : match[2];
        if (!realDate(date)) out.problems.push(`"${line}": ${date} is not a real date.`);
        else
          (form === MOCKUP_LINE
            ? out.mockups
            : form === BUILD_LINE
              ? out.builds
              : out.matches
          ).push({ line, date, commit: form === MATCHES_LINE ? match[1] : undefined });
      }
    }
  }
  return out;
}

/**
 * What the code was checked against: the item's Mock-up and Build it lines, sorted, one string; null
 * without the part. The Matches line is the owner's verdict given after the review and is left out
 * (F-455-2): it is checked against the commit it names instead.
 */
export function itemRecordKey(text) {
  if (text === null) return null;
  const record = parseItemRecord(text);
  if (!record.found) return null;
  return [...record.mockups, ...record.builds]
    .map((entry) => entry.line)
    .sort()
    .join('\n');
}

const latest = (entries) =>
  entries
    .map((entry) => entry.date)
    .sort()
    .at(-1);

/**
 * What a screen's item lacks as its design record, git apart: the part, a Mock-up line and a Build
 * it line in their forms, the "build it" not older than the latest approval; for the pull request
 * that finishes the screen, one Matches line not older than the "build it". Whether the commit it
 * names matches the head is review-gate.js's to check.
 */
export function itemRecordProblems(path, text, { finishes }) {
  const record = parseItemRecord(text);
  if (!record.found) return [`${path} has no "## Design record" part.`];
  const problems = record.problems.map((problem) => `${path}, its design record: ${problem}`);
  if (record.mockups.length === 0)
    problems.push(
      `${path}, its design record: no "- Mock-up:" line: no code before the owner has approved a mock-up.`,
    );
  if (record.builds.length === 0)
    problems.push(
      `${path}, its design record: no "- Build it:" line: no code before the owner's "build it".`,
    );
  if (
    record.mockups.length &&
    record.builds.length &&
    latest(record.builds) < latest(record.mockups)
  )
    problems.push(
      `${path}, its design record: the owner's "build it" (${latest(record.builds)}) is older than the latest approval of the mock-up (${latest(record.mockups)}): it does not cover that version.`,
    );
  if (finishes) {
    if (record.matches.length !== 1)
      problems.push(
        `${path}, its design record: the pull request that finishes the screen needs one "- Matches the mock-up: <commit> (the owner, YYYY-MM-DD)" line${record.matches.length ? ', not several' : ''}.`,
      );
    else if (record.builds.length && record.matches[0].date < latest(record.builds))
      problems.push(
        `${path}, its design record: the owner's "matches" (${record.matches[0].date}) is older than the "build it" (${latest(record.builds)}).`,
      );
  }
  return problems;
}

/**
 * The successful code review named in a fixed finding's Verified column (`R2` or `2`), if it is
 * one that can verify the finding: a code review (not a design review), not failed, and later
 * than the round that found it (F-149-D1-02). Null otherwise. Whether that review's commit
 * includes the fix is checked against git by review-gate.js.
 */
export function verifyingReview(register, finding) {
  const round = /^R?(\d+)$/.exec(finding.verified ?? '')?.[1];
  if (!round) return null;
  // The round that found it: from the ID (`…-R2-01`), else the Round column; design findings
  // (`…-D1-01`) can be verified by any code review.
  const fromId = /-R(\d+)-\d+$/.exec(finding.id ?? '')?.[1];
  const fromColumn = /^\d+$/.test(finding.round ?? '') ? finding.round : undefined;
  const foundIn = Number(fromId ?? fromColumn ?? 0);
  if (Number(round) <= foundIn) return null;
  return (
    register.reviews.find(
      (review) => review.round === round && review.mode !== 'design' && review.result !== 'failed',
    ) ?? null
  );
}

/** The round a finding's ID names: `D1` for `…-D1-02`, `2` for `…-R2-01`; null for any other ID. */
export const roundOfId = (id) => {
  const m = /-(?:(D\d+)|R(\d+))-\d+$/.exec(id ?? '');
  return m ? (m[1] ?? m[2]) : null;
};

/**
 * The first code round at which the register shows the loop may have been escalated (F-389-R1-01),
 * or null. `code` are the completed code rounds in order. The runner's own record of an escalation
 * is private; this is what the evidence check can read, and it reads no wording (F-389-R2-01: two
 * attempts to read which finding a row repeats out of its Evidence were each found wrong):
 *   - the same serious fix found not fixed in two rounds running (the Findings column of both);
 *   - a possible disagreement: a serious finding raised in that round while a finding of an
 *     earlier round, of any severity, stands rejected or accepted. The runner escalates when Codex
 *     raises again, as serious, a finding Claude rejected or accepted (roundOutcome); every such
 *     case has this shape, so none is missed. It is wider than the runner's rule: it also holds
 *     when the two findings are unrelated, and then asks for the owner's label without need. That
 *     is the price of reading no text, and it falls on a fourth and a fifth round only.
 */
export function escalationShown(register, code) {
  const serious = (id) => {
    const finding = register.findings.find((f) => f.id === id);
    return Boolean(finding) && isSerious(finding);
  };
  for (let i = 0; i < code.length; i += 1) {
    const round = code[i].round;
    const recurring =
      i > 0 &&
      (code[i].notFixed ?? []).some(
        (id) => (code[i - 1].notFixed ?? []).includes(id) && serious(id),
      );
    const earlier = new Set(code.slice(0, i).map((review) => review.round));
    const before = (f) => /^D/.test(roundOfId(f.id) ?? '') || earlier.has(roundOfId(f.id));
    const disputed =
      register.findings.some((f) => isSerious(f) && roundOfId(f.id) === round) &&
      register.findings.some(
        (f) => ['rejected', 'accepted-limitation'].includes(f.status) && before(f),
      );
    if (recurring || disputed) return round;
  }
  return null;
}

/**
 * Where a register stands (F-324, R1 to R4), apart from the git checks (review-gate.js).
 * `ownerApproved`: the owner's label allowing rounds beyond the limit is on the pull request.
 * Returns { blockers, serious, state }:
 * - `blockers`: everything between the register and a merge, in words;
 * - `serious`: the IDs of the serious findings still open (a P1 or a security finding that is
 *   confirmed, waiting for a decision, or fixed and not yet verified by a later round);
 * - `state`: 'may-merge' (no blocker); 'owner' (stopped for the owner: escalated, a decision
 *   awaited, a serious finding Claude rejected in the last round, a round beyond the limit, or the
 *   limit reached with something serious open); 'blocked' (something serious is open and a round is
 *   left to fix and verify it); 'record' (only the record is incomplete: nothing in it needs
 *   another round).
 * No state asks for a round beyond the limit: the loop cannot run on by itself.
 */
export function registerOutcome(register, { ownerApproved = false } = {}) {
  const blockers = [...register.problems];
  const owner = [];
  if (register.status === 'escalated')
    owner.push("The review loop is escalated to the owner: it needs the owner's decision.");
  const attempts = register.reviews.filter((review) => review.mode !== 'design');
  // Failed attempts are not rounds (the runner uses their number again; F-149-R1-03).
  const code = attempts.filter((review) => review.result !== 'failed');
  if (code.length === 0) blockers.push('No code review (checkpoint or rereview) is recorded.');
  // Every round must have been allowed when it ran: 1 to 5, beyond 5 only with the owner's
  // approval (F-324, R4; F-389). Whether a fourth or a fifth was needed is the runner's question
  // alone: a round that was not needed spends Codex's usage and lets nothing merge.
  for (let n = EXTENDED_ROUNDS + 1; n <= code.length; n += 1) {
    const verdict = roundAllowed(n, [], { ownerApproved, limit: EXTENDED_ROUNDS });
    if (!verdict.allowed) owner.push(`Review ${n} should not have run: ${verdict.reason}.`);
  }
  // A fourth or a fifth round runs without the owner only while the loop was not escalated: after
  // an escalation the register shows, it needed the owner's label, as every fourth round did
  // before F-389 (F-389-R1-01).
  const escalatedAt = escalationShown(register, code);
  if (escalatedAt !== null && !ownerApproved)
    for (const review of code.slice(AUTO_ROUNDS, EXTENDED_ROUNDS))
      if (Number(review.round) > Number(escalatedAt))
        owner.push(
          `Review ${review.round} ran after the escalation of round ${escalatedAt} (the same serious fix not fixed two rounds running, or a serious finding raised while an earlier finding stands rejected or accepted): after an escalation only the owner continues the loop, by the label.`,
        );
  if (attempts.at(-1)?.result === 'failed') blockers.push('The last code review failed.');
  // Every completed round accounts for each finding Codex raised in it (F-324-D1-04): its
  // Findings count, which the runner prints, is the number of rows whose ID names the round. A
  // verdict no longer decides anything; the rows do, so none may be missing.
  for (const review of register.reviews.filter((r) => r.result !== 'failed')) {
    const rows = register.findings.filter((f) => roundOfId(f.id) === review.round).length;
    if (Number.parseInt(review.findings ?? '', 10) !== rows)
      blockers.push(
        `Review ${review.round} counts ${review.findings || 'no number of'} findings and ${rows} rows name it: record every finding it raised, each under its own ID.`,
      );
  }

  const last = code.at(-1);
  const serious = [];
  // A fix a round found not fixed does not stay "fixed" on the word of that round or an earlier
  // one (F-324-D1-04): its row goes back to confirmed, and is fixed again and verified by a later
  // round, or, when it is not serious, deferred.
  for (const review of code)
    for (const id of review.notFixed ?? []) {
      const finding = register.findings.find((f) => f.id === id);
      if (!finding)
        blockers.push(`Review ${review.round} found ${id} not fixed, and no row has that ID.`);
      else if (
        Number(verifyingReview(register, finding)?.round ?? 0) > Number(review.round) &&
        finding.status === 'fixed'
      )
        continue; // fixed again, and a later round verified it
      else if (finding.status === 'fixed') {
        if (isSerious(finding)) serious.push(id);
        blockers.push(
          `Review ${review.round} found ${id} not fixed and it is still recorded as fixed: set it back to confirmed, then fix it again and have a later round verify it, or, if it is not serious, defer it.`,
        );
      } else if (isSerious(finding) && !BLOCKING_STATUSES.includes(finding.status)) {
        // No other status settles a serious fix a round found not fixed (F-324-R1-01): not
        // duplicate, not rejected. Only a later round that verifies it does, or the owner.
        serious.push(id);
        blockers.push(
          `Review ${review.round} found the serious finding ${id} not fixed and it is recorded as ${finding.status}: only a fix that a later round verifies settles it.`,
        );
      }
    }
  for (const finding of register.findings) {
    const grave = isSerious(finding);
    const what = `Finding ${finding.id} (${finding.severity}${finding.security ? ', security' : ''})`;
    if (finding.status === 'confirmed') {
      if (grave) serious.push(finding.id);
      blockers.push(
        grave
          ? `${what} is confirmed: a serious finding is fixed and verified before the merge.`
          : `${what} is confirmed: fix it, or record it deferred with the tracker item that will.`,
      );
    }
    if (finding.status === 'requires-decision') {
      if (grave) serious.push(finding.id);
      owner.push(`${what} is requires-decision: it waits for the owner.`);
    }
    if (finding.status === 'fixed') {
      const verified = verifyingReview(register, finding);
      if (grave && blank(finding.verified)) {
        serious.push(finding.id);
        blockers.push(
          `${what} is fixed but no later Codex round verified it (Verified column): a serious fix is always verified.`,
        );
      } else if (!blank(finding.verified) && !verified) {
        if (grave) serious.push(finding.id);
        blockers.push(
          `Finding ${finding.id} is fixed but verified in round ${finding.verified.replace(/^R/, '')}, which is not a successful code review after round ${finding.round}.`,
        );
      }
      if (finding.severity !== 'P3' && blank(finding.test))
        blockers.push(
          `Finding ${finding.id} (${finding.severity}) is fixed without a regression test (or "n/a: reason").`,
        );
      if (blank(finding.fix))
        blockers.push(`Finding ${finding.id} is fixed without its fix commit.`);
    }
    if (
      ['rejected', 'duplicate', 'accepted-limitation', 'pre-existing', 'deferred'].includes(
        finding.status,
      ) &&
      blank(finding.evidence)
    )
      blockers.push(`Finding ${finding.id} is ${finding.status} without evidence.`);
    // A serious duplicate names the finding it is a duplicate of, another row of this register, by
    // its whole ID (F-389-R5-01): "seen before" settles nothing. This is a check of the record
    // only; the escalation rule above reads no wording.
    if (
      finding.status === 'duplicate' &&
      grave &&
      !blank(finding.evidence) &&
      !register.findings.some(
        (other) =>
          other.id !== finding.id &&
          new RegExp(`(^|[^A-Za-z0-9-])${other.id}(?![0-9])`).test(finding.evidence),
      )
    )
      blockers.push(
        `${what} is a duplicate and its Evidence names no other finding of this register: write the ID of the finding it repeats.`,
      );
    if (finding.status === 'pre-existing') blockers.push(...preExistingProblems(register, finding));
    if (['deferred', 'accepted-limitation'].includes(finding.status) && grave) {
      serious.push(finding.id);
      blockers.push(
        `${what} is ${finding.status}: a P1 or a security finding is never deferred or accepted; it is fixed, or pre-existing by the rules.`,
      );
    }
    if (
      finding.status === 'deferred' &&
      !grave &&
      !blank(finding.evidence) &&
      trackerIds(finding.evidence).length === 0
    )
      blockers.push(
        `Finding ${finding.id} is deferred without a tracker item: its Evidence must name the item that will fix it (F-<n>).`,
      );
    // A serious finding of the last round that Claude rejects is a disagreement nobody has
    // looked at again: the next round shows Codex the evidence, and at the limit it is the
    // owner's.
    if (finding.status === 'rejected' && grave && last && roundOfId(finding.id) === last.round) {
      serious.push(finding.id);
      (code.length >= EXTENDED_ROUNDS && !ownerApproved ? owner : blockers).push(
        `${what} was raised by the last code review (round ${last.round}) and rejected: a later round must see the evidence, or the owner decides.`,
      );
    }
  }
  // The limit decides (R4): with something serious open after the last round, the loop stops.
  if (serious.length && code.length >= EXTENDED_ROUNDS && !ownerApproved)
    owner.push(
      `Stopped for the owner: ${code.length} code review rounds ran and ${[...new Set(serious)].join(', ')} is still open. No further round runs without the owner's label.`,
    );
  const all = [...blockers, ...owner];
  const state =
    all.length === 0 ? 'may-merge' : owner.length ? 'owner' : serious.length ? 'blocked' : 'record';
  return { blockers: all, serious: [...new Set(serious)], state };
}

/** What still stands between a register and a merge, apart from the git checks (registerOutcome). */
export const registerBlockers = (register, options) => registerOutcome(register, options).blockers;

/**
 * The register's own conditions for a pre-existing finding (F-251; the git checks are in
 * review-gate.js): raised by a completed code review (never a design review), its Commit that
 * review's Reviewed commit, and its Where one place in a file.
 */
export function preExistingProblems(register, finding) {
  const problems = [];
  // The round in its ID (`…-R2-01`) must be its Round cell: the final-review check reads the ID,
  // this one the cell (F-251-R1-03).
  const fromId = /-R(\d+)-\d+$/.exec(finding.id ?? '')?.[1];
  if (fromId !== finding.round)
    problems.push(
      `Finding ${finding.id} is pre-existing but its ID does not name its code review round "${finding.round}" (…-R${finding.round}-<n>).`,
    );
  const review = register.reviews.find(
    (r) => r.round === finding.round && r.mode !== 'design' && r.result !== 'failed',
  );
  if (!review)
    problems.push(
      `Finding ${finding.id} is pre-existing but its round "${finding.round}" is not a completed code review.`,
    );
  else if (
    !finding.commit ||
    !review.reviewed ||
    !(review.reviewed.startsWith(finding.commit) || finding.commit.startsWith(review.reviewed))
  )
    problems.push(
      `Finding ${finding.id} is pre-existing but its Commit is not the commit review ${review.round} saw (${review.reviewed}).`,
    );
  if (!whereLines(finding.where))
    problems.push(
      `Finding ${finding.id} is pre-existing but its Where "${finding.where}" is not one place in a file (path:line or path:start-end).`,
    );
  return problems;
}

/**
 * Whether a finding of a round counts as pre-existing. The runner sets `pre_existing` on each
 * finding by preExistingVerdict (unchanged lines; for a serious finding Codex's own flag too) and
 * keeps Codex's flag as `codex_pre_existing`.
 */
export const flaggedPreExisting = (finding) => finding.pre_existing === true;

/**
 * Codex's verdicts on the fixes it was asked to verify, with nothing left open for a serious
 * finding (F-324-R1-02): an answer of `cannot-tell`, or no answer at all, for a fix of a serious
 * finding counts as not fixed, so an earlier round's verification cannot stand on it. `requested`
 * are the rows asked about ({ id, serious }); other answers are returned as given.
 */
export function settledVerifications(requested, verifiedFixes) {
  const settled = verifiedFixes.map((v) => {
    const asked = requested.find((r) => r.id === v.id);
    return asked?.serious && v.status === 'cannot-tell'
      ? {
          ...v,
          status: 'not-fixed',
          note: `Codex could not tell (counted as not fixed): ${v.note}`,
        }
      : v;
  });
  for (const asked of requested)
    if (asked.serious && !settled.some((v) => v.id === asked.id))
      settled.push({
        id: asked.id,
        status: 'not-fixed',
        note: 'Codex gave no verdict on this fix (counted as not fixed).',
      });
  return settled;
}

/**
 * What one Codex review round amounts to, for the runner (F-324):
 * - `issues`: the findings it raised, each of which gets a row (the register's Findings column);
 * - `blocking`: how many of them are serious and not pre-existing: what holds the pull request;
 * - `notFixed`: the fixes Codex found not fixed; each goes back to confirmed;
 * - `retriage`: findings recorded as pre-existing that Codex now says this change causes;
 * - `escalation`: why the loop must stop for the owner, or null. Only a serious finding stops it:
 *   the same serious fix found not fixed two rounds running, or Codex raising again a serious
 *   finding that Claude rejected or accepted (a disagreement). A finding that does not block never
 *   stops the loop (R2).
 * `findings` are Codex's, with its own `duplicate_of`; `previous` is the last completed code
 * round's state ({ notFixed }), null before the first, undefined for a design review (never
 * escalates); `known` are the register's rows ({ id, severity, security, status }). `wide` is for
 * an audit, which keeps its rule (F-324-R1-03): there a P2 stops the loop as a P1 does.
 */
export function roundOutcome({ findings, verifiedFixes, previous, known, wide = false }) {
  const stops = wide ? (f) => f.severity !== 'P3' || isSerious(f) : isSerious;
  const notFixed = verifiedFixes.filter((v) => v.status === 'not-fixed').map((v) => v.id);
  const issues = findings.length;
  const blocking = findings.filter((f) => isSerious(f) && !flaggedPreExisting(f)).length;
  const row = (id) => known.find((k) => k.id === id);
  // Only Codex's own duplicate_of counts here; the runner's nearness match
  // (probable_duplicate_of) is a hint for Claude's triage, never grounds to stop the loop
  // (F-149-R4-01).
  const retriage = findings
    .filter((f) => !flaggedPreExisting(f) && row(f.duplicate_of)?.status === 'pre-existing')
    .map((f) => f.duplicate_of);
  if (previous === undefined) return { issues, blocking, notFixed, retriage, escalation: null };
  const reasons = [];
  const recurring = notFixed.filter(
    (id) => previous?.notFixed?.includes(id) && row(id) && stops(row(id)),
  );
  if (recurring.length)
    reasons.push(`recurring: ${recurring.join(', ')} found not fixed two rounds running`);
  const disputed = findings.filter(
    (f) =>
      stops(f) && ['rejected', 'accepted-limitation'].includes(row(f.duplicate_of)?.status ?? ''),
  );
  if (disputed.length)
    reasons.push(
      `disagreement: Codex raises again ${disputed.map((f) => `${f.duplicate_of} as ${f.severity}`).join(', ')}, which Claude rejected or accepted`,
    );
  return {
    issues,
    blocking,
    notFixed,
    retriage,
    escalation: reasons.length ? reasons.join('; ') : null,
  };
}

/**
 * Where the next code review starts: the commit the last completed code review saw, so successive
 * checkpoints form a chain (F-149-R1-02); null before the first one (the runner then uses the
 * merge base with main). `rounds` is the runner's private state.
 */
export function nextReviewBase(rounds) {
  return (
    rounds.filter((round) => round.mode !== 'design' && round.status === 'completed').at(-1)
      ?.reviewed ?? null
  );
}

/** Code review rounds in order, each expected to start where the previous one stopped. */
export function codeReviewChain(register) {
  return register.reviews
    .filter((review) => review.mode !== 'design' && review.result !== 'failed')
    .sort((a, b) => Number(a.round) - Number(b.round));
}

// ---------------------------------------------------------------------------------------------
// Audit registers (docs/reviews/AUDIT-<A to H>.md; docs/AI_WORKFLOW.md §11.7). An audit reviews
// what stands at one commit of main, from an explicit list of files, not a change. The register
// records the files read and any left out, each audit round, each finding and its verified fix, the
// tests, the reconciliation against the publisher's own files, and the owner's sign-off. Every
// commit in it is written in full (40 characters), so none can be read two ways.

/** Sections that hold no publisher's data, whose reconciliation may be "n/a: <reason>". */
export const NO_PUBLISHER_DATA = ['H'];

/**
 * The digest of what an audit round read: each file's path and its contents (git's blob ID) at the
 * audited commit. The runner prints it for the files it confirmed read; the check recomputes it
 * from the Files table at the audited commit, so a file added to the list, renamed, or read at
 * other contents cannot pass as read.
 */
export const auditListDigest = (entries) =>
  createHash('sha256')
    .update(
      entries
        .map(({ path, blob }) => `${path} ${blob}`)
        .sort()
        .join('\n'),
    )
    .digest('hex')
    .slice(0, 16);

/**
 * Finding statuses of an audit. Nothing is "pre-existing" in an audit (unchanged code is in scope)
 * and nothing is "deferred" (a P1 or P2 is fixed, never left for later; F-324-D1-05).
 */
export const AUDIT_STATUSES = STATUSES.filter(
  (status) => status !== 'pre-existing' && status !== 'deferred',
);

const FULL_SHA = /^[0-9a-f]{40}$/;
const fullSha = (cell) => {
  const value = (cell ?? '').replace(/`/g, '').trim();
  return FULL_SHA.test(value) ? value : null;
};
/**
 * A file's Read cell: `yes`; `left out: <reason>` (not read; never counts for a high-risk file);
 * or `excepted <blob>: <reason>`, the owner's exception for one high-risk file at exactly those
 * contents (its git blob ID), which lapses when the file changes.
 */
export function readMark(cell) {
  const text = cell ?? '';
  if (text === 'yes') return { read: true };
  if (/^left out: \S/.test(text)) return { read: false };
  const excepted = /^excepted ([0-9a-f]{40}): \S/.exec(text);
  if (excepted) return { read: false, exceptedBlob: excepted[1] };
  return null;
}

const FILE_COLUMNS = ['path', 'kind', 'read'];
const AUDIT_COLUMNS = ['round', 'commit', 'list', 'result', 'findings'];
const AUDIT_FINDING_COLUMNS = [...FINDING_COLUMNS, 'carried from'];
const TEST_COLUMNS = ['commit', 'what ran', 'result'];
const RECONCILIATION_COLUMNS = [
  'run',
  'commit',
  "publisher's edition",
  'record',
  'result',
  'approved by',
];

/**
 * Reads an audit register. Returns { id, section, status, signedOff, files, audits, findings,
 * tests, reconciliation, problems }: `problems` lists what is malformed.
 */
export function parseAuditRegister(text) {
  const lines = text.split(/\r?\n/);
  const problems = [];
  const id = /^# Audit register: (AUDIT-[A-Z])\b/.exec(lines[0] ?? '')?.[1] ?? null;
  if (!id) problems.push('The first line must be "# Audit register: AUDIT-<letter> …".');
  const section = id?.slice(-1) ?? null;
  if (section && !(section in AUDIT_SECTIONS))
    problems.push(`There is no review section ${section}.`);
  const status = /^(\w+)$/.exec(oneLine(text, 'Status', problems) ?? '')?.[1] ?? null;
  if (!['open', 'reviewed'].includes(status ?? ''))
    problems.push('No "- Status: open | reviewed" line.');
  // "- Signed off: <40-character commit> (the owner, 2026-12-10)", or "—" until then.
  const signedLine = oneLine(text, 'Signed off', problems);
  if (signedLine === null) problems.push('No "- Signed off:" line.');
  const signedOff = fullSha(/^(\S+)/.exec(signedLine ?? '')?.[1]);
  if (signedLine !== null && !signedOff && !/^—$/.test(signedLine))
    problems.push('"- Signed off:" is neither "—" nor a full commit with who and when.');

  const table = (heading, columns) => {
    const { rows, problems: found } = readTable(lines, heading, columns);
    problems.push(...found);
    return rows;
  };
  const files = table('## Files', FILE_COLUMNS).map((row) => ({
    path: (row.path ?? '').replace(/`/g, '').trim(),
    kind: row.kind,
    read: row.read,
    mark: readMark(row.read),
  }));
  const seenFiles = new Set();
  for (const file of files) {
    if (
      !/^[^\s`|]+$/.test(file.path) ||
      file.path.startsWith('/') ||
      file.path.split('/').includes('..')
    )
      problems.push(`Files: "${file.path}" is not one path inside the repository.`);
    if (seenFiles.has(file.path)) problems.push(`Files: ${file.path} is listed twice.`);
    seenFiles.add(file.path);
    if (!['section', 'shared'].includes(file.kind))
      problems.push(`Files: ${file.path}: kind "${file.kind}" is not section or shared.`);
    if (!file.mark)
      problems.push(
        `Files: ${file.path}: Read "${file.read}" is not yes, "left out: <reason>" or "excepted <blob>: <reason>".`,
      );
  }

  const audits = table('## Audits', AUDIT_COLUMNS).map((row) => ({
    round: row.round,
    commit: fullSha(row.commit),
    list: (row.list ?? '').replace(/`/g, '').trim(),
    result: row.result,
    findings: row.findings,
  }));
  // Round numbers rise in table order. A number may repeat only after a failed attempt, which is
  // not a round (the runner uses its number again).
  let lastRound = 0;
  let lastFailed = false;
  for (const audit of audits) {
    if (!/^\d+$/.test(audit.round ?? '')) {
      problems.push(`Audit round "${audit.round}" is not a number.`);
      continue;
    }
    const n = Number(audit.round);
    if (n < lastRound || (n === lastRound && !lastFailed))
      problems.push(`Audit round ${n} does not follow round ${lastRound}.`);
    lastRound = n;
    lastFailed = audit.result === 'failed';
    if (!audit.commit) problems.push(`Audit ${audit.round}: its commit is not a full commit ID.`);
    if (!['approve', 'needs-attention', 'failed'].includes(audit.result))
      problems.push(
        `Audit ${audit.round}: result "${audit.result}" is not approve, needs-attention or failed.`,
      );
    if (audit.result !== 'failed' && !/^[0-9a-f]{16}$/.test(audit.list))
      problems.push(
        `Audit ${audit.round}: List "${audit.list}" is not the digest the runner printed.`,
      );
  }

  const findings = table('## Findings', AUDIT_FINDING_COLUMNS).map((row) => ({
    id: row.id,
    severity: row.sev,
    status: row.status,
    round: row.round,
    commit: fullSha(row.commit),
    where: row.where,
    summary: row.summary,
    evidence: row.evidence,
    fix: row.fix,
    test: row.test,
    verified: row.verified,
    carried: (row['carried from'] ?? '')
      .split(',')
      .map((cell) => cell.trim())
      .filter((cell) => cell && cell !== '—' && cell !== '-'),
  }));
  const seen = new Set();
  for (const finding of findings) {
    if (seen.has(finding.id)) problems.push(`Finding ${finding.id} is listed twice.`);
    seen.add(finding.id);
    if (!new RegExp(`^${id}-R\\d+-\\d+$`).test(finding.id ?? ''))
      problems.push(`Finding "${finding.id}" is not ${id}-R<round>-<n>.`);
    if (!SEVERITIES.includes(finding.severity))
      problems.push(`Finding ${finding.id}: severity "${finding.severity}" is not P1, P2 or P3.`);
    if (!AUDIT_STATUSES.includes(finding.status))
      problems.push(
        `Finding ${finding.id}: status "${finding.status}" is not one of ${AUDIT_STATUSES.join(', ')}.`,
      );
    if (finding.status === 'fixed' && !fullSha(finding.fix))
      problems.push(`Finding ${finding.id}: its Fix is not a full commit ID.`);
  }

  const tests = table('## Tests', TEST_COLUMNS).map((row) => ({
    commit: fullSha(row.commit),
    ran: row['what ran'],
    result: row.result,
  }));
  const reconciliation = table('## Reconciliation', RECONCILIATION_COLUMNS).map((row) => ({
    run: row.run,
    commit: fullSha(row.commit),
    edition: row["publisher's edition"],
    record: row.record,
    result: row.result,
    approvedBy: row['approved by'],
  }));
  return {
    id,
    section,
    status,
    signedOff,
    files,
    audits,
    findings,
    tests,
    reconciliation,
    problems,
  };
}

/** The audit rounds that completed, in order. A failed attempt is not a round. */
export const completedAudits = (register) =>
  register.audits.filter((audit) => audit.result !== 'failed');
/** The commit the section stands reviewed at: the one its last completed audit round read. */
export const auditedCommit = (register) => completedAudits(register).at(-1)?.commit ?? null;
/** The files an audit round reads (Read: yes). */
export const auditedFiles = (register) =>
  register.files.filter((file) => file.mark?.read).map((file) => file.path);

/** The later, completed audit round named in a fixed finding's Verified column, if there is one. */
export function verifyingAudit(register, finding) {
  const round = /^R?(\d+)$/.exec(finding.verified ?? '')?.[1];
  if (!round) return null;
  const foundIn = Number(/-R(\d+)-\d+$/.exec(finding.id ?? '')?.[1] ?? finding.round ?? 0);
  if (Number(round) <= foundIn) return null;
  return completedAudits(register).find((audit) => audit.round === round) ?? null;
}

/**
 * What still stands between an audit register and "reviewed" by its own record; the git checks
 * (the commits on main, the fixes in the verifying rounds, the list's digest, the files unchanged)
 * are review-gate.js's sectionBlockers. The register says reviewed; the last audit round approved;
 * every finding is closed, a fix verified by a later round; a P1 or P2 is fixed, rejected or a
 * duplicate, never accepted or deferred; the tests passed, saying what ran, and the reconciliation
 * passed, with its edition, record and approver, at the audited commit; the owner signed off that
 * commit.
 */
export function auditBlockers(register) {
  const blockers = [...register.problems];
  if (register.status !== 'reviewed') blockers.push(`Status is ${register.status}, not reviewed.`);
  if (auditedFiles(register).length === 0) blockers.push('No file is listed as read.');
  const last = completedAudits(register).at(-1);
  if (!last) blockers.push('No audit round is recorded.');
  else if (last.result !== 'approve')
    blockers.push(`The last audit round (${last.round}) did not approve.`);
  if (register.audits.at(-1)?.result === 'failed') blockers.push('The last audit attempt failed.');

  for (const finding of register.findings) {
    if (BLOCKING_STATUSES.includes(finding.status))
      blockers.push(`Finding ${finding.id} is ${finding.status}.`);
    if (finding.status === 'fixed') {
      if (finding.severity !== 'P3' && blank(finding.test))
        blockers.push(
          `Finding ${finding.id} (${finding.severity}) is fixed without a regression test (or "n/a: reason").`,
        );
      if (!verifyingAudit(register, finding))
        blockers.push(
          `Finding ${finding.id} is fixed but no later audit round verified it (Verified column).`,
        );
    }
    if (
      ['rejected', 'duplicate', 'accepted-limitation'].includes(finding.status) &&
      blank(finding.evidence)
    )
      blockers.push(`Finding ${finding.id} is ${finding.status} without evidence.`);
    if (finding.status === 'accepted-limitation' && finding.severity !== 'P3')
      blockers.push(
        `Finding ${finding.id} (${finding.severity}) is an accepted limitation: in an audit a P1 or P2 is fixed, never accepted or deferred.`,
      );
  }

  const audited = auditedCommit(register);
  const test = register.tests.at(-1);
  if (!test) blockers.push('No test run is recorded.');
  else {
    if (test.result !== 'pass') blockers.push(`The last test run says ${test.result}, not pass.`);
    if (blank(test.ran)) blockers.push('The last test run does not say what ran.');
    if (!test.commit || test.commit !== audited)
      blockers.push(`The last test run was at ${test.commit}, not the audited commit ${audited}.`);
  }

  const run = register.reconciliation.at(-1);
  if (!run) blockers.push('No reconciliation is recorded.');
  else {
    const notApplicable = /^n\/a: \S/.test(run.result ?? '');
    if (notApplicable && !NO_PUBLISHER_DATA.includes(register.section))
      blockers.push(
        `Section ${register.section} holds a publisher's data: its reconciliation cannot be "n/a".`,
      );
    else if (run.result !== 'pass' && !notApplicable)
      blockers.push(`The last reconciliation says "${run.result}", not pass.`);
    if (blank(run.approvedBy))
      blockers.push('The last reconciliation names no one who approved it.');
    if (run.result === 'pass') {
      if (!run.commit)
        blockers.push("The last reconciliation names no full commit (the loader's, as it ran).");
      if (blank(run.edition))
        blockers.push("The last reconciliation names no publisher's edition.");
      if (blank(run.record))
        blockers.push('The last reconciliation does not say where its plan and result are kept.');
    }
  }

  if (!register.signedOff) blockers.push('No owner\'s sign-off ("- Signed off: <commit> …").');
  else if (register.signedOff !== audited)
    blockers.push(
      `The owner signed off ${register.signedOff}, not the audited commit ${audited}: a later audit round needs a new sign-off.`,
    );
  return blockers;
}

/**
 * Reads the record of carried findings (CARRIED_PATH): one table under "## Carried", whose ID is a
 * finding's ID (F-251's form) or C-<n> for a problem known without one, and whose Section is the
 * letter of the audit that must close it.
 */
export function parseCarried(text) {
  const problems = [];
  const { rows, problems: found } = readTable(text.split(/\r?\n/), '## Carried', [
    'id',
    'section',
    'what',
    'source',
  ]);
  problems.push(...found);
  const seen = new Set();
  for (const row of rows) {
    if (!/^[A-Za-z0-9.-]+$/.test(row.id ?? '')) problems.push(`Carried: "${row.id}" is not an ID.`);
    if (seen.has(row.id)) problems.push(`Carried: ${row.id} is listed twice.`);
    seen.add(row.id);
    if (!(row.section in AUDIT_SECTIONS))
      problems.push(`Carried: ${row.id}: section "${row.section}" is not one of A to H.`);
  }
  return { rows, problems };
}

/**
 * The ways `value` departs from `schema`: the subset of JSON Schema the output schema uses (type,
 * with null; enum; required; properties with additionalProperties false; items).
 */
export function schemaErrors(schema, value, at = 'answer') {
  const types = [schema.type].flat().filter(Boolean);
  const typeOf = (v) =>
    v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
  const fits = (type) => typeOf(value) === type || (type === 'number' && typeof value === 'number');
  if (types.length && !types.some(fits))
    return [`${at} is ${typeOf(value)}, not ${types.join(' or ')}`];
  if (schema.enum && !schema.enum.includes(value))
    return [`${at} is not one of ${schema.enum.join(', ')}`];
  const errors = [];
  if (typeOf(value) === 'object') {
    for (const key of schema.required ?? [])
      if (!(key in value)) errors.push(`${at}.${key} is missing`);
    for (const [key, item] of Object.entries(value)) {
      if (schema.properties?.[key])
        errors.push(...schemaErrors(schema.properties[key], item, `${at}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${at}.${key} is not allowed`);
    }
  }
  if (typeOf(value) === 'array' && schema.items)
    value.forEach((item, i) => errors.push(...schemaErrors(schema.items, item, `${at}[${i}]`)));
  return errors;
}
