// The review findings register (docs/reviews/<ID>.md, docs/AI_WORKFLOW.md §11.5): reading it, and
// sorting a pull request's changed files into risk tiers (§11.6); and the audit register of a review
// section (docs/reviews/AUDIT-<A to H>.md, §11.7), which the unlock check reads (§11.8). Shared by
// the Codex review runner (.claude/skills/codex-review/run-review.js) and the GitHub check
// (scripts/review-gate.js). No dependencies: it runs from a bare checkout in GitHub Actions.
import { createHash } from 'node:crypto';

/** Finding statuses. `confirmed` and `requires-decision` block a merge; `fixed` needs Codex's check. */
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
];
export const BLOCKING_STATUSES = ['confirmed', 'requires-decision'];
export const SEVERITIES = ['P1', 'P2', 'P3'];
/**
 * Code review rounds that run without the owner's approval (the owner's rule, 2026-11-19, F-251:
 * round 5 is the last; it was 5, then 6 to 8 while the issues fell). Beyond it only with the
 * owner's label.
 */
export const AUTO_ROUNDS = 5;
export const MAX_ROUNDS = AUTO_ROUNDS;
/** The document that holds the tracker, where a pre-existing finding's ID must be recorded (F-251). */
export const TRACKER_FILES = ['docs/FEATURES.md'];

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
 * Whether code review round `round` (1, 2, …) may run, given the issue count of every completed
 * round before it in order (each round's new findings plus fixes Codex found not fixed, counting
 * one problem once; kept for the register, no longer for the limit). Rounds 1 to 5; beyond 5, or
 * after an escalation, only with the owner's approval (F-251). Reaching the limit is never
 * approval: it stops the loop for the owner to decide.
 */
export function roundAllowed(round, issues, { ownerApproved = false, escalated = false } = {}) {
  if (ownerApproved) return { allowed: true, reason: 'the owner approved more rounds' };
  if (escalated)
    return {
      allowed: false,
      reason: 'the loop was escalated to the owner; only the owner can continue it',
    };
  if (round <= AUTO_ROUNDS) return { allowed: true, reason: `round ${round} of ${AUTO_ROUNDS}` };
  return {
    allowed: false,
    reason: `${AUTO_ROUNDS} rounds ran, the last without the owner's approval; bring the owner the cause and the options`,
  };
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
 * The owner-only lock (§11.8): `{ "ownerOnly": true }` while the platform serves the owner alone.
 * A pull request after which it no longer says so is the one that leaves owner-only mode.
 */
export const LOCK_PATH = 'scripts/review-lock.json';
/** Whether the lock file's text says the platform is in owner-only mode. Anything else is not. */
export function lockSaysOwnerOnly(text) {
  try {
    return JSON.parse(text).ownerOnly === true;
  } catch {
    return false;
  }
}

/** Files that are never a register: the folder's own guide and the project-wide accepted limits. */
export const REGISTER_EXCLUDED = ['docs/reviews/README.md', 'docs/reviews/ACCEPTED.md'];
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
// Governance: the rules and machinery that decide merging, and the documents that set the project's
// rules. Held for the owner's approval of the exact commit, so the process can never loosen its own
// safeguards unattended; also meets every high-risk requirement.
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
  // The plan that sets the steps, the locks and the review sections.
  /^docs\/PETROLEUM_SPLIT_PLAN\.md$/,
  /^docs\/(AI_WORKFLOW|AI_CODING_SYSTEM)\.md$/,
  /^docs\/reviews\/(README|ACCEPTED)\.md$/,
  // A section's audit register carries the owner's sign-off: it changes only with his approval.
  /^docs\/reviews\/AUDIT-[A-Z]\.md$/,
  // Came with the copy and describe the other platform; they stay governance until they are removed.
  /^MASTER_PROJECT_SPECIFICATION\.md$/,
  /^docs\/(TRADING_RULES|ACCEPTANCE_TESTS)\.md$/,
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
  // The web app's sign-in and its calls to the API (F-150-R1-03).
  /^apps\/web\/src\/auth\//,
  /^apps\/web\/src\/lib\/(api|supabase)\./,
  // The other platform's money logic, until the strip removes it (step 2).
  /^apps\/web\/src\/lib\/(freight|fx|orderBook|quotes|workspaceQuotes)\./,
  /(^|\/)wrangler\.jsonc?$/,
  /(^|\/)package\.json$/,
  /^pnpm-(lock|workspace)\.yaml$/,
  /^\.env\.example$/,
];
// Never cosmetic, whatever their kind: documents that record the owner's decisions and the
// contracts (reviewed like code), and the token files that carry status and legend colours. Tests
// changed on their own, and everything not named here, are normal too (fileTier's last line).
const NORMAL = [
  /^docs\/(DECISIONS|DATA_MODEL|API|ARCHITECTURE)\.md$/,
  /^apps\/web\/src\/styles\/tokens\//,
];
// Cosmetic: CI and a look on staging, no Codex round. Other documents, and style sheets other than
// the token files. What a style sheet may never do under this tier (hide a source line or a
// warning, change a status colour, remove keyboard focus) is a rule Claude keeps, and Codex's
// reviews name the tier they find (§11.6).
const COSMETIC = [/\.md$/, /\.css$/];

export function fileTier(path) {
  if (GOVERNANCE.some((re) => re.test(path))) return 'governance';
  if (HIGH.some((re) => re.test(path))) return 'high';
  if (NORMAL.some((re) => re.test(path))) return 'normal';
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
/** Cosmetic only (documents and decorative style sheets): no Codex review needed. */
export const cosmeticOnly = (paths) =>
  paths.length > 0 && paths.every((path) => fileTier(path) === 'cosmetic');

function tableAfter(lines, heading) {
  const start = lines.findIndex((line) => line.trim().toLowerCase() === heading.toLowerCase());
  if (start < 0) return null;
  const rows = [];
  let header = null;
  for (const line of lines.slice(start + 1)) {
    const text = line.trim();
    if (text.startsWith('#')) break;
    if (!text.startsWith('|')) {
      if (header && text !== '') break;
      continue;
    }
    const cells = text
      .slice(1, text.endsWith('|') ? -1 : undefined)
      .split('|')
      .map((cell) => cell.trim());
    if (!header) header = cells.map((cell) => cell.toLowerCase());
    else if (!cells.every((cell) => /^:?-+:?$/.test(cell)))
      rows.push(Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ''])));
  }
  return rows;
}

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
  const status = /^- Status: (\w+)/m.exec(text)?.[1] ?? null;
  if (!['open', 'complete', 'escalated'].includes(status ?? ''))
    problems.push('No "- Status: open | complete | escalated" line.');
  // The tier the register states ("- Risk tier: high"): the paths' tier, or the higher one Codex's
  // review found. The gate holds the pull request to the higher of the two (§11.6).
  const statedTier = /^- Risk tier: (\w+)/m.exec(text)?.[1] ?? null;
  const tier = TIERS.includes(statedTier) ? statedTier : null;

  const reviewRows = tableAfter(lines, '## Reviews');
  const findingRows = tableAfter(lines, '## Findings');
  if (!reviewRows) problems.push('No "## Reviews" table.');
  if (!findingRows) problems.push('No "## Findings" table.');

  const reviews = (reviewRows ?? []).map((row) => ({
    round: row.round,
    mode: row.mode,
    base: shaOf(row.base ?? ''),
    reviewed: shaOf(row['reviewed commit'] ?? ''),
    result: row.result,
    findings: row.findings,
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

  const findings = (findingRows ?? []).map((row) => ({
    id: row.id,
    severity: row.sev,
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
      problems.push(`Finding ${finding.id}: severity "${finding.severity}" is not P1, P2 or P3.`);
    if (!STATUSES.includes(finding.status))
      problems.push(
        `Finding ${finding.id}: status "${finding.status}" is not one of ${STATUSES.join(', ')}.`,
      );
  }
  return { id, status, tier, reviews, findings, problems };
}

const blank = (cell) => !cell || cell === '—' || cell === '-';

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

/**
 * What still stands between a register and a merge, apart from the git checks (review-gate.js).
 * `ownerApproved`: the owner's label allowing rounds beyond the limits is on the pull request.
 */
export function registerBlockers(register, { ownerApproved = false } = {}) {
  const blockers = [...register.problems];
  if (register.status === 'escalated')
    blockers.push("The review loop is escalated to the owner: it needs the owner's decision.");
  const attempts = register.reviews.filter((review) => review.mode !== 'design');
  // Failed attempts are not rounds (the runner uses their number again; F-149-R1-03).
  const code = attempts.filter((review) => review.result !== 'failed');
  if (code.length === 0) blockers.push('No code review (checkpoint or rereview) is recorded.');
  // Every round must have been allowed when it ran: 1 to 5, beyond 5 only with the owner's
  // approval (F-251).
  for (let n = AUTO_ROUNDS + 1; n <= code.length; n += 1) {
    const verdict = roundAllowed(n, [], { ownerApproved });
    if (!verdict.allowed) blockers.push(`Review ${n} should not have run: ${verdict.reason}.`);
  }
  if (attempts.at(-1)?.result === 'failed') blockers.push('The last code review failed.');
  // Reaching a limit is never approval: the last code review must approve, or have raised only
  // P3 or pre-existing findings (F-251). A P1 or P2 Claude rejected in that round is a
  // disagreement for the owner.
  const last = code.at(-1);
  // With pre-existing findings in the last round, whatever its verdict, its issue count (which
  // leaves them out) must be the round's other findings: a higher count is an issue no row
  // accounts for, such as a fix found not fixed (F-251-R2-01, R5-01).
  const lastRaised = last
    ? register.findings.filter((f) => new RegExp(`-R${last.round}-\\d+$`).test(f.id))
    : [];
  const lastOwn = lastRaised.filter((f) => f.status !== 'pre-existing').length;
  const unaccounted =
    lastOwn < lastRaised.length && Number.parseInt(last?.findings ?? '', 10) !== lastOwn;
  if (last && last.result === 'approve' && unaccounted)
    blockers.push(
      `The last code review (round ${last.round}) counts more issues than its rows other than pre-existing ones: record every issue it found (a fix found not fixed goes back to confirmed).`,
    );
  if (last && last.result !== 'approve') {
    const raised = lastRaised;
    // A P1 or P2 raised again as a duplicate is also a disagreement, not a pass.
    const serious = raised.filter((f) => f.severity !== 'P3' && f.status !== 'pre-existing');
    if (raised.length === 0 || serious.length > 0 || unaccounted)
      blockers.push(
        `The last code review (round ${last.round}) did not approve` +
          (serious.length ? ` and raised ${serious.map((f) => f.id).join(', ')}` : '') +
          ': fix and re-review, or escalate to the owner.',
      );
  }

  for (const finding of register.findings) {
    if (BLOCKING_STATUSES.includes(finding.status))
      blockers.push(`Finding ${finding.id} is ${finding.status}.`);
    if (finding.status === 'fixed') {
      if (blank(finding.verified))
        blockers.push(
          `Finding ${finding.id} is fixed but no Codex re-review verified it (Verified column).`,
        );
      else if (!verifyingReview(register, finding))
        blockers.push(
          `Finding ${finding.id} is fixed but verified in round ${finding.verified.replace(/^R/, '')}, which is not a successful code review after round ${finding.round}.`,
        );
      if (finding.severity !== 'P3' && blank(finding.test))
        blockers.push(
          `Finding ${finding.id} (${finding.severity}) is fixed without a regression test (or "n/a: reason").`,
        );
      if (blank(finding.fix))
        blockers.push(`Finding ${finding.id} is fixed without its fix commit.`);
    }
    if (
      ['rejected', 'duplicate', 'accepted-limitation', 'pre-existing'].includes(finding.status) &&
      blank(finding.evidence)
    )
      blockers.push(`Finding ${finding.id} is ${finding.status} without evidence.`);
    if (finding.status === 'pre-existing') blockers.push(...preExistingProblems(register, finding));
  }
  return blockers;
}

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
 * Whether Codex's finding counts as pre-existing: flagged so, and not security-sensitive. A
 * security-sensitive finding is never pre-existing, whatever Codex's flags say (F-251-R6-01).
 */
export const flaggedPreExisting = (finding) =>
  finding.pre_existing === true && finding.security_sensitive !== true;

/**
 * What one Codex review round amounts to, for the runner (owner's rule, 2026-11-09):
 * - `issues`: its new findings, plus fixes Codex found not fixed that no new finding repeats
 *   (one problem counted once); the register's Findings column, used to measure progress;
 * - `escalation`: why the loop must stop for the owner, or null. The same fix found not fixed in
 *   two rounds running without the issue count falling (recurring without progress), or Codex
 *   raising again a P1 or P2 that Claude rejected or accepted (a significant disagreement).
 * `findings` are Codex's, with its own `duplicate_of`; `previous` is the last completed code round's state
 * ({ issues, notFixed }), null before the first, undefined for a design review (never escalates);
 * `known` are the register's rows ({ id, severity, status }).
 */
export function roundOutcome({ findings, verifiedFixes, previous, known }) {
  const notFixed = verifiedFixes.filter((v) => v.status === 'not-fixed').map((v) => v.id);
  // Only Codex's own duplicate_of counts here; the runner's nearness match
  // (probable_duplicate_of) is a hint for Claude's triage, never grounds to stop the loop
  // (F-149-R4-01).
  // Problems Codex finds already on the base branch are not this pull request's (F-251); a fix
  // found not fixed is merged only with a finding that is counted, never hidden behind a
  // pre-existing one (F-251-R4-01).
  const own = findings.filter((f) => !flaggedPreExisting(f));
  const repeated = new Set(own.map((f) => f.duplicate_of).filter(Boolean));
  const issues = own.length + notFixed.filter((id) => !repeated.has(id)).length;
  // A finding Claude recorded as pre-existing that Codex now says this change introduces, exposes
  // or worsens: Claude must triage it again (confirmed and fixed, or escalated), never keep it.
  const retriage = findings
    .filter((f) => {
      const row = known.find((k) => k.id === f.duplicate_of);
      return !flaggedPreExisting(f) && row?.status === 'pre-existing';
    })
    .map((f) => f.duplicate_of);
  if (previous === undefined) return { issues, notFixed, retriage, escalation: null };
  const reasons = [];
  const recurring = notFixed.filter((id) => previous?.notFixed?.includes(id));
  const before = previous?.issues ?? previous?.findings;
  if (recurring.length && before !== undefined && issues >= before)
    reasons.push(
      `recurring without progress: ${recurring.join(', ')} found not fixed two rounds running, issues ${before} then ${issues}`,
    );
  const disputed = findings.filter((f) => {
    const row = known.find((k) => k.id === f.duplicate_of);
    return f.severity !== 'P3' && row && ['rejected', 'accepted-limitation'].includes(row.status);
  });
  if (disputed.length)
    reasons.push(
      `disagreement: Codex raises again ${disputed.map((f) => `${f.duplicate_of} as ${f.severity}`).join(', ')}, which Claude rejected or accepted`,
    );
  return { issues, notFixed, retriage, escalation: reasons.length ? reasons.join('; ') : null };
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
// what stands at one commit, from an explicit list of files, not a change. The register records
// the files read and any left out, each audit round, each finding and its verified fix, the tests,
// the reconciliation against the publisher's own files, and the owner's sign-off.

/**
 * A short digest of the list of files an audit round reads: the runner prints it, the register's
 * Audits table records it (List), and the check requires the last round's to be the list as it
 * stands, so a file added to the list afterwards cannot pass as read.
 */
export const auditListDigest = (paths) =>
  createHash('sha256')
    .update([...paths].sort().join('\n'))
    .digest('hex')
    .slice(0, 12);

/** Finding statuses of an audit. Nothing is "pre-existing" in an audit: unchanged code is in scope. */
export const AUDIT_STATUSES = STATUSES.filter((status) => status !== 'pre-existing');

const leftOut = (cell) => /^left out: \S/.test(cell ?? '');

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
  const status = /^- Status: (\w+)/m.exec(text)?.[1] ?? null;
  if (!['open', 'reviewed'].includes(status ?? ''))
    problems.push('No "- Status: open | reviewed" line.');
  // "- Signed off: 1a2b3c4 (the owner, 2026-12-10)"; "—" until then.
  const signedOff = shaOf(/^- Signed off: `?([0-9a-f]{7,40})`?/m.exec(text)?.[1] ?? '');

  const table = (heading) => {
    const rows = tableAfter(lines, heading);
    if (!rows) problems.push(`No "${heading}" table.`);
    return rows ?? [];
  };
  const files = table('## Files').map((row) => ({
    path: (row.path ?? '').replace(/`/g, '').trim(),
    kind: row.kind,
    read: row.read,
  }));
  const seenFiles = new Set();
  for (const file of files) {
    if (!file.path || /\s/.test(file.path)) problems.push(`Files: "${file.path}" is not one path.`);
    if (seenFiles.has(file.path)) problems.push(`Files: ${file.path} is listed twice.`);
    seenFiles.add(file.path);
    if (!['section', 'shared'].includes(file.kind))
      problems.push(`Files: ${file.path}: kind "${file.kind}" is not section or shared.`);
    if (file.read !== 'yes' && !leftOut(file.read))
      problems.push(`Files: ${file.path}: Read "${file.read}" is not yes or "left out: <reason>".`);
  }

  const audits = table('## Audits').map((row) => ({
    round: row.round,
    commit: shaOf(row.commit ?? ''),
    list: (row.list ?? '').replace(/`/g, '').trim(),
    result: row.result,
    findings: row.findings,
  }));
  for (const audit of audits) {
    if (!/^\d+$/.test(audit.round ?? ''))
      problems.push(`Audit round "${audit.round}" is not a number.`);
    if (!audit.commit) problems.push(`Audit ${audit.round}: no commit.`);
    if (!['approve', 'needs-attention', 'failed'].includes(audit.result))
      problems.push(
        `Audit ${audit.round}: result "${audit.result}" is not approve, needs-attention or failed.`,
      );
  }

  const findings = table('## Findings').map((row) => ({
    id: row.id,
    severity: row.sev,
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
      problems.push(`Finding ${finding.id}: severity "${finding.severity}" is not P1, P2 or P3.`);
    if (!AUDIT_STATUSES.includes(finding.status))
      problems.push(
        `Finding ${finding.id}: status "${finding.status}" is not one of ${AUDIT_STATUSES.join(', ')}.`,
      );
  }

  const tests = table('## Tests').map((row) => ({
    commit: shaOf(row.commit ?? ''),
    ran: row['what ran'],
    result: row.result,
  }));
  const reconciliation = table('## Reconciliation').map((row) => ({
    run: row.run,
    commit: shaOf(row.commit ?? ''),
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

const sameCommit = (a, b) => Boolean(a && b) && (a.startsWith(b) || b.startsWith(a));

/** The audit rounds that completed, in order. A failed attempt is not a round. */
export const completedAudits = (register) =>
  register.audits
    .filter((audit) => audit.result !== 'failed')
    .sort((a, b) => Number(a.round) - Number(b.round));
/** The commit the section stands reviewed at: the one its last completed audit round read. */
export const auditedCommit = (register) => completedAudits(register).at(-1)?.commit ?? null;
/** The files an audit round reads whole (not the ones left out). */
export const auditedFiles = (register) =>
  register.files.filter((file) => file.read === 'yes').map((file) => file.path);

/** The later, completed audit round named in a fixed finding's Verified column, if there is one. */
export function verifyingAudit(register, finding) {
  const round = /^R?(\d+)$/.exec(finding.verified ?? '')?.[1];
  if (!round) return null;
  const foundIn = Number(/-R(\d+)-\d+$/.exec(finding.id ?? '')?.[1] ?? finding.round ?? 0);
  if (Number(round) <= foundIn) return null;
  return completedAudits(register).find((audit) => audit.round === round) ?? null;
}

/**
 * What still stands between an audit register and "reviewed", apart from the git checks
 * (review-gate.js): the register says reviewed; the last audit round read the list of files as it
 * stands and approved; every finding is closed, a fix verified by a later round; a P1 or P2 is fixed, rejected
 * or a duplicate, never accepted or deferred; the tests passed and the reconciliation passed at the
 * audited commit; and the owner signed off that commit.
 */
export function auditBlockers(register) {
  const blockers = [...register.problems];
  if (register.status !== 'reviewed') blockers.push(`Status is ${register.status}, not reviewed.`);
  if (auditedFiles(register).length === 0) blockers.push('No file is listed as read.');
  const rounds = completedAudits(register);
  const last = rounds.at(-1);
  if (!last) blockers.push('No audit round is recorded.');
  else {
    if (last.result !== 'approve')
      blockers.push(`The last audit round (${last.round}) did not approve.`);
    const digest = auditListDigest(auditedFiles(register));
    if (last.list !== digest)
      blockers.push(
        `The last audit round (${last.round}) read the list ${last.list || '(none recorded)'}, but the Files table is now ${digest}: the list changed after it, so a new round must read it.`,
      );
  }
  if (register.audits.at(-1)?.result === 'failed') blockers.push('The last audit attempt failed.');

  for (const finding of register.findings) {
    if (BLOCKING_STATUSES.includes(finding.status))
      blockers.push(`Finding ${finding.id} is ${finding.status}.`);
    if (finding.status === 'fixed') {
      if (blank(finding.fix))
        blockers.push(`Finding ${finding.id} is fixed without its fix commit.`);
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
  else if (test.result !== 'pass')
    blockers.push(`The last test run says ${test.result}, not pass.`);
  else if (!sameCommit(test.commit, audited))
    blockers.push(`The last test run was at ${test.commit}, not the audited commit ${audited}.`);

  const run = register.reconciliation.at(-1);
  if (!run) blockers.push('No reconciliation is recorded.');
  else {
    const notApplicable = /^n\/a: \S/.test(run.result ?? '');
    if (run.result !== 'pass' && !notApplicable)
      blockers.push(
        `The last reconciliation says "${run.result}", not pass (or "n/a: <reason>" for a section that holds no publisher's data).`,
      );
    if (blank(run.approvedBy))
      blockers.push('The last reconciliation names no one who approved it.');
    if (run.result === 'pass' && !run.commit)
      blockers.push("The last reconciliation names no commit (the loader's, as it ran).");
  }

  if (!register.signedOff) blockers.push('No owner\'s sign-off ("- Signed off: <commit> …").');
  else if (!sameCommit(register.signedOff, audited))
    blockers.push(
      `The owner signed off ${register.signedOff}, not the audited commit ${audited}: a later audit round needs a new sign-off.`,
    );
  return blockers;
}
