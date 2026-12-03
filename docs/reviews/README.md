# Review findings registers

Two kinds of register live here:

- **One per pull request** that is not cosmetic, `docs/reviews/<ID>.md`, named after the item it works on (`F-320`; `F-313-2a` for one of several pull requests of F-313). It records each Codex review of the pull request and every finding, with what became of it. The process is in `docs/AI_WORKFLOW.md` §11.5.
- **One per review section,** `docs/reviews/AUDIT-A.md` to `AUDIT-H.md`: the record of the audit of that part of the data layer as it stands (§11.7). Its format is at the end of this file.

The GitHub check that reads both is `scripts/review-gate.js` (§11.6, §11.8). Cosmetic pull requests (ordinary documents, decorative style sheets) need no register.

The registers named `F-101` to `F-251`, `D-01` and `T-01` came with the history of the repository this one was copied from. They are kept as a record and are not this repository's reviews: everything in the copy counts as unreviewed until its section's audit is done.

## Rules

1. **One register per pull request**, written on its own branch, left out of what Codex reviews (it is the record of the review, not part of the change; a plan is never written into it), and never changed once it is on `main` (the Merge policy refuses it): a later pull request writes its own. Parallel branches never edit the same register, so they never conflict. `docs/reviews/ACCEPTED.md` (limits accepted for the whole project) is governance: it changes only with the owner's approval.
2. **No real records,** in a register, a plan, a prompt or Codex's output: no well, company, person, licence or price from the data. An open finding marked security-sensitive is written in general terms only ("Security finding in the layers API; details withheld until fixed"); its details stay in Claude's private review folder outside the repository (`~/.petroleum-reviews/<ID>/`) until the fix is merged, then the row is completed.
3. **Codex's raw output stays private** in that folder; the register holds the curated record.
4. **Nothing Codex says is accepted unchecked.** Claude validates each finding against the code (for P1 and P2, by reproducing it with a failing test wherever that is technically possible) before marking it confirmed or rejected.
5. A finding marked **fixed** needs its fix commit, in a commit a round has read, and a regression test (P1 and P2; or `n/a: <reason>`). A **serious** finding (a P1, or a security finding, `/S`) also needs the round in which a later Codex round verified it (the Verified column); until then it holds the merge.
6. **The loop ends** (`docs/AI_WORKFLOW.md` §11.5, where the rules are stated): one full review, at most two verifications, three code review rounds in all; a fourth and a fifth run without the owner only when one is needed (F-389): something serious still open, or the pull request's own files unread after it took `main` in; a sixth, or any round after an escalation, only with the owner's approval (pull request label `owner-approved-extra-review-round`, added by the owner in person: the Merge policy reads who added it, F-376). Only a serious finding holds the merge; with one still open after the fifth round the loop stops for the owner (Status: **escalated**, which blocks merging).

## Format

```markdown
# Review register: F-320 — The reusable loader workflow

- Risk tier: high (the higher of what scripts/review-gate.js gives for the changed files and the tier Codex's review found)
- Status: open | complete | escalated

## Reviews

| Round | Mode | Base | Reviewed commit | Result | Findings |
|---|---|---|---|---|---|
| D1 | design | — | 5956e33 | needs-attention | 4 |
| 1 | checkpoint | 5956e33 | 1a2b3c4 | needs-attention | 2 |
| 2 | rereview | 1a2b3c4 | 5d6e7f8 | approve | 0 |

## Findings

| ID | Sev | Status | Round | Commit | Where | Summary | Evidence | Fix | Test | Verified |
|---|---|---|---|---|---|---|---|---|---|---|
| F-320-R1-01 | P2 | fixed | 1 | 1a2b3c4 | scripts/x.js:40 | … | failing test before the fix | 5d6e7f8 | x.test.js "…" | R2 |

## Escalated to the owner

(Plain language: what is unresolved, Claude's view, Codex's view, what the owner needs to decide.)
```

- **Risk tier**: `cosmetic`, `normal`, `high` or `governance`. The paths set the least it can be; when Codex's review finds a higher one, it is written here and the check holds the pull request to it. Stating a lower one changes nothing.
- **Round**: `D1`, `D2`… for design reviews of a plan (they do not count toward the limit); `1`, `2`, `3` for code reviews.
- **Mode**: `design` (a plan); the full review of the whole change from the base branch, `final` for high risk and governance and `checkpoint` for normal; `rereview`, a verification (the fixes, and what changed since the previous code review). Coverage starts at the full review; each verification starts where the previous round stopped; after the last one only the pull request's own register, rows added to `CARRIED.md` and `docs/FEATURES.md` may change.
- **Result**: Codex's verdict, `approve` or `needs-attention`; `failed` when Codex did not finish (does not count). The verdict is a record: what holds a merge is the rows.
- **Findings**: the number of findings the round raised, as the runner prints it ("Findings this round"), which must be the number of rows whose ID names the round; then, when the round found fixes not fixed, `, not fixed: <ID>, <ID>` (such a row cannot stay `fixed` unless a later round verifies it).
- **Finding ID**: `<ID>-R<round>-<n>`, or `<ID>-D<n>-<n>` from a design review. Never reused.
- **Sev**: P1 must fix before merge; P2 should fix (a case that can happen in this repository as it is run); P3 minor. `/S` after it (`P2/S`) for a finding Codex marked security-sensitive, never left out. A P1 or a `/S` finding is **serious**.
- **Status**: `confirmed` (real, not yet fixed; blocks), `fixed`, `duplicate` (of the ID given in Evidence), `rejected` (not a real problem; the evidence says why), `accepted-limitation` (real, accepted; the evidence says who accepted it and why; project-wide ones go to `ACCEPTED.md` after the merge), `requires-decision` (the owner's to decide; blocks), `deferred` (F-324: real, not serious, left for the tracker item its Evidence names, `F-<n>`, which `docs/FEATURES.md` must name or which must have its file `docs/items/F-<n>.md`, headed by that number; never for a serious finding), `pre-existing` (F-251, F-324: real, but on lines the pull request did not change, the same at the merge base; for a serious finding only when Codex also said the change neither introduces, exposes nor worsens it; its Commit is the commit its round reviewed, its Where one `path:line` or `path:start-end`, and its finding ID has its row in `docs/reviews/CARRIED.md`; does not block the pull request, but must be closed by name in its section's audit before owner-only mode can be left; `docs/AI_WORKFLOW.md` §11.5, step 8).
- **Commit**: the commit reviewed when it was found. **Fix**: the commit that fixed it. **Test**: the regression test's file and name.

## Audit registers

`docs/reviews/AUDIT-<letter>.md`, one per review section (A to H; `docs/AI_WORKFLOW.md` §11.7). An audit is a review of what stands at one commit of `main`, from an explicit list of files; it is not a review of a change, and it never stands in for a pull request's own review. The exact procedure is section 9 of the `codex-review` skill.

An audit register is governance: it changes on `main` only with the owner's approval of the exact commit, in a pull request that is up to date with `main` and holds nothing else but `docs/FEATURES.md`, `docs/HANDOFF.md`, `docs/CHANGELOG.md`, items' files (`docs/items/F-<n>.md`) or rows added to `docs/reviews/CARRIED.md` (no Codex review of the register itself). That approval is how the owner signs a section off. A register that says **reviewed** must pass the checks below at that commit before the Merge policy lets it through, alone or beside other changes. Every commit in it is written in full (40 characters); tables are read strictly (one table per heading, exactly the columns shown, every row as wide as its header), and anything ambiguous is refused, never interpreted. An audit register is never removed.

```markdown
# Audit register: AUDIT-B — Wells and production

- Status: open | reviewed
- Signed off: — | 5d6e7f8…(40 characters) (the owner, 2026-12-10)

## Files

| Path | Kind | Read |
|---|---|---|
| scripts/load-st37.js | section | yes |
| apps/api/src/petroleum-db.ts | shared | yes |
| pnpm-lock.yaml | shared | left out: generated from the package.json files, which are read |
| apps/api/src/wells.ts | section | excepted 9a8b7c…(40 characters): removed by F-320, merging next |

## Audits

| Round | Commit | List | Result | Findings |
|---|---|---|---|---|
| 1 | 1a2b3c4…(40) | 0f9e8d7c6b5a4f3e | needs-attention | 5 |
| 2 | 5d6e7f8…(40) | 2c14924664ed6ac3 | approve | 0 |

## Findings

| ID | Sev | Status | Round | Commit | Where | Summary | Evidence | Fix | Test | Verified | Carried from |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AUDIT-B-R1-01 | P2 | fixed | 1 | 1a2b3c4…(40) | scripts/load-st37.js:40 | … | failing test before the fix | 3c4d5e6…(40) | load-st37.test.js "…" | R2 | — |
| AUDIT-B-R1-02 | P3 | rejected | 1 | 1a2b3c4…(40) | apps/api/src/wells.ts:12 | … | the route is removed | — | — | — | C-06 |

## Tests

| Commit | What ran | Result |
|---|---|---|
| 5d6e7f8…(40) | pnpm check; the database tests; the browser tests | pass |

## Reconciliation

| Run | Commit | Publisher's edition | Record | Result | Approved by |
|---|---|---|---|---|---|
| 1 | 5d6e7f8…(40) | ST37 of 2026-12-01 | where the written plan and its result are kept | pass | the owner, 2026-12-10 |
```

- **Files**: every file of the section and every shared file it depends on. **Kind**: `section` (the section owns it; a file has exactly one owner) or `shared`. **Read**: `yes`; `left out: <reason>`, which never covers a high-risk file; or `excepted <git blob ID>: <reason>`, the owner's exception for one high-risk file at exactly those contents, which lapses when the file changes. A shared file is listed by every section that depends on it. Every high-risk file of the repository must be owned, and read or excepted, by one section.
- **Audits**: one row per round. **Commit**: the commit of `main` whose files the round read. **List**: the digest the runner prints of what the round covered, each file's path and contents; the check recomputes it from the files marked read at the round's commit, so a file added afterwards, renamed, or not read cannot pass as read. **Result**: `approve`, `needs-attention`, or `failed` (did not finish; not a round).
- **Findings**: as in a pull request's register, with IDs `AUDIT-<letter>-R<round>-<n>`, and three differences. There is no `pre-existing` status: unchanged code is in scope. A P1 or P2 is `fixed`, `rejected` or a `duplicate`, never an accepted limitation. **Fix** is the fix's commit on `main` (each fix is its own reviewed pull request); **Verified** is the later audit round that confirmed it. **Carried from**: the IDs of `docs/reviews/CARRIED.md` rows this finding closes, separated by commas, or `—`; a carried row is closed only by a finding of its own section that names it here and is not blocking.
- **Tests**: what passed at the audited commit (the last completed round's), and what ran.
- **Reconciliation**: the section's data against the publisher's own files (the plan, section 3.5). **Commit**: the loader's commit as it ran. **Record**: where the plan written before the run and its result are kept (outside Git where they hold restricted records). **Result**: `pass`, `fail`, or, for section H only (it holds no publisher's data), `n/a: <reason>`. A pass names its commit, edition and record. **Approved by**: who approved it, and when.
- **Signed off**: the audited commit, with the owner and the date.

**Reviewed** means: Status says so; the last round approved and read the list as it stands; every finding is closed and each fix verified by a later round; the last test run passed at the audited commit; the last reconciliation passed and names who approved it; the owner signed off the audited commit; and, against the repository, every commit named is on `main`, each fix is inside the round that verified it, the List matches, and no file marked read changed or was removed since the audited commit or since the reconciliation ran, nor any excepted file since its exception. When one of those stops being true the section is no longer reviewed, whatever its Status line says: `node scripts/review-gate.js --unlock-check` reports it.

## The carried record

`docs/reviews/CARRIED.md`: one table, `## Carried`, with the columns ID, Section, What, Source. A row's ID is a finding's own ID, or `C-<n>` for a problem known without one; its Section is the letter of the audit that must close it. Rows are only added: the Merge policy refuses a pull request that changes or removes one, and a row added on its own needs no review.
