# Current handoff

Where things stand, the latest merges and the next exact task. Kept short (`scripts/guard-docs.test.js`): when "Latest merges" grows past about twenty lines, the oldest move to `docs/CHANGELOG.md`, word for word. The tracker is `docs/FEATURES.md`.

## Status (2026-11-26, evening)

- **The approach changed (the owner, 2026-11-26):** copy it as it stands, connect it, review afterwards (`docs/DECISIONS.md`, last entry). The review loop on `seed` is stopped; its findings wait in `docs/reviews/F-313-1.md`.
- **Grain is removed** from the web app (sign-in, the map at `/`, Team), the Worker (health, readiness, sign-in, `/me`, members, Ask, `/petroleum`), the domain package, the scripts and the browser tests. Left for later: grain's drawing inside the shared map component, and six domain modules the place lookup still imports.
- **One database:** `petroleum/supabase/` is the only migrations folder; the accounts schema is six new migrations after the oil and gas ones, for the existing project `petroleum-staging`.
- **The Worker** is named `petroleum` (`apps/api/wrangler.jsonc`), signs people in through `petroleum-staging`, reaches the data through the existing oil and gas Hyperdrive connection, and has no schedule. Its accounts connection waits for the owner.
- **Not yet live:** nothing is deployed. The deploy is written (`.github/workflows-off/deploy.yml`) and waits for the owner to switch it on; the owner's setup steps are below.
- **The other repository** keeps the old map, its loaders and the AER fetch, into the same database, until the owner switches over.
- **The merge gate** is strict; the owner may set it to light (`PROCESS` in `scripts/review-gate.js`).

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

The owner's setup, `docs/SETUP.md`: move `petroleum-staging` into its own Supabase organization; the GitHub secrets and variable; `seed` made `main`; the deploy switched on and run; the accounts login and the first account in Supabase; the accounts Hyperdrive connection, whose ID Claude then adds to `wrangler.jsonc`; the Worker's secrets. Then the owner signs in at the new address.

## How to run things

`AGENTS.md`, "Commands". Until step 2 renames the packages and makes the database folders one, the local database, the API's database tests and the browser tests run as `README.md` describes for the copied code.
