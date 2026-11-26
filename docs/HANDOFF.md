# Current handoff

Where things stand, the latest merges and the next exact task. Kept short (`scripts/guard-docs.test.js`): when "Latest merges" grows past about twenty lines, the oldest move to `docs/CHANGELOG.md`, word for word. The tracker is `docs/FEATURES.md`.

## Status (2026-11-26)

- **This repository** (`ivanmueller/petroleum`, private) is a copy, with its history, of the repository of another platform at its commit `6a4f371`, pushed as the side branch `seed`. There is no `main` yet: the owner makes `seed` the main branch after Codex has reviewed its two commits (step 1 of `docs/PETROLEUM_SPLIT_PLAN.md`, section 4.2).
- **Nothing is deployed.** This platform has no Worker, no database, no address and no keys yet. The oil and gas map still runs from the other repository, unchanged, until the owner disconnects it (step 8).
- **Switched off:** the deploy, the database connection setup, all eleven data loads (three of them scheduled) and Dependabot (`.github/workflows-off/`, `.github/dependabot.off.yml`). They still name the other platform's Worker, sign-in project and database connections, so none may run until it has been pointed at this platform and reviewed.
- **Active once Actions are on:** CI (`check`, on throwaway local databases), the Merge policy and the policy refresh.
- **The rules:** `AGENTS.md`, rewritten for this platform. The process is strict from the first commit on `main`: four tiers, Codex's review, the owner's approval for governance (`docs/AI_WORKFLOW.md` §11.5 to §11.8).
- **The other platform's code is still in the tree** (its pages, its Worker routes, its 69 migrations); step 2 removes it in three pull requests.
- **Unreviewed:** everything in the copy, until its review section is done. None of the eight sections has started.
- **Owner-only mode:** recorded as on (`scripts/review-lock.json`); the code that enforces it is built in step 3.

## Latest merges

None yet: the two commits on `seed` are not merges.

- `9f3ccb9` (2026-11-26): every workflow that deploys, loads data or sets up a connection moved to `.github/workflows-off/`; Dependabot paused.
- This commit (2026-11-26): the rules and the review. `AGENTS.md`, `CLAUDE.md` and `/start` rewritten; the gate set to strict with four tiers (`scripts/review-register.js`, `scripts/review-gate.js`); the review runner's audit mode; audit registers and the unlock check; `docs/AI_WORKFLOW.md`, the `codex-review` skill and `docs/reviews/README.md` rewritten for them; fresh `docs/FEATURES.md`, `docs/HANDOFF.md` and `docs/CHANGELOG.md`; `docs/DECISIONS.md` cut to the oil and gas entries, each kept whole.

## Not verified yet

- **Codex has not reviewed these two commits** (step 1.2). The review runner's audit mode was tried only as a dry run (the prompt it builds, its refusals); no Codex round has run through it.
- **The gate has not run in GitHub here:** Actions are off. Its tests pass locally (`node --test 'scripts/*.test.js'`).
- **CI as copied** still builds and tests the other platform's code beside the oil and gas code; it has not run in this repository.

## Next exact task

1. **Codex reviews the two commits on `seed`** against the copy at `6a4f371` (step 1.2), on the owner's computer: `git diff 6a4f371 seed`. Findings are fixed on `seed` before it becomes `main`.
2. **The owner's six steps** (`docs/AI_WORKFLOW.md` §11.9): `seed` becomes `main`, nothing inherited, Actions on, the two labels, the protection of `main` with `check` and `Merge policy` required, automatic merging allowed.
3. **Two test pull requests** shown to be blocked (step 1.4): one with its review evidence missing, one that deletes a migration.
4. Then step 2.1, the web app's strip (F-313-2a): high risk, so its plan and Codex's design review come before any code.

## How to run things

`AGENTS.md`, "Commands". Until step 2 renames the packages and makes the database folders one, the local database, the API's database tests and the browser tests run as `README.md` describes for the copied code.
