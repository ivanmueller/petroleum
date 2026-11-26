# Changelog

Where the older lines of `docs/HANDOFF.md` and the finished rows of `docs/FEATURES.md` go, word for word, newest first, so that those two stay short. What happened before the copy is in the history that came with it (`git log`), in `docs/FEATURES_OIL_GAS.md` and in the other repository.

## 2026-11-26 — From `docs/HANDOFF.md`, "Latest merges", moved with F-319-2 (word for word)

- `062a071` (2026-11-26), pull request #4, **F-316**: the `Merge policy` workflow no longer fetches `main` without credentials; it reads the base branch's tip from what its own checkout fetched, by its exact name, and stops if that is not a commit. Three tests added. Codex: design review, then seven final reviews, none approving (`docs/reviews/F-316.md`); the last left one small finding, F-316-R7-01 (no test holds the "must be a commit" check), which the owner accepted, a follow-up test owed. The owner merged by hand, knowing the evidence check does not pass a governance change whose final review did not approve. CI passed on its head `0bc01da`; `Merge policy` was red on it, as expected.
- `210497e` (2026-11-26), pull request #1, **F-313**: two files the rename left unformatted, formatted.
- Before `main` existed, on `seed`: `9f3ccb9` (the deploying workflows switched off, Dependabot paused); the rules and the review (`342c0cd`); the fixes for Codex's first review (`docs/reviews/F-313-1.md`); the strip and the one database (`d0e0d13`, `8d52f5f`, `b0d6752`, `8ef3d37`).

## 2026-11-26 — From `docs/HANDOFF.md`, as it stood before F-314 merged (word for word)

### Status (2026-11-26, evening)

- **The approach changed (the owner, 2026-11-26):** copy it as it stands, connect it, review afterwards (`docs/DECISIONS.md`, last entry). The review loop on `seed` is stopped; its findings wait in `docs/reviews/F-313-1.md`.
- **Grain is removed** from the web app (sign-in, the map at `/`, Team), the Worker (health, readiness, sign-in, `/me`, members, Ask, `/petroleum`), the domain package, the scripts and the browser tests. Left for later: grain's drawing inside the shared map component, and six domain modules the place lookup still imports.
- **One database:** `petroleum/supabase/` is the only migrations folder; the accounts schema is six new migrations after the oil and gas ones, for the existing project `petroleum-staging`.
- **The Worker** is named `petroleum` (`apps/api/wrangler.jsonc`), signs people in through `petroleum-staging`, reaches the data through the existing oil and gas Hyperdrive connection, and has no schedule. Its accounts connection waits for the owner.
- **Not yet live:** nothing is deployed. The deploy is written (`.github/workflows-off/deploy.yml`) and waits for the owner to switch it on; the owner's setup steps are below.
- **The other repository** keeps the old map, its loaders and the AER fetch, into the same database, until the owner switches over.
- **The merge gate** is strict; the owner may set it to light (`PROCESS` in `scripts/review-gate.js`).

### Latest merges

None yet: the two commits on `seed` are not merges.

- `9f3ccb9` (2026-11-26): every workflow that deploys, loads data or sets up a connection moved to `.github/workflows-off/`; Dependabot paused.
- This commit (2026-11-26): the rules and the review. `AGENTS.md`, `CLAUDE.md` and `/start` rewritten; the gate set to strict with four tiers (`scripts/review-register.js`, `scripts/review-gate.js`); the review runner's audit mode; audit registers and the unlock check; `docs/AI_WORKFLOW.md`, the `codex-review` skill and `docs/reviews/README.md` rewritten for them; fresh `docs/FEATURES.md`, `docs/HANDOFF.md` and `docs/CHANGELOG.md`; `docs/DECISIONS.md` cut to the oil and gas entries, each kept whole.

- The fixes for Codex's review (2026-11-26): see `docs/reviews/F-313-1.md` and `docs/DECISIONS.md`, the third entry of 2026-11-26.

### Not verified yet

- **Codex has not re-reviewed the fixes** (step 1.2, round 2). The runner's audit mode was exercised against a throwaway repository with a stand-in for Codex (coverage carried at unchanged contents, an unread file refusing the approval, a failed run and a malformed answer refused); no real Codex round has run through it.
- **The gate has not run in GitHub here:** Actions are off. Its tests pass locally (`node --test 'scripts/*.test.js'`).
- **CI as copied** still builds and tests the other platform's code beside the oil and gas code; it has not run in this repository.

### Next exact task

The owner's setup, `docs/SETUP.md`: move `petroleum-staging` into its own Supabase organization; the GitHub secrets and variable; `seed` made `main`; the deploy switched on and run; the accounts login and the first account in Supabase; the accounts Hyperdrive connection, whose ID Claude then adds to `wrangler.jsonc`; the Worker's secrets. Then the owner signs in at the new address.

## 2026-11-26 — The repository begins

- The copy: the other repository at its commit `6a4f371`, with its history, pushed as the side branch `seed` (step 1.1 of `docs/PETROLEUM_SPLIT_PLAN.md`, section 4.2).
- `9f3ccb9`: every workflow that deploys, loads data or sets up a connection switched off; Dependabot paused.
- The rules and the review: see `docs/HANDOFF.md`, "Latest merges".
- Replaced by this commit, and still in the history at `9f3ccb9`: the other platform's `docs/HANDOFF.md`, `docs/FEATURES.md` and `docs/CHANGELOG.md`, and its entries in `docs/DECISIONS.md`.
