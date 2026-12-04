// Review evidence check (docs/AI_WORKFLOW.md §11.6). For a pull request it says:
//   - its risk tier (cosmetic, normal, high, governance): the highest its changed files give, or the
//     higher one its register states (the tier Codex's review found);
//   - whether its review register (docs/reviews/<ID>.md) is complete for the exact head commit
//     (F-324): one full review from the base branch and the verifications chained after it, up to
//     a commit after which only the register, the carried record and the tracker changed; every
//     finding of every round recorded; nothing serious open (a P1, or a security finding the change
//     introduces); every other finding fixed or set aside with its evidence (deferred to a tracker
//     item, pre-existing outside the pull request's changes and carried); not escalated; and every
//     round within the limit (3, a fourth and a fifth when needed, F-389; more only with the
//     owner's label);
//   - whether it leaves owner-only mode (§11.8), and if so whether every review section's audit
//     register (docs/reviews/AUDIT-<A to H>.md, §11.7) stands reviewed at this head;
//   - whether it may merge (mergeDecision, F-150): cosmetic, normal and high risk with complete
//     evidence; governance only with the owner's approval of this exact head. With --policy this is
//     the exit code: the Merge policy check, which GitHub requires before any merge.
// It reads git data only and never runs code from the pull request.
//
//   node scripts/review-gate.js --base <base sha or ref> --head <head sha> [--owner-approved-extra-round] [--json]
//   node scripts/review-gate.js --unlock-check [--head <sha>] [--main <ref>]
//       what stands between that commit and leaving owner-only mode, its audits checked against
//       protected main (origin/main, else main); exit code 1 while anything does
//
// Exit code 0: evidence complete, or not needed (cosmetic only). 1: evidence missing or incomplete.
// 2: usage or git error.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { hasLockHeader, leavesItsTransaction } from './review-migration-lock.js';
import {
  AUDIT_SECTIONS,
  auditBlockers,
  auditedCommit,
  auditedFiles,
  auditListDigest,
  auditRegisterPath,
  BLOCKING_STATUSES,
  CARRIED_PATH,
  changeTier,
  changesRules,
  codeReviewChain,
  completedAudits,
  cosmeticOnly,
  DATABASE_ROOTS,
  documentsOnly,
  FEATURES_PATH,
  fileTier,
  higherTier,
  isAuditRegisterPath,
  isDocument,
  designRecordProblems,
  isRegisterPath,
  isScreenPath,
  LOCK_PATH,
  lockState,
  OWNER_MERGE_LABEL,
  parseAuditRegister,
  parseCarried,
  parseRegister,
  registerBlockers,
  STRONG_TIERS,
  isConsoleScreenPath,
  isFrozenBoardPath,
  isItemPath,
  isTrackerFile,
  itemRecordKey,
  itemRecordProblems,
  parseItemRecord,
  trackerHolds,
  trackerIds,
  verifyingAudit,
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
export function changedRanges(from, to, path, side) {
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
/**
 * Whether the cited lines of a file are the same at `mergeBase` and at `commit` (F-324, R3): the
 * file is a regular file at the merge base and no change of the pull request up to `commit`
 * touches the lines. The mechanical half of "pre-existing"; preExistingVerdict has the other.
 */
export function linesUnchanged(mergeBase, commit, place) {
  if (!isFile(mergeBase, place.path) || !isFile(commit, place.path)) return false;
  const ranges = changedRanges(mergeBase, commit, place.path, 'new');
  return Boolean(ranges) && !overlaps(ranges, place);
}
/**
 * Whether a place is a line the diff changed, or lies at one of its deletions (the line before or
 * after it): what a verification round may raise a finding on (F-324, R1; F-324-D1-02).
 */
export const touchesChange = (ranges, { start, end }) =>
  ranges.some((r) =>
    'after' in r ? start <= r.after + 1 && r.after <= end : r.start <= end && start <= r.end,
  );
/** Whether `path` is a regular file (not a folder, a submodule or a link) at `commit` (F-251-R4-02). */
const isFile = (commit, path) => {
  try {
    return /^100(644|755) blob /.test(git(['ls-tree', commit, '--', path]));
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
/** Every file of the tree at `commit`, as { path → { mode, blob } }. */
function treeAt(commit) {
  const entries = new Map();
  for (const entry of git(['ls-tree', '-r', '-z', '--full-tree', commit]).split('\0')) {
    const m = /^(\d+) (\w+) ([0-9a-f]+)\t(.+)$/s.exec(entry);
    if (m && m[2] === 'blob') entries.set(m[4], { mode: m[1], blob: m[3] });
  }
  return entries;
}
/** Every entry of the tree at `commit`, submodules and links included, as { path → "mode type id" }. */
function entriesAt(commit) {
  const entries = new Map();
  for (const entry of git(['ls-tree', '-r', '-z', '--full-tree', commit]).split('\0')) {
    const m = /^(\d+ \w+ [0-9a-f]+)\t(.+)$/s.exec(entry);
    if (m) entries.set(m[2], m[1]);
  }
  return entries;
}
/**
 * The pull request's own changes from `reviewed` to `head` (F-373), when the branch may have taken
 * the base branch in between: every path that differs between the two, or that the base branch
 * changed between the two merge bases, less those that only arrived from the base branch. A path
 * only arrived when the pull request had not touched it as of `reviewed` (its entry there is the
 * one at `reviewed`'s merge base with `base`) and does not differ from the base branch at `head`
 * (its entry there is the one at `head`'s merge base), a path absent on both sides counting as the
 * same: it adds nothing to what would merge, and its own pull request reviewed it. Everything else
 * counts: a file both sides changed, even merged cleanly (no round has read the two together), and
 * a file the base branch changed whose reviewed version the merge kept, the same at `reviewed` and
 * `head`, which would undo the base branch's change (F-373-D1-01). With one merge base for both
 * commits nothing was taken in, and the answer is the plain list of what differs.
 */
export function ownChangesBetween(base, reviewed, head) {
  const differing = changedFiles(reviewed, head);
  const forkThen = git(['merge-base', base, reviewed]);
  const forkNow = git(['merge-base', base, head]);
  if (forkThen === forkNow) return differing;
  const [then, baseThen, now, baseNow] = [reviewed, forkThen, head, forkNow].map(entriesAt);
  return [...new Set([...differing, ...changedFiles(forkThen, forkNow)])]
    .filter((path) => now.get(path) !== baseNow.get(path) || then.get(path) !== baseThen.get(path))
    .sort();
}
/**
 * The base branch's changes that a merge threw away between `earlier` and `later`, two commits of
 * the pull request (F-373-R1-01): the paths the base branch changed between their two merge bases
 * whose entry is the same at both commits and is not the base branch's at `later`. The branch took
 * the base branch in and kept its own version of the file, byte for byte (or kept a file the base
 * branch deleted). Nothing differs between the two commits there, so no round's diff can show what
 * was thrown away: a verification cannot clear it.
 */
export function baseChangesUndone(base, earlier, later) {
  const forkThen = git(['merge-base', base, earlier]);
  const forkNow = git(['merge-base', base, later]);
  if (forkThen === forkNow) return [];
  const [then, now, baseNow] = [earlier, later, forkNow].map(entriesAt);
  return changedFiles(forkThen, forkNow).filter(
    (path) => then.get(path) === now.get(path) && now.get(path) !== baseNow.get(path),
  );
}
/**
 * The base branch's changes thrown away along `steps` (commits of the pull request in order: the
 * reviewed commits, then the head) and still thrown away at the last of them: baseChangesUndone
 * between each two neighbours, where the last step still holds the kept version.
 */
export function baseChangesStillUndone(base, steps) {
  if (steps.length < 2) return [];
  const atEnd = entriesAt(steps.at(-1));
  const undone = new Set();
  for (let i = 1; i < steps.length; i += 1) {
    const kept = entriesAt(steps[i]);
    for (const path of baseChangesUndone(base, steps[i - 1], steps[i]))
      if (atEnd.get(path) === kept.get(path)) undone.add(path);
  }
  return [...undone].sort();
}
/**
 * What git says about a round beyond the third (F-389; extraRoundNeed reads it), for the runner:
 * `reviewed` are the commits the completed code rounds read, in order, and `head` the commit the
 * next would read.
 *   - `undone`: the base branch's changes a merge threw away anywhere along the rounds and still
 *     thrown away at `head`, exactly as the evidence check finds them (F-389-D1-02): no round can
 *     read them, so none is spent before they are put back;
 *   - `unread`: what a verification must read with no serious finding open: the pull request's own
 *     changes since the last round when the base branch was taken in since (ownChangesBetween),
 *     and the files where a change thrown away earlier has been put back since the last round;
 *     without `register` (the pull request's own) and the tracker, which no round reads.
 */
export function extraRoundGit(base, reviewed, head, register) {
  const last = reviewed.at(-1);
  if (!last) return { undone: [], unread: [] };
  const undone = baseChangesStillUndone(base, [...reviewed, head]);
  const putBack = baseChangesStillUndone(base, reviewed).filter((path) => !undone.includes(path));
  const takenIn =
    git(['merge-base', base, last]) === git(['merge-base', base, head])
      ? []
      : ownChangesBetween(base, last, head);
  const unread = [...new Set([...takenIn, ...putBack])]
    .filter((path) => path !== register && !isTrackerFile(path) && !undone.includes(path))
    .sort();
  return { undone, unread };
}
/** A regular file (not a symbolic link, a submodule or a folder). */
const regular = (entry) => entry?.mode === '100644' || entry?.mode === '100755';
/** The lock's state at `commit` (lockState: on, off or invalid). */
const lockAt = (commit) => lockState(fileAt(commit, LOCK_PATH) ?? '');

/**
 * Paths whose change is not an ordinary edit of an ordinary file: added or changed as a symbolic
 * link, a submodule or an executable, or with their mode changed. They never take a path-based
 * exemption (Codex's review of 342c0cd): their tier is at least normal.
 */
function unusualChanges(from, to) {
  const out = git(['diff', '--raw', '-z', '--no-renames', '--no-abbrev', from, to]).split('\0');
  const odd = [];
  for (let i = 0; i + 1 < out.length; i += 2) {
    const m = /^:(\d{6}) (\d{6}) /.exec(out[i]);
    if (!m) continue;
    const [, before, after] = m;
    if (
      (after !== '000000' && after !== '100644') ||
      (before !== '000000' && after !== '000000' && before !== after)
    )
      odd.push(out[i + 1]);
  }
  return odd;
}

/**
 * The trusted branch's tip: the commit of protected main that a section's audit must be on. In the
 * Merge policy it is the base branch's tip, fetched by the workflow; for --unlock-check, origin/main
 * (or main).
 */
function resolveTrusted(ref) {
  for (const candidate of ref ? [ref] : ['origin/main', 'main']) {
    try {
      return git(['rev-parse', '--verify', '--quiet', `${candidate}^{commit}`]);
    } catch {
      // try the next
    }
  }
  return null;
}

/**
 * What stands between one section's audit register and "reviewed" at `head`: its own record
 * (auditBlockers) and the git checks against `trusted`, protected main's tip: every commit the
 * register names is on main (so a commit that only ever existed on a pull request branch, which a
 * squash merge drops, never counts); each fix is in the round that verified it; the last round's
 * List is the digest of the files marked read, at their contents in the audited commit; those files
 * are regular files, unchanged since the audited commit and since the reconciliation ran; an
 * excepted file is at exactly its excepted contents.
 */
export function sectionBlockers(head, register, trusted, tree = treeAt(head)) {
  const blockers = [...auditBlockers(register)];
  if (register.problems.length) return blockers;
  const audited = auditedCommit(register);
  if (!audited) return blockers; // reported by auditBlockers
  const onMain = (sha) => Boolean(trusted) && known(sha) && isAncestor(sha, trusted);
  if (!trusted) blockers.push('protected main was not found: no commit can be checked against it.');
  if (!onMain(audited) || !isAncestor(audited, head)) {
    blockers.push(`its audited commit ${audited} is not on main and in this history.`);
    return blockers;
  }
  for (const [what, sha] of [
    ['test run', register.tests.at(-1)?.commit],
    ['reconciliation', register.reconciliation.at(-1)?.commit],
    ["owner's sign-off", register.signedOff],
  ])
    if (sha && !onMain(sha)) blockers.push(`its ${what}'s commit ${sha} is not on main.`);
  for (const finding of register.findings.filter((f) => f.status === 'fixed')) {
    const round = verifyingAudit(register, finding);
    if (!round || !finding.fix) continue; // reported by auditBlockers
    if (!onMain(finding.fix) || !isAncestor(finding.fix, round.commit))
      blockers.push(
        `Finding ${finding.id}: its fix ${finding.fix} is not on main, or not in the commit audit round ${round.round} read (${round.commit}).`,
      );
  }

  const files = auditedFiles(register);
  const atAudit = treeAt(audited);
  const absentThen = files.filter((path) => !regular(atAudit.get(path)));
  if (absentThen.length)
    blockers.push(`listed as read but not a regular file at ${audited}: ${absentThen.join(', ')}.`);
  const digest = auditListDigest(
    files.map((path) => ({ path, blob: atAudit.get(path)?.blob ?? '' })),
  );
  const last = completedAudits(register).at(-1);
  if (last && last.list !== digest)
    blockers.push(
      `the last audit round (${last.round}) recorded the list ${last.list}, but the files marked read are ${digest} at ${audited}: the list changed after it, or the round did not read them all.`,
    );
  const missing = files.filter((path) => !regular(tree.get(path)));
  if (missing.length)
    blockers.push(`listed as read but not a regular file now: ${missing.join(', ')}.`);
  const changedSince = (commit) => {
    const then = treeAt(commit);
    return files.filter((path) => then.get(path)?.blob !== tree.get(path)?.blob);
  };
  const changed = changedSince(audited);
  if (changed.length)
    blockers.push(
      `changed since the audited commit ${audited}: ${changed.join(', ')}. The section is no longer reviewed: a new audit round and sign-off.`,
    );
  const run = register.reconciliation.at(-1);
  if (run?.commit && onMain(run.commit)) {
    const after = changedSince(run.commit);
    if (after.length)
      blockers.push(
        `changed since its reconciliation ran at ${run.commit}: ${after.join(', ')}. The reconciliation must pass again.`,
      );
  }
  for (const file of register.files.filter((f) => f.mark?.exceptedBlob))
    if (tree.get(file.path)?.blob !== file.mark.exceptedBlob)
      blockers.push(
        `${file.path} is excepted at contents ${file.mark.exceptedBlob}, which it no longer has: the exception lapsed.`,
      );
  return blockers;
}

/**
 * The unlock check (docs/AI_WORKFLOW.md §11.8; docs/PETROLEUM_SPLIT_PLAN.md §4.1): what stands
 * between `head` and leaving owner-only mode. Every section's audit register stands reviewed at
 * this head against protected main (sectionBlockers); every high-risk file of the repository is
 * owned by exactly one section (kind "section") and read there, or excepted by the owner at its
 * present contents; and every carried finding (CARRIED_PATH, and any finding a pull request
 * recorded as pre-existing) is closed by a finding of its section's audit that names it in its
 * "Carried from" column. A tick in the tracker is not the lock: these records are, and the audit
 * registers change only with the owner's approval. `head` must already contain protected main
 * (evaluate checks that a pull request is up to date), so what is checked is what would merge.
 */
export function unlockBlockers(head, trusted) {
  const blockers = [];
  const tree = treeAt(head);
  const owners = new Map();
  const covered = new Set();
  const closing = new Map(); // section → Set of carried IDs its findings name
  for (const [section, title] of Object.entries(AUDIT_SECTIONS)) {
    const say = (text) => blockers.push(`Section ${section} (${title}): ${text}`);
    const text = fileAt(head, auditRegisterPath(section));
    if (text === null) {
      say(`no audit register (${auditRegisterPath(section)}).`);
      continue;
    }
    const register = parseAuditRegister(text);
    if (register.id && register.section !== section)
      say(`its register is headed ${register.id}, not AUDIT-${section}.`);
    for (const blocker of sectionBlockers(head, register, trusted, tree)) say(blocker);
    const reviewed = !register.problems.length && register.status === 'reviewed';
    for (const file of register.files) {
      if (file.kind === 'section')
        owners.set(file.path, [...(owners.get(file.path) ?? []), section]);
      if (reviewed && file.kind === 'section' && (file.mark?.read || file.mark?.exceptedBlob))
        covered.add(file.path);
    }
    closing.set(
      section,
      new Set(
        register.findings
          .filter((f) => !BLOCKING_STATUSES.includes(f.status))
          .flatMap((f) => f.carried),
      ),
    );
  }

  const highRisk = [...tree.keys()].filter((path) => fileTier(path) === 'high');
  const twice = [...owners].filter(([, sections]) => sections.length > 1);
  for (const [path, sections] of twice)
    blockers.push(
      `${path} is listed as a section's own file by ${sections.join(' and ')}: one section owns it.`,
    );
  const uncovered = highRisk.filter((path) => !covered.has(path));
  if (uncovered.length)
    blockers.push(
      `${uncovered.length} high-risk file(s) are not read by the section that owns them, nor excepted at their present contents: ${uncovered.slice(0, 12).join(', ')}${uncovered.length > 12 ? ', …' : ''}.`,
    );

  const carriedText = fileAt(head, CARRIED_PATH);
  const carried =
    carriedText === null
      ? { rows: [], problems: [`no ${CARRIED_PATH}.`] }
      : parseCarried(carriedText);
  blockers.push(...carried.problems.map((problem) => `${CARRIED_PATH}: ${problem}`));
  const recorded = new Map(carried.rows.map((row) => [row.id, row.section]));
  for (const [id, section] of recorded)
    if (!closing.get(section)?.has(id))
      blockers.push(
        `Carried finding ${id} is not closed by section ${section}'s audit (a finding that names it in "Carried from").`,
      );
  // Nothing is set aside as "already there": every finding a pull request recorded as pre-existing
  // must be in the carried record too (registers on main never change, so none can drop out).
  for (const path of [...tree.keys()].filter(isRegisterPath)) {
    const register = parseRegister(fileAt(head, path) ?? '');
    for (const finding of register.findings.filter((f) => f.status === 'pre-existing'))
      if (!recorded.has(finding.id))
        blockers.push(
          `Finding ${finding.id} (${path}) was recorded as pre-existing and is not in ${CARRIED_PATH}.`,
        );
  }
  return blockers;
}

/**
 * Checks every pull request gets, whatever its tier or process, before any exemption: the lock
 * stays valid; a register already on the base branch is never changed or removed (each pull
 * request writes its own); the carried record only gains rows; an item's file is never removed;
 * no workflow but merge-policy.yml can
 * produce a check called "Merge policy" or run on pull_request_target.
 */
function standingBlockers(mergeBase, head, files) {
  const blockers = [];
  if (lockAt(head) === 'invalid')
    blockers.push(`${LOCK_PATH} must be a JSON object whose "ownerOnly" is true or false.`);
  const base = treeAt(mergeBase);
  for (const path of files.filter(
    (p) => base.has(p) && (isRegisterPath(p) || isAuditRegisterPath(p)),
  )) {
    const now = fileAt(head, path);
    if (now === null)
      blockers.push(`${path} is on the base branch and removed: registers are kept.`);
    else if (isRegisterPath(path))
      blockers.push(
        `${path} is on the base branch and changed: a pull request's register is its record, and a new pull request writes its own.`,
      );
  }
  // An item's file is never removed or renamed, so its number is never given out again (F-371-3-D1-03).
  for (const path of files)
    if (isItemPath(path) && fileAt(mergeBase, path) !== null && fileAt(head, path) === null)
      blockers.push(
        `${path} is on the base branch and removed: an item's file is kept, its status says when it is done.`,
      );
  // An approved board, frozen (docs/design/console/README.md; F-456-2-D1-02): only ever added. A new
  // version is a new file, so what a screen was reviewed and compared against never changes.
  for (const path of files)
    if (
      isFrozenBoardPath(path) &&
      fileAt(mergeBase, path) !== null &&
      fileAt(head, path) !== fileAt(mergeBase, path)
    )
      blockers.push(
        `${path} is on the base branch and changed or removed: an approved board is frozen; a new version is a new file.`,
      );
  if (files.includes(CARRIED_PATH)) {
    const before = parseCarried(
      fileAt(mergeBase, CARRIED_PATH) ??
        '## Carried\n\n| ID | Section | What | Source |\n|---|---|---|---|\n',
    );
    const after = parseCarried(fileAt(head, CARRIED_PATH) ?? '');
    blockers.push(...after.problems.map((problem) => `${CARRIED_PATH}: ${problem}`));
    const now = new Map(after.rows.map((row) => [row.id, JSON.stringify(row)]));
    for (const row of before.rows)
      if (now.get(row.id) !== JSON.stringify(row))
        blockers.push(
          `${CARRIED_PATH}: the row ${row.id} is changed or removed: rows are only added.`,
        );
  }
  for (const [path] of treeAt(head)) {
    if (
      !/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path) ||
      path === '.github/workflows/merge-policy.yml'
    )
      continue;
    const text = fileAt(head, path) ?? '';
    if (/^\s*(-\s*)?name:\s*['"]?Merge policy['"]?\s*$/im.test(text))
      blockers.push(`${path} names a job or workflow "Merge policy": only merge-policy.yml may.`);
    if (/pull_request_target/.test(text))
      blockers.push(`${path} runs on pull_request_target: only merge-policy.yml may.`);
  }
  return blockers;
}

/** Audit registers, and the documents that may accompany them in a pull request of their own. */
const AUDIT_COMPANIONS = ['docs/FEATURES.md', 'docs/HANDOFF.md', 'docs/CHANGELOG.md', CARRIED_PATH];

/**
 * Which process the Merge policy applies. 'strict' is the full review process (docs/AI_WORKFLOW.md
 * §11.5 to §11.8), in force in this repository from its first commit on main. 'light' (no Codex
 * review, no owner approval of the exact commit) is kept from the repository this one was copied
 * from; switching to it is a governance change, and under it the database checks and the unlock
 * check below still hold.
 */
/**
 * The owner's word that the built screen matches the mock-up names the commit compared (F-455-2-D1-02):
 * that commit is in the pull request's history, every screen path the pull request changes is the
 * same there as at the head, and so are the item's Mock-up and Build it lines. A change after the
 * comparison needs the owner to compare again.
 */
function matchesProblems(path, matches, head, screens) {
  const { commit } = matches;
  let known = true;
  try {
    git(['cat-file', '-e', `${commit}^{commit}`]);
  } catch {
    known = false;
  }
  if (!known || !isAncestor(commit, head))
    return [
      `${path}: the owner's "matches" names ${commit}, which is not a commit of this pull request's history.`,
    ];
  // Every screen path the pull request changes, and every file of the new app but its tests,
  // whoever changed it: a shared file brought in from main changes what the owner saw (F-455-2-R1-01).
  const app = git([
    'diff',
    '--name-only',
    '-z',
    '--no-renames',
    commit,
    head,
    '--',
    'apps/console/',
  ])
    .split('\0')
    .filter((file) => file && !/\.test\.tsx?$/.test(file));
  const changed = [
    ...new Set([
      ...screens.filter((screen) => fileAt(commit, screen) !== fileAt(head, screen)),
      ...app,
    ]),
  ];
  const problems = [];
  if (changed.length)
    problems.push(
      `${path}: the screen changed after the commit the owner compared (${commit}): ${changed.join(', ')}. The owner compares again, and the "matches" line names the new commit.`,
    );
  if (itemRecordKey(fileAt(commit, path)) !== itemRecordKey(fileAt(head, path)))
    problems.push(
      `${path}: the approved mock-up or the "build it" changed after the commit the owner compared (${commit}).`,
    );
  return problems;
}

/**
 * A screen's pull request and its design record (F-439; docs/DESIGN_REFERENCES.md, "A screen's
 * design record"). A pull request that changes a screen or a component says in its register which
 * record it builds, or that it is a fix; the record holds the owner's choice, and the pull request
 * that finishes a screen, where each component came from. The line is the one the last code review
 * read: changed after it, a verification must read it, as a changed file would need one. Whether
 * what was built follows the record, and whether a fix is one, are Codex's to judge (run-review.js).
 */
function designBlockers(mergeBase, head, files, register) {
  const blockers = [];
  const screens = files.filter(isScreenPath);
  const { design, designLine } = register;
  if (screens.length && designLine === null)
    blockers.push(
      `Changes a screen or a component (${screens.join(', ')}) and its register has no "- Design record:" line: name the screen's design record (docs/design/screens/<screen>.md, or for the new app the screen's item docs/items/F-<n>.md, with "(finishes the screen | in part)"), or "none, a fix: <reason>".`,
    );
  if (!design || design.problem) return blockers; // none, or reported with the register's problems
  // Each app's screens are held to their own kind of record, whatever else the line names: the new
  // app's to the screen's item, a fix included (F-455-2-R1-02); apps/web's to its screen's design
  // record or a fix (F-455-2-R1-03).
  const consoleScreens = screens.filter(isConsoleScreenPath);
  const webScreens = screens.filter((path) => !isConsoleScreenPath(path));
  if (consoleScreens.length && !(design.records ?? []).some((record) => record.kind === 'item'))
    blockers.push(
      `Changes the new app's screens (${consoleScreens.join(', ')}) and names no screen's item as its design record: name docs/items/F-<n>.md (finishes the screen | in part), whose "## Design record" holds the approved mock-up and the owner's "build it" (F-455-2). A fix there names its item too.`,
    );
  if (
    webScreens.length &&
    design.records &&
    !design.records.some((record) => record.kind === 'screens')
  )
    blockers.push(
      `Changes apps/web's screens (${webScreens.join(', ')}) and names no design record of docs/design/screens/ for them: a screen's item stands only for the new app.`,
    );
  if (design.fix !== undefined) {
    const status = git(['diff', '--name-status', '--no-renames', '-z', mergeBase, head]).split(
      '\0',
    );
    const addedOrRemoved = [];
    for (let i = 0; i + 1 < status.length; i += 2)
      if (/^[AD]/.test(status[i]) && isScreenPath(status[i + 1]))
        addedOrRemoved.push(status[i + 1]);
    if (addedOrRemoved.length)
      blockers.push(
        `Declared a fix, but adds, removes or moves a screen or a component (${addedOrRemoved.join(', ')}): that is a redesign, with its design record.`,
      );
  } else {
    for (const record of design.records) {
      const text = fileAt(head, record.path);
      if (text === null)
        blockers.push(`The design record ${record.path} does not exist at ${head}.`);
      else if (record.kind === 'item') {
        const problems = itemRecordProblems(record.path, text, record);
        blockers.push(...problems);
        if (record.finishes && problems.length === 0)
          blockers.push(
            ...matchesProblems(record.path, parseItemRecord(text).matches[0], head, screens),
          );
      } else blockers.push(...designRecordProblems(record.path, text, record));
    }
  }
  const last = codeReviewChain(register).at(-1);
  if (last && known(last.reviewed)) {
    const then = fileAt(last.reviewed, register.registerPath ?? '');
    const reviewedLine = then === null ? null : (parseRegister(then).designLine ?? null);
    // A record changed since that review, on the branch or by main taken in (F-439-R1-01): the
    // direction the code was checked against is not the one at the head.
    for (const record of design.records ?? []) {
      const then = fileAt(last.reviewed, record.path);
      // An item is a record that changes freely; what the code was checked against is its Mock-up
      // and Build it lines (F-455-2).
      const differs =
        record.kind === 'item'
          ? itemRecordKey(then) !== itemRecordKey(fileAt(head, record.path))
          : then !== fileAt(head, record.path);
      if (differs)
        blockers.push(
          `The design record ${record.path} changed after review ${last.round} (${last.reviewed}), here or on the base branch: a verification must read the code against it.`,
        );
    }
    if (reviewedLine !== designLine)
      blockers.push(
        `The register's "- Design record:" line is not the one review ${last.round} read at ${last.reviewed} (${reviewedLine === null ? 'none there' : `"${reviewedLine}"`}): commit it before a review, and a verification must read a change of it.`,
      );
  }
  return blockers;
}

export const PROCESS = 'strict';

export function evaluate({ base, head, ownerApprovedExtraRound = false, process = 'strict' }) {
  const mergeBase = git(['merge-base', base, head]);
  const baseTip = git(['rev-parse', `${base}^{commit}`]);
  const files = changedFiles(mergeBase, head);
  const odd = unusualChanges(mergeBase, head);
  let { tier, because } = changeTier(files);
  if (odd.length && higherTier(tier, 'normal') !== tier) {
    tier = 'normal';
    because = odd;
  }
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
  result.blockers.push(...standingBlockers(mergeBase, head, files));
  const exempt = result.blockers.length === 0 && odd.length === 0;
  if (exempt && documentsOnly(files))
    return { ...result, evidence: 'not-needed', note: 'Documents only: no Codex review needed.' };
  if (exempt && cosmeticOnly(files))
    return {
      ...result,
      evidence: 'not-needed',
      note: 'Cosmetic only: CI and a look at the result, no Codex review.',
    };

  // Automated database checks (AGENTS.md, "Database rules"), for each database folder: a migration
  // is never edited or removed once it is on the base branch, and a new migration comes with pgTAP
  // tests in the same folder's tests. With -z, git writes status and path as separate
  // NUL-terminated fields (F-150-R4-01).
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
    const added = migrations.filter(([status]) => status === 'A').map(([, path]) => path);
    if (added.length > 0 && !testAdded)
      result.blockers.push(
        `A new migration without pgTAP tests: add or change a test in ${root}/tests/database/.`,
      );
    // F-323: a new migration takes the lock that keeps it and a load apart, as its own first act
    // and until its transaction ends (scripts/review-migration-lock.js).
    for (const path of added) {
      const sql = git(['show', `${head}:${path}`]);
      if (!hasLockHeader(sql))
        result.blockers.push(
          `Migration ${path} does not begin with the lock header: its first two statements must be the two lines of MIGRATION_HEADER (scripts/review-migration-lock.js).`,
        );
      if (leavesItsTransaction(sql))
        result.blockers.push(
          `Migration ${path} ends or restarts its own transaction (commit, rollback, begin): it would give up the lock before it is done.`,
        );
    }
    // Until the switch-over the other repository loads into the same database: a pull request with
    // a migration is held for the owner's approval of the exact commit, like a governance change,
    // so GitHub never merges one by itself (docs/AI_WORKFLOW.md §11.6). The paths' own tier stays
    // high, so the audits still own these files.
    if (added.length > 0 && result.tier !== 'governance') {
      result.tier = 'governance';
      result.because = added;
    }
  }

  // A pull request that changes the lock or an audit register is judged on what would merge: it
  // must contain the base branch's tip, so that a file main gained since cannot be missing from the
  // tree checked here (Codex's review of 342c0cd). A later change on main makes it out of date
  // again, and GitHub's "require branches to be up to date" then asks for a fresh run.
  const recordChanged = files.includes(LOCK_PATH) || files.some(isAuditRegisterPath);
  if (recordChanged && mergeBase !== baseTip)
    result.blockers.push(
      `It changes ${LOCK_PATH} or an audit register and is not up to date with the base branch (${baseTip.slice(0, 7)}): bring the base branch in, then check again.`,
    );

  // Leaving owner-only mode (§11.8): the lock on, or invalid (never read as off), at the merge base,
  // and off at the head. Under either process.
  if (lockAt(mergeBase) !== 'off' && lockAt(head) === 'off') {
    result.unlock = true;
    result.blockers.push(...unlockBlockers(head, baseTip).map((blocker) => `Unlock: ${blocker}`));
  }

  // Every audit register the pull request changes is checked, alone or beside code: well formed,
  // headed for its own section, and, when it says reviewed, reviewed at this head against main.
  for (const path of files.filter(isAuditRegisterPath)) {
    const text = fileAt(head, path);
    if (text === null) {
      if (!treeAt(mergeBase).has(path)) continue;
      result.blockers.push(`${path} is removed: an audit register is kept.`);
      continue;
    }
    const register = parseAuditRegister(text);
    if (!(path.slice(-4, -3) in AUDIT_SECTIONS))
      result.blockers.push(`${path}: there is no review section ${path.slice(-4, -3)}.`);
    else if (register.id && auditRegisterPath(register.section) !== path)
      result.blockers.push(`${path} is headed ${register.id}.`);
    const problems =
      register.status === 'reviewed' ? sectionBlockers(head, register, baseTip) : register.problems;
    result.blockers.push(...problems.map((problem) => `${path}: ${problem}`));
  }

  if (process === 'light')
    return {
      ...result,
      evidence: result.blockers.length ? 'incomplete' : 'not-needed',
      note: 'Light process: no Codex review needed.',
    };

  // Audit registers only, with at most the named companion documents: the record of a section's
  // audit, not a change to review. Its tier, governance, holds the merge for the owner's approval of
  // this exact commit, which is how a sign-off is given (§11.7).
  if (
    odd.length === 0 &&
    files.some(isAuditRegisterPath) &&
    files.every(
      (path) => isAuditRegisterPath(path) || AUDIT_COMPANIONS.includes(path) || isItemPath(path),
    )
  )
    return {
      ...result,
      evidence: result.blockers.length ? 'incomplete' : 'not-needed',
      note: "Audit register only: no pull request review; it waits for the owner's approval of this commit.",
    };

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
  const register = {
    ...parseRegister(git(['show', `${head}:${registers[0]}`])),
    registerPath: registers[0],
  };
  // The register may state a higher tier than the paths give (the tier Codex's review found): the
  // pull request is then held to it. It can never lower the paths' tier.
  if (register.tier && higherTier(tier, register.tier) !== tier) {
    result.tier = register.tier;
    result.because = [`${registers[0]} states ${register.tier}`];
  }
  // The owner's leave for a round beyond the limit (the label owner-approved-extra-review-round) is the
  // policy's to establish from GitHub's own records (scripts/review-approval.js, F-376), never a
  // label named by an event or a caller.
  result.blockers.push(...registerBlockers(register, { ownerApproved: ownerApprovedExtraRound }));

  result.blockers.push(...designBlockers(mergeBase, head, files, register));

  // A fix counts only if the review that verified it saw the fix commit (F-149-D1-02). A fix that
  // is not serious needs no verdict of its own (F-324), but a round must still have read it: its
  // commit is in the last reviewed commit.
  const lastRead = codeReviewChain(register).at(-1);
  for (const finding of register.findings.filter((f) => f.status === 'fixed')) {
    const review = verifyingReview(register, finding) ?? lastRead;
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

  // A deferred finding names a tracker item that exists (F-324, R2): "deferred" by wording alone
  // does not pass.
  // The item is in the tracker document or is a file of its own (F-371-3).
  for (const finding of register.findings.filter((f) => f.status === 'deferred')) {
    const ids = trackerIds(finding.evidence);
    if (ids.length && !ids.some((id) => trackerHolds(id, (path) => fileAt(head, path))))
      result.blockers.push(
        `Finding ${finding.id} is deferred to ${ids.join(', ')}, which neither ${FEATURES_PATH} nor docs/items/ has: add the item, or name one that exists.`,
      );
  }

  // The chain of code reviews must cover every change from the base branch to the head. Coverage
  // starts at the latest review that starts on the base branch (the full review of the whole pull
  // request); each review after it, a verification, continues where the previous one stopped.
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
    // Only this pull request's own register, which no review reads as part of the change, the
    // carried record, to record pre-existing findings (F-251-D1-01), and the tracker, to record
    // the items deferred findings name (F-324-D1-03), each item's own file with it (F-371-3).
    // Every other file under docs/reviews/ (the
    // guide, the accepted limits, an audit register) is reviewed like any file, so a change to
    // one after the last review needs a review too (F-318-D1-04).
    // Files that only arrived from the base branch, when the branch took it in, are not this pull
    // request's change (F-373, ownChangesBetween).
    const after = ownChangesBetween(base, last.reviewed, head).filter(
      (path) => path !== result.register && !isTrackerFile(path),
    );
    if (after.length)
      result.blockers.push(
        `Changed after the last review (${last.reviewed}), other than this pull request's register, the carried record and the tracker: ${after.join(', ')}. A verification must cover them.`,
      );
  }

  // A change of the base branch that a merge threw away (F-373-R1-01), between one reviewed commit
  // and the next, or the last and the head, and still thrown away at the head. A round reads what
  // differs between two commits, and here nothing does, so recording another round does not clear
  // it: the branch takes the base branch's change in (the file then differs, and a round reads it).
  if (start >= 0) {
    const steps = [...chain.slice(start).map((review) => review.reviewed), head].filter(
      (commit) => known(commit) && isAncestor(commit, head),
    );
    const undone = new Set(baseChangesStillUndone(base, steps));
    if (undone.size)
      result.blockers.push(
        `A merge of the base branch kept this pull request's version over the base branch's change, which no review round can be shown: ${[...undone].sort().join(', ')}. Take the base branch's change into the file (a verification then reads the result).`,
      );
  }

  // Pre-existing findings (F-251): in a file the base branch has, outside the lines the pull request
  // changed as of the commit the finding's review saw, untouched since then up to the last review,
  // and recorded by their own ID, in the ID column, in the carried record (CARRIED_PATH), so that
  // their section's audit must close them.
  const carriedIds = new Set(
    parseCarried(fileAt(head, CARRIED_PATH) ?? '').rows.map((row) => row.id),
  );
  for (const finding of register.findings.filter((f) => f.status === 'pre-existing')) {
    if (!carriedIds.has(finding.id))
      result.blockers.push(
        `Finding ${finding.id} is pre-existing but ${CARRIED_PATH} has no row for it.`,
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

  // Stronger requirements for high risk and governance (the owner's decision, 2026-11-09; F-324).
  if (STRONG_TIERS.includes(result.tier)) {
    const tier = result.tier;
    // The one full review of the whole pull request is a final review (R1): the review the chain
    // starts from. What follows it are verifications; nothing requires the last round to be a
    // full review, or to approve: the rows decide (registerOutcome).
    if (start < 0 || chain[start].mode !== 'final')
      result.blockers.push(
        `${tier} risk: the full review of the whole pull request from the base branch must be a final review (run-review.js --mode final).`,
      );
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
        return changedFiles(fork, d.reviewed).every(
          (path) => isDocument(path) || isRegisterPath(path),
        );
      })
    )
      result.blockers.push(
        `${tier} risk: the design review must come before the code: it must review a commit in this history with no change but Markdown since the base branch (${last.reviewed} is the last reviewed).`,
      );
    for (const finding of register.findings)
      if (finding.severity !== 'P3' && finding.status === 'accepted-limitation')
        result.blockers.push(
          `${tier} risk: ${finding.id} (${finding.severity}) is an accepted limitation; a P2 left unfixed is deferred to the tracker item that will fix it, and a P1 is never left.`,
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
      blockers = unlockBlockers(
        git(['rev-parse', `${option('head') ?? 'HEAD'}^{commit}`]),
        resolveTrusted(option('main')),
      );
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
      'Usage: node scripts/review-gate.js --base <ref> --head <sha> [--policy] [--owner-approved-head] [--owner-approved-extra-round] [--json]\n' +
        '       node scripts/review-gate.js --unlock-check [--head <sha>] [--main <ref>]',
    );
    return 2;
  }
  // --labels is gone (F-376): a caller that still names labels is refused, not ignored.
  if (argv.includes('--labels')) {
    console.error(
      'review-gate.js no longer takes --labels: the extra-round label is read from GitHub by the Merge policy (--owner-approved-extra-round).',
    );
    return 2;
  }
  const options = { ownerApprovedHead: argv.includes('--owner-approved-head'), process: PROCESS };
  let outcome;
  try {
    outcome = evaluate({
      base,
      head: git(['rev-parse', `${head}^{commit}`]),
      ownerApprovedExtraRound: argv.includes('--owner-approved-extra-round'),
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
