// Review evidence check (docs/AI_WORKFLOW.md §11.6). For a pull request it says:
//   - its risk tier (cosmetic, normal, high, governance): the highest its changed files give, or the
//     higher one its register states (the tier Codex's review found);
//   - whether its review register (docs/reviews/<ID>.md) is complete for the exact head commit:
//     every code review round chained from a commit on the base branch to a commit after which only
//     docs/reviews/ (and the tracker, F-251) changed, no blocking finding, fixes verified by Codex,
//     pre-existing findings outside the pull request's changes and in the tracker, the last review
//     approving, not escalated, and every round within the limit (5; more only with the owner's
//     label);
//   - whether it leaves owner-only mode (§11.8), and if so whether every review section's audit
//     register (docs/reviews/AUDIT-<A to H>.md, §11.7) stands reviewed at this head;
//   - whether it may merge (mergeDecision, F-150): cosmetic, normal and high risk with complete
//     evidence; governance only with the owner's approval of this exact head. With --policy this is
//     the exit code: the Merge policy check, which GitHub requires before any merge.
// It reads git data only and never runs code from the pull request.
//
//   node scripts/review-gate.js --base <base sha or ref> --head <head sha> [--labels a,b] [--json]
//   node scripts/review-gate.js --unlock-check [--head <sha>]
//       what stands between that commit and leaving owner-only mode (exit code 1 while anything does)
//
// Exit code 0: evidence complete, or not needed (cosmetic only). 1: evidence missing or incomplete.
// 2: usage or git error.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import {
  AUDIT_SECTIONS,
  auditBlockers,
  auditedCommit,
  auditedFiles,
  auditRegisterPath,
  changeTier,
  changesRules,
  codeReviewChain,
  cosmeticOnly,
  DATABASE_ROOTS,
  documentsOnly,
  fileTier,
  higherTier,
  isAuditRegisterPath,
  isDocument,
  isRegisterPath,
  LOCK_PATH,
  lockSaysOwnerOnly,
  OWNER_APPROVAL_LABEL,
  OWNER_MERGE_LABEL,
  parseAuditRegister,
  parseRegister,
  registerBlockers,
  STRONG_TIERS,
  TRACKER_FILES,
  verifyingReview,
  whereLines,
} from './review-register.js';

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}
const isAncestor = (a, b) => {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', a, b]);
    return true;
  } catch {
    return false;
  }
};
// Exact paths, NUL-separated: by default git quotes and escapes non-ASCII paths, which then matched
// no tier rule (F-150-R4-01).
const changedFiles = (from, to) =>
  git(['diff', '--name-only', '-z', '--no-renames', from, to]).split('\0').filter(Boolean);

/**
 * The line ranges of `path` that changed from `from` to `to`, as [start, end] on one side of the
 * diff: `side` 'new' (lines of `to`) or 'old' (lines of `from`). A pure insertion or deletion
 * (count 0) on that side is a boundary after line `start`, as { after: start }: it changes no
 * line there, only what lies between two lines (F-251-R2-02). Null when the file was added or
 * deleted, or is binary.
 */
function changedRanges(from, to, path, side) {
  const out = git(['diff', '-U0', '--no-renames', '--no-color', from, to, '--', path]);
  if (/^(new|deleted) file mode|^Binary files/m.test(out)) return null;
  const ranges = [];
  for (const m of out.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const [start, count] =
      side === 'new' ? [Number(m[3]), Number(m[4] ?? 1)] : [Number(m[1]), Number(m[2] ?? 1)];
    ranges.push(count === 0 ? { after: start } : { start, end: start + count - 1 });
  }
  return ranges;
}
// A changed line inside the cited lines, or a boundary between two of them.
const overlaps = (ranges, { start, end }) =>
  ranges.some((r) =>
    'after' in r ? start <= r.after && r.after < end : r.start <= end && start <= r.end,
  );
/** Whether `path` is a file (not a folder or a submodule) at `commit` (F-251-R4-02). */
const isFile = (commit, path) => {
  try {
    return git(['cat-file', '-t', `${commit}:${path}`]) === 'blob';
  } catch {
    return false;
  }
};
/** How many lines `path` has at `commit`, blank lines included (no trimming, F-251-R3-02). */
const lineCount = (commit, path) => {
  const text = execFileSync('git', ['show', `${commit}:${path}`], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (text === '') return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
};

/** Whether `sha` names a commit in this repository. */
const known = (sha) => {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`]);
    return true;
  } catch {
    return false;
  }
};
/** The text of `path` at `commit`, or null when it is not there. */
const fileAt = (commit, path) => {
  try {
    return execFileSync('git', ['show', `${commit}:${path}`], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
};
/** Whether the platform is in owner-only mode at `commit`, by the lock file (§11.8). */
const ownerOnlyAt = (commit) => lockSaysOwnerOnly(fileAt(commit, LOCK_PATH) ?? '');

/**
 * What stands between one section's audit register and "reviewed" at `head`: its own record
 * (auditBlockers) and the git checks. Used when a register that says reviewed is changed, and for
 * every section by the unlock check.
 */
export function sectionBlockers(head, register) {
  const blockers = [...auditBlockers(register)];
  if (register.problems.length) return blockers;
  const audited = auditedCommit(register);
  if (!audited) return blockers; // reported by auditBlockers
  if (!known(audited) || !isAncestor(audited, head)) {
    blockers.push(
      `its audited commit ${audited} is not in this history (an audit reads a commit on main).`,
    );
    return blockers;
  }
  const files = auditedFiles(register);
  const missing = files.filter((path) => !isFile(head, path));
  if (missing.length)
    blockers.push(`listed as read but not in the repository: ${missing.join(', ')}.`);
  const since = (commit) =>
    files.length
      ? git(['diff', '--name-only', '-z', '--no-renames', commit, head, '--', ...files])
          .split('\0')
          .filter(Boolean)
      : [];
  const changed = since(audited);
  if (changed.length)
    blockers.push(
      `changed since the audited commit ${audited}: ${changed.join(', ')}. The section is no longer reviewed: a new audit round and sign-off.`,
    );
  const test = register.tests.at(-1);
  if (test?.commit && !known(test.commit))
    blockers.push(`its test run's commit ${test.commit} is not in this repository.`);
  const run = register.reconciliation.at(-1);
  if (run?.commit) {
    if (!known(run.commit) || !isAncestor(run.commit, head))
      blockers.push(`its reconciliation's commit ${run.commit} is not in this history.`);
    else {
      const after = since(run.commit);
      if (after.length)
        blockers.push(
          `changed since its reconciliation ran at ${run.commit}: ${after.join(', ')}. The reconciliation must pass again.`,
        );
    }
  }
  return blockers;
}

/**
 * The unlock check (docs/AI_WORKFLOW.md §11.8; docs/PETROLEUM_SPLIT_PLAN.md §4.1): what stands
 * between `head` and leaving owner-only mode. Every review section's audit register must stand
 * reviewed at this head: reviewed by its own record (auditBlockers), its commits in this history, no
 * listed file changed or removed since the audited commit or since the reconciliation ran; every
 * high-risk file of the repository on some section's list (read, or left out with a reason); and
 * every finding a pull request set aside as pre-existing taken up by an audit. A tick in the
 * tracker is not the lock: these registers are, and they change only with the owner's approval.
 */
export function unlockBlockers(head) {
  const blockers = [];
  const listed = new Set();
  let auditText = '';
  for (const [section, title] of Object.entries(AUDIT_SECTIONS)) {
    const say = (text) => blockers.push(`Section ${section} (${title}): ${text}`);
    const text = fileAt(head, auditRegisterPath(section));
    if (text === null) {
      say(`no audit register (${auditRegisterPath(section)}).`);
      continue;
    }
    auditText += `\n${text}`;
    const register = parseAuditRegister(text);
    for (const file of register.files) listed.add(file.path);
    if (register.id && register.section !== section)
      say(`its register is headed ${register.id}, not AUDIT-${section}.`);
    for (const blocker of sectionBlockers(head, register)) say(blocker);
  }

  // Everything in the copy counts as unreviewed until a section has read it: no high-risk file may
  // be on no list.
  const unlisted = git(['ls-tree', '-r', '--name-only', '-z', head])
    .split('\0')
    .filter((path) => path && fileTier(path) === 'high' && !listed.has(path));
  if (unlisted.length)
    blockers.push(
      `${unlisted.length} high-risk file(s) are on no section's list (read, or left out with a reason): ${unlisted.slice(0, 12).join(', ')}${unlisted.length > 12 ? ', …' : ''}.`,
    );

  // Nothing is set aside as "already there": a finding a pull request recorded as pre-existing
  // must be named by an audit register, where it is closed like any other finding.
  const registers = git(['ls-tree', '-r', '--name-only', '-z', head, '--', 'docs/reviews/'])
    .split('\0')
    .filter((path) => path && isRegisterPath(path));
  for (const path of registers) {
    const register = parseRegister(fileAt(head, path) ?? '');
    for (const finding of register.findings.filter((f) => f.status === 'pre-existing')) {
      const escaped = finding.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp(`(^|[^\\w-])${escaped}(?![\\w-])`).test(auditText))
        blockers.push(
          `Finding ${finding.id} (${path}) was set aside as pre-existing and no audit register names it.`,
        );
    }
  }
  return blockers;
}

/**
 * Which process the Merge policy applies. 'strict' is the full review process (docs/AI_WORKFLOW.md
 * §11.5 to §11.8), in force in this repository from its first commit on main. 'light' (no Codex
 * review, no owner approval of the exact commit) is kept from the repository this one was copied
 * from; switching to it is a governance change, and under it the database checks and the unlock
 * check below still hold.
 */
export const PROCESS = 'strict';

export function evaluate({ base, head, labels = [], process = 'strict' }) {
  const mergeBase = git(['merge-base', base, head]);
  const files = changedFiles(mergeBase, head);
  const { tier, because } = changeTier(files);
  const result = {
    head,
    mergeBase,
    files: files.length,
    tier,
    because,
    blockers: [],
    register: null,
    rulesChanged: changesRules(files),
  };

  if (files.length === 0) return { ...result, evidence: 'not-needed', note: 'No changed files.' };
  if (documentsOnly(files))
    return { ...result, evidence: 'not-needed', note: 'Documents only: no Codex review needed.' };
  if (cosmeticOnly(files))
    return {
      ...result,
      evidence: 'not-needed',
      note: 'Cosmetic only (documents and decorative style sheets): CI and a look on staging, no Codex review.',
    };

  // Automated database checks (AGENTS.md, "Database rules"), for each database (grain's and the oil
  // and gas one, F-247-1-D1-05): a migration is never edited or removed once it is on the base
  // branch, and a new migration comes with pgTAP tests in the same database's tests.
  // With -z, git writes status and path as separate NUL-terminated fields (F-150-R4-01).
  const changed = (path) => {
    const fields = git([
      'diff',
      '--name-status',
      '-z',
      '--no-renames',
      mergeBase,
      head,
      '--',
      path,
    ]).split('\0');
    const pairs = [];
    for (let i = 0; i + 1 < fields.length; i += 2)
      if (fields[i]) pairs.push([fields[i], fields[i + 1]]);
    return pairs;
  };
  for (const root of DATABASE_ROOTS) {
    const migrations = changed(`${root}/migrations`);
    for (const [status, path] of migrations)
      if (status !== 'A')
        result.blockers.push(
          `Migration ${path} is ${status === 'D' ? 'removed' : 'changed'}: migrations are only ever added (a new file).`,
        );
    // Only an added or changed pgTAP test (*.test.sql) counts; a deleted test or another file does
    // not (F-150-R5-02).
    const testAdded = changed(`${root}/tests/database`).some(
      ([status, path]) => /^[AM]$/.test(status) && /\.test\.sql$/.test(path),
    );
    if (migrations.some(([status]) => status === 'A') && !testAdded)
      result.blockers.push(
        `A new migration without pgTAP tests: add or change a test in ${root}/tests/database/.`,
      );
  }

  // Leaving owner-only mode (§11.8): the lock said so at the merge base and no longer does at the
  // head (changed, removed or unreadable). Under either process.
  if (ownerOnlyAt(mergeBase) && !ownerOnlyAt(head)) {
    result.unlock = true;
    result.blockers.push(...unlockBlockers(head).map((blocker) => `Unlock: ${blocker}`));
  }

  if (process === 'light')
    return {
      ...result,
      evidence: result.blockers.length ? 'incomplete' : 'not-needed',
      note: 'Light process: no Codex review needed.',
    };

  // Audit registers only (with ordinary documents at most): the record of a section's audit, not a
  // change to review. Each must be well formed and none removed; the tier, governance, holds the
  // merge for the owner's approval of this exact commit, which is how a sign-off is given (§11.7).
  if (files.every((path) => isAuditRegisterPath(path) || isDocument(path))) {
    for (const path of files.filter(isAuditRegisterPath)) {
      const text = fileAt(head, path);
      if (text === null) result.blockers.push(`${path} is removed: an audit register is kept.`);
      else if (!(path.slice(-4, -3) in AUDIT_SECTIONS))
        result.blockers.push(`${path}: there is no review section ${path.slice(-4, -3)}.`);
      else {
        const register = parseAuditRegister(text);
        if (register.id && auditRegisterPath(register.section) !== path)
          result.blockers.push(`${path} is headed ${register.id}.`);
        // An open register only has to be well formed. One that says reviewed must be so at this
        // head, so that what the owner approves is a sign-off the check has verified.
        const problems =
          register.status === 'reviewed' ? sectionBlockers(head, register) : register.problems;
        result.blockers.push(...problems.map((problem) => `${path}: ${problem}`));
      }
    }
    return {
      ...result,
      evidence: result.blockers.length ? 'incomplete' : 'not-needed',
      note: "Audit register only: no pull request review; it waits for the owner's approval of this commit.",
    };
  }

  const registers = files.filter(isRegisterPath);
  if (registers.length !== 1) {
    result.blockers.push(
      registers.length === 0
        ? 'No review register (docs/reviews/<ID>.md) is added or changed by this pull request.'
        : `Several review registers changed (${registers.join(', ')}); a pull request has exactly one.`,
    );
    return { ...result, evidence: 'incomplete' };
  }
  result.register = registers[0];
  const register = parseRegister(git(['show', `${head}:${registers[0]}`]));
  // The register may state a higher tier than the paths give (the tier Codex's review found): the
  // pull request is then held to it. It can never lower the paths' tier.
  if (register.tier && higherTier(tier, register.tier) !== tier) {
    result.tier = register.tier;
    result.because = [`${registers[0]} states ${register.tier}`];
  }
  const ownerApproved = labels.includes(OWNER_APPROVAL_LABEL);
  result.blockers.push(...registerBlockers(register, { ownerApproved }));

  // A fix counts only if the review that verified it saw the fix commit (F-149-D1-02).
  for (const finding of register.findings.filter((f) => f.status === 'fixed')) {
    const review = verifyingReview(register, finding);
    const fix = (finding.fix ?? '').replace(/`/g, '').trim();
    if (!review || fix === '' || fix === '—' || fix === '-') continue; // reported elsewhere
    // Anything but a bare commit hash would skip the check below (Codex, F-149 round 2).
    if (!/^[0-9a-f]{7,40}$/.test(fix)) {
      result.blockers.push(
        `Finding ${finding.id}: its Fix cell "${fix}" is not a commit hash (write the commit alone).`,
      );
      continue;
    }
    if (!known(fix) || !known(review.reviewed) || !isAncestor(fix, review.reviewed))
      result.blockers.push(
        `Finding ${finding.id}: fix commit ${fix} is not in the commit review ${review.round} saw (${review.reviewed}).`,
      );
  }

  // The chain of code reviews must cover every change from the base branch to the head. Coverage
  // starts at the latest review that starts on the base branch (a full review of the whole pull
  // request, such as a high-risk final review); each review after it continues where the previous
  // one stopped.
  const chain = codeReviewChain(register);
  const onBase = (review) => known(review.base) && isAncestor(review.base, mergeBase);
  let start = -1;
  for (let i = chain.length - 1; i >= 0; i -= 1)
    if (onBase(chain[i])) {
      start = i;
      break;
    }
  if (chain.length && start < 0)
    result.blockers.push(
      `Review ${chain[0].round} starts at ${chain[0].base}, which is not on the base branch: no review covers the whole pull request.`,
    );
  for (const [i, review] of chain.entries()) {
    if (!known(review.reviewed) || (review.base && !known(review.base))) {
      result.blockers.push(`Review ${review.round}: its commits are not in this repository.`);
      continue;
    }
    if (
      i > start &&
      i > 0 &&
      !chain[i - 1].reviewed.startsWith(review.base) &&
      !review.base.startsWith(chain[i - 1].reviewed)
    ) {
      result.blockers.push(
        `Review ${review.round} starts at ${review.base}, not where review ${chain[i - 1].round} stopped (${chain[i - 1].reviewed}).`,
      );
    }
    if (!isAncestor(review.reviewed, head))
      result.blockers.push(
        `Review ${review.round}'s commit ${review.reviewed} is not in this pull request's history.`,
      );
  }
  const last = chain.at(-1);
  if (last && isAncestor(last.reviewed, head)) {
    // The tracker may also change, to record pre-existing findings (F-251-D1-01).
    const after = changedFiles(last.reviewed, head).filter(
      (path) => !path.startsWith('docs/reviews/') && !TRACKER_FILES.includes(path),
    );
    if (after.length)
      result.blockers.push(
        `Changed after the last review (${last.reviewed}), outside docs/reviews/ and the tracker: ${after.join(', ')}. A re-review must cover them.`,
      );
  }

  // Pre-existing findings (F-251): in a file the base branch has, outside the lines the pull request
  // changed as of the commit the finding's review saw, untouched since then up to the last review,
  // and named by their own ID in the tracker.
  const tracker = TRACKER_FILES.map((path) => {
    try {
      return git(['show', `${head}:${path}`]);
    } catch {
      return '';
    }
  }).join('\n');
  for (const finding of register.findings.filter((f) => f.status === 'pre-existing')) {
    const escaped = finding.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`(^|[^\\w-])${escaped}(?![\\w-])`).test(tracker))
      result.blockers.push(
        `Finding ${finding.id} is pre-existing but ${TRACKER_FILES.join(' and ')} do not name it.`,
      );
    const place = whereLines(finding.where);
    if (!place || !finding.commit) continue; // reported by the register
    // The Commit cell must resolve to the very commit its round reviewed, never be skipped
    // (F-251-R3-01: a prefix match alone let a mistyped hash through).
    const review = register.reviews.find(
      (r) => r.round === finding.round && r.mode !== 'design' && r.result !== 'failed',
    );
    if (!known(finding.commit)) {
      result.blockers.push(
        `Finding ${finding.id} is pre-existing but its Commit ${finding.commit} is not in this repository.`,
      );
      continue;
    }
    const commit = git(['rev-parse', `${finding.commit}^{commit}`]);
    if (
      !review?.reviewed ||
      !known(review.reviewed) ||
      git(['rev-parse', `${review.reviewed}^{commit}`]) !== commit
    ) {
      result.blockers.push(
        `Finding ${finding.id} is pre-existing but its Commit ${finding.commit} is not the commit its round reviewed.`,
      );
      continue;
    }
    // The cited lines must exist in the file the review saw (F-251-R2-03).
    let lines = 0;
    if (isFile(commit, place.path))
      try {
        lines = lineCount(commit, place.path);
      } catch {
        // counted as 0 lines: blocked below
      }
    if (place.end > lines) {
      result.blockers.push(
        `Finding ${finding.id} is pre-existing but ${finding.where} is not in ${place.path} as of ${finding.commit} (${lines} lines).`,
      );
      continue;
    }
    // Against the pull request's current merge base (F-251-R1-01): if the base branch has since
    // changed those lines (a fix, say) and the pull request keeps the old ones, they now differ.
    const onBase = isFile(mergeBase, place.path);
    const prChanges = onBase ? changedRanges(mergeBase, commit, place.path, 'new') : null;
    if (!prChanges)
      result.blockers.push(
        `Finding ${finding.id} is pre-existing but ${place.path} is not on the base branch as the same file: it cannot be pre-existing.`,
      );
    else if (overlaps(prChanges, place))
      result.blockers.push(
        `Finding ${finding.id} is pre-existing but ${finding.where} is in lines this pull request changed: fix it here.`,
      );
    // Up to the head, so that a tracker edit after the last review cannot change them either
    // (F-251-R1-02).
    if (isAncestor(commit, head)) {
      const since = changedRanges(commit, head, place.path, 'old');
      if (!since || overlaps(since, place))
        result.blockers.push(
          `Finding ${finding.id} is pre-existing but ${finding.where} was edited after round ${finding.round}: triage it again.`,
        );
    }
  }

  // Stronger requirements for high risk and governance (the owner's decision, 2026-11-09).
  if (STRONG_TIERS.includes(result.tier)) {
    const tier = result.tier;
    if (!last || last.mode !== 'final' || start !== chain.length - 1)
      result.blockers.push(
        `${tier} risk: the last code review must be a final review of the whole pull request from the base branch (run-review.js --mode final).`,
      );
    else {
      // No P3-only exception here (F-150-R2-02), whatever the verdict (F-251-D1-04): every finding
      // the final review raised is pre-existing, rejected or a duplicate; and the final approves,
      // or raised only pre-existing findings.
      const raised = register.findings.filter((f) =>
        new RegExp(`-R${last.round}-\\d+$`).test(f.id),
      );
      for (const f of raised)
        if (!['pre-existing', 'rejected', 'duplicate'].includes(f.status))
          result.blockers.push(
            `${tier} risk: ${f.id} (${f.severity}, ${f.status}) was raised by the final review; a change after it needs a new final review.`,
          );
      // The exception needs the round's issue count at 0 (pre-existing findings are not counted):
      // a higher count is an issue no row accounts for, such as a fix found not fixed (F-251-R2-01).
      if (
        last.result !== 'approve' &&
        !(
          raised.length > 0 &&
          raised.every((f) => f.status === 'pre-existing') &&
          Number.parseInt(last.findings ?? '', 10) === 0
        )
      )
        result.blockers.push(
          `${tier} risk: the final review (round ${last.round}) must approve, or raise only pre-existing findings; it says ${last.result}.`,
        );
    }
    const designs = register.reviews.filter(
      (review) => review.mode === 'design' && review.result !== 'failed',
    );
    if (designs.length === 0)
      result.blockers.push(`${tier} risk: no design review (D round) of the plan is recorded.`);
    else if (
      last &&
      !designs.some((d) => {
        if (!known(d.reviewed) || !isAncestor(d.reviewed, last.reviewed)) return false;
        // Before the code (F-150-R6-01, R7-01): measured from the design snapshot's own fork point
        // from the base branch (so a later update from the base branch changes nothing), at most
        // the plan changed: ordinary documents, never code and never governance documents such as
        // AGENTS.md. A snapshot already on the base branch is before the code too.
        const fork = git(['merge-base', d.reviewed, base]);
        return changedFiles(fork, d.reviewed).every(isDocument);
      })
    )
      result.blockers.push(
        `${tier} risk: the design review must come before the code: it must review a commit in this history with no change but Markdown since the base branch (${last.reviewed} is the last reviewed).`,
      );
    for (const finding of register.findings)
      if (finding.severity !== 'P3' && finding.status === 'accepted-limitation')
        result.blockers.push(
          `${tier} risk: ${finding.id} (${finding.severity}) is an accepted limitation; a serious finding left unfixed needs the owner's decision (requires-decision).`,
        );
  }
  return { ...result, evidence: result.blockers.length ? 'incomplete' : 'complete' };
}

/**
 * The merge policy (F-150; the owner's decisions of 2026-11-09): cosmetic, normal and high risk
 * merge automatically once the review evidence is complete (or not needed); high risk's evidence
 * already includes its stronger requirements (evaluate). Governance, the rules and machinery of
 * merging, the audit registers and the owner-only lock, also needs the owner's approval of this
 * exact head commit: `ownerApprovedHead`, which the trusted Merge policy workflow sets from GitHub's
 * own records of the owner's comment and label (scripts/review-approval.js). Labels in an event are
 * never trusted (F-150-R1-02): a new push is a new commit without approval. Required checks (CI)
 * are GitHub's to enforce beside this one.
 */
export function mergeDecision(outcome, { ownerApprovedHead = false, process = 'strict' } = {}) {
  if (outcome.evidence === 'incomplete')
    return { merge: false, reason: 'no: review evidence incomplete' };
  if (process === 'light')
    return { merge: true, reason: `yes (${outcome.tier} risk, light process)` };
  if (outcome.tier !== 'governance') return { merge: true, reason: `yes (${outcome.tier} risk)` };
  if (ownerApprovedHead)
    return { merge: true, reason: 'yes (governance, the owner approved this exact commit)' };
  return {
    merge: false,
    reason: `no: governance change, held for the owner's approval of this commit (label ${OWNER_MERGE_LABEL})`,
  };
}

export const eligibility = (outcome, options) => mergeDecision(outcome, options).reason;

function report(outcome, options) {
  const lines = [
    `Risk tier: ${outcome.tier}${outcome.because.length ? ` (${outcome.because.slice(0, 8).join(', ')}${outcome.because.length > 8 ? ', …' : ''})` : ''}`,
    `Head commit: ${outcome.head}`,
    `Review evidence: ${outcome.evidence}${outcome.note ? ` (${outcome.note})` : ''}`,
    ...(outcome.register ? [`Register: ${outcome.register}`] : []),
    ...(outcome.unlock ? ['This pull request leaves owner-only mode.'] : []),
    ...outcome.blockers.map((blocker) => `  - ${blocker}`),
    `May merge: ${eligibility(outcome, options)}`,
  ];
  return lines.join('\n');
}

function main(argv) {
  const option = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  // What stands between a commit and leaving owner-only mode (§11.8), whatever the lock says now.
  if (argv.includes('--unlock-check')) {
    let blockers;
    try {
      blockers = unlockBlockers(git(['rev-parse', `${option('head') ?? 'HEAD'}^{commit}`]));
    } catch (error) {
      console.error(`Git error: ${error.message}`);
      return 2;
    }
    console.log(
      blockers.length
        ? `Owner-only mode cannot be left yet:\n${blockers.map((b) => `  - ${b}`).join('\n')}`
        : "Every review section stands reviewed: owner-only mode can be left, with the owner's approval.",
    );
    return blockers.length ? 1 : 0;
  }
  const base = option('base');
  const head = option('head');
  if (!base || !head) {
    console.error(
      'Usage: node scripts/review-gate.js --base <ref> --head <sha> [--labels a,b] [--policy] [--owner-approved-head] [--json]\n' +
        '       node scripts/review-gate.js --unlock-check [--head <sha>]',
    );
    return 2;
  }
  const labels = (option('labels') ?? '').split(',').filter(Boolean);
  const options = { ownerApprovedHead: argv.includes('--owner-approved-head'), process: PROCESS };
  let outcome;
  try {
    outcome = evaluate({
      base,
      head: git(['rev-parse', `${head}^{commit}`]),
      labels,
      process: PROCESS,
    });
  } catch (error) {
    console.error(`Git error: ${error.message}`);
    return 2;
  }
  const text = report(outcome, options);
  const decision = mergeDecision(outcome, options);
  console.log(
    argv.includes('--json')
      ? JSON.stringify({ ...outcome, merge: decision.merge, reason: decision.reason }, null, 2)
      : text,
  );
  const policy = argv.includes('--policy');
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `## ${policy ? 'Merge policy' : 'Review evidence'}\n\n\`\`\`\n${text}\n\`\`\`\n`,
    );
  // --policy (the Merge policy check): pass only when this pull request may merge.
  if (policy) return decision.merge ? 0 : 1;
  return outcome.evidence === 'incomplete' ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('review-gate.js'))
  process.exitCode = main(process.argv.slice(2));
