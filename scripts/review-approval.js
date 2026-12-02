// The owner's approval of a governance pull request at one exact commit (F-150, F-337,
// docs/AI_WORKFLOW.md §11.6). Used by the Merge policy workflow, which runs only from main's copy.
//
// The owner approves by adding the label owner-approved-merge, on github.com or GitHub Mobile, after
// the head commit arrived (F-337, the owner's decision of 2026-12-02: the label alone, no comment).
// Everything is read from GitHub's own records (the pull request's timeline, the Merge policy's own
// runs), never from an event's payload, commit statuses or anything a workflow can write
// (F-150-D1-01, R1-02). The approval counts only when:
//   - the label's latest change is the owner's own `labeled` event, by a person (not a bot), and not
//     made through any GitHub App (`performed_via_github_app` present and null: a Claude session's
//     actions are marked `claude`; F-368), and the label is still on the pull request;
//   - it came after the moment this exact commit last became the head of this branch: the first run
//     of the Merge policy's latest unbroken stretch of runs on this branch for this commit
//     (F-337-D1-01). A commit seen earlier, on another branch or before another head, does not
//     count, so a label that survived a push approves nothing. Anything unclear refuses.
//
//   node scripts/review-approval.js <input.json>   prints "yes" or "no"
//   input: { owner, headSha, headRef, labelPresent, timeline: [...], runs: [...] }
//   runs: the Merge policy's pull_request_target runs, each { head_sha, head_branch, created_at }
import { readFileSync } from 'node:fs';

export const APPROVAL_LABEL = 'owner-approved-merge';

const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const SHA = /^[0-9a-f]{40}$/;
const isTime = (value) => typeof value === 'string' && TIME.test(value);

/**
 * When `headSha` last became the head of branch `headRef`, from the Merge policy's own runs: the
 * first run of the latest unbroken stretch of runs for that commit. Null when it cannot be told: no
 * run for it, a later run for another commit (this one is no longer the head), a malformed run, or
 * a run for another commit at the same second as one of the stretch (the order is unknown).
 */
export function becameHead({ headSha, headRef, runs }) {
  if (!SHA.test(String(headSha)) || !headRef || !Array.isArray(runs)) return null;
  const mine = runs.filter((run) => run?.head_branch === headRef);
  if (mine.some((run) => !isTime(run.created_at) || !SHA.test(String(run.head_sha)))) return null;
  const sorted = [...mine].sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (sorted.at(-1)?.head_sha !== headSha) return null;
  let start = sorted.length - 1;
  while (start > 0 && sorted[start - 1].head_sha === headSha) start -= 1;
  const stretch = new Set(sorted.slice(start).map((run) => run.created_at));
  const clash = sorted.some((run) => run.head_sha !== headSha && stretch.has(run.created_at));
  return clash ? null : sorted[start].created_at;
}

export function ownerApprovedHead({ owner, headSha, headRef, labelPresent, timeline, runs }) {
  if (!owner || labelPresent !== true || !Array.isArray(timeline)) return false;
  const since = becameHead({ headSha, headRef, runs });
  if (!since) return false;
  const changes = timeline.filter(
    (event) =>
      (event?.event === 'labeled' || event?.event === 'unlabeled') &&
      event.label?.name === APPROVAL_LABEL,
  );
  if (changes.length === 0 || changes.some((event) => !isTime(event.created_at))) return false;
  // Only the latest change counts (F-150-R2-01): an approval the owner withdrew cannot be restored
  // by anyone else, and the Merge policy's removal after a push withdraws it. Changes in the same
  // second are in no known order, so each of them must approve.
  const last = changes
    .map((event) => event.created_at)
    .sort()
    .at(-1);
  return changes
    .filter((event) => event.created_at === last)
    .every(
      (event) =>
        event.event === 'labeled' &&
        event.actor?.login === owner &&
        event.actor?.type === 'User' &&
        Object.hasOwn(event, 'performed_via_github_app') &&
        event.performed_via_github_app === null &&
        event.created_at > since,
    );
}

if (process.argv[1]?.endsWith('review-approval.js')) {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  console.log(ownerApprovedHead(input) ? 'yes' : 'no');
}
