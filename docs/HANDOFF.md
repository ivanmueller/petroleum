# Current handoff

Where things stand, the latest merges and the next exact task. Kept short (`scripts/guard-docs.test.js`): when "Latest merges" grows past about twenty lines, the oldest move to `docs/CHANGELOG.md`, word for word. The tracker is `docs/FEATURES.md`.

## Status (2026-11-26)

- **This repository** (`ivanmueller/petroleum`, private) is a copy, with its history, of the repository of another platform at its commit `6a4f371`, pushed as the side branch `seed`. There is no `main` yet: the owner makes `seed` the main branch once Codex approves its commits (step 1 of `docs/PETROLEUM_SPLIT_PLAN.md`, section 4.2). Codex's first review found it not sound (13 findings, `docs/reviews/F-313-1.md`); the fixes are on `seed`, waiting for its re-review.
- **Nothing is deployed.** This platform has no Worker, no database, no address and no keys yet. The oil and gas map still runs from the other repository, unchanged, until the owner disconnects it (step 8).
- **Switched off:** the deploy, the database connection setup, all eleven data loads (three of them scheduled) and Dependabot (`.github/workflows-off/`, `.github/dependabot.off.yml`). They still name the other platform's Worker, sign-in project and database connections, so none may run until it has been pointed at this platform and reviewed.
- **Active once Actions are on:** CI (`check`, on throwaway local databases), the Merge policy and the policy refresh.
- **The rules:** `AGENTS.md`, rewritten for this platform. The process is strict from the first commit on `main`: four tiers, Codex's review, the owner's approval for governance (`docs/AI_WORKFLOW.md` §11.5 to §11.8).
- **The other platform's code is still in the tree** (its pages, its Worker routes, its 69 migrations); step 2 removes it in three pull requests.
- **Unreviewed:** everything in the copy, until its review section is done. None of the eight sections has started.
- **Owner-only mode:** recorded as on (`scripts/review-lock.json`), a record in Git only: nothing reads it at run time until step 3 builds the mode.
- **Carried findings:** `docs/reviews/CARRIED.md`, ten rows, each to be closed by its section's audit.

## Latest merges

None yet: the two commits on `seed` are not merges.

- `9f3ccb9` (2026-11-26): every workflow that deploys, loads data or sets up a connection moved to `.github/workflows-off/`; Dependabot paused.
- This commit (2026-11-26): the rules and the review. `AGENTS.md`, `CLAUDE.md` and `/start` rewritten; the gate set to strict with four tiers (`scripts/review-register.js`, `scripts/review-gate.js`); the review runner's audit mode; audit registers and the unlock check; `docs/AI_WORKFLOW.md`, the `codex-review` skill and `docs/reviews/README.md` rewritten for them; fresh `docs/FEATURES.md`, `docs/HANDOFF.md` and `docs/CHANGELOG.md`; `docs/DECISIONS.md` cut to the oil and gas entries, each kept whole.

- The fixes for Codex's review (2026-11-26): see `docs/reviews/F-313-1.md` and `docs/DECISIONS.md`, the third entry of 2026-11-26.

## Not verified yet

- **Codex has not re-reviewed the fixes** (step 1.2, round 2). The runner's audit mode was exercised against a throwaway repository with a stand-in for Codex (coverage carried at unchanged contents, an unread file refusing the approval, a failed run and a malformed answer refused); no real Codex round has run through it.
- **The gate has not run in GitHub here:** Actions are off. Its tests pass locally (`node --test 'scripts/*.test.js'`).
- **CI as copied** still builds and tests the other platform's code beside the oil and gas code; it has not run in this repository.

## Next exact task

1. **Codex re-reviews the fixes on `seed`** (step 1.2, round 2), on the owner's computer, verifying each finding of `docs/reviews/F-313-1.md`.
2. **The owner's eight steps** (`docs/AI_WORKFLOW.md` §11.9): nothing inherited; `main` protected before it exists; `seed` renamed to `main`; Actions on; the two checks registered by a throwaway draft pull request; the labels; automatic merging last.
3. **Two test pull requests** shown to be blocked (step 1.4): one with its review evidence missing, one that deletes a migration.
4. Then step 2.1, the web app's strip (F-313-2a): high risk, so its plan and Codex's design review come before any code.

## How to run things

`AGENTS.md`, "Commands". Until step 2 renames the packages and makes the database folders one, the local database, the API's database tests and the browser tests run as `README.md` describes for the copied code.
