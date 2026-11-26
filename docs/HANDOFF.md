# Current handoff

Where things stand, the latest merges and the next exact task. Kept short (`scripts/guard-docs.test.js`): when "Latest merges" grows past about twenty lines, the oldest move to `docs/CHANGELOG.md`, word for word. The tracker is `docs/FEATURES.md`.

## Status (2026-11-26, after F-316)

- **The approach (the owner, 2026-11-26):** copy it as it stands, connect it, review afterwards (`docs/DECISIONS.md`, last entry). The eight review sections wait until after the switch-over.
- **Live:** the Worker `petroleum` is deployed from `main` by the Deploy workflow, which is switched on; it applies the migrations to `petroleum-staging` and runs a smoke test. The owner signs in there, and the Team page lists the owner, its one member (2026-11-26). **Owner-only mode is not built** (step 3.2): sign-in with the second factor and membership are what the Worker checks, nothing refuses an account other than the owner's, and an admin can still add or activate a person.
- **Grain is removed** from the web app, the Worker, the domain package, the scripts and the browser tests, except the leftovers listed in `docs/FEATURES.md`, "Next", item 4.
- **One database:** `petroleum/supabase/` is the only migrations folder, for the project `petroleum-staging`.
- **The other repository** keeps the old map, its loaders and the AER fetch, into the same database, until the owner switches over. This Worker has no schedule.
- **Merging:** `main` has no branch protection; the owner merges by hand. CI (`check`) and the deploy are green on `main` at `062a071` (CI run 25, Deploy run 6). `Merge policy refresh` ran there for the first time and passed; it is the companion that withdraws automatic merging from open pull requests when the rules change, not the `Merge policy` check itself. **The `Merge policy` check is repaired on `main` but not yet seen working** (F-316, pull request #4): it was red on every pull request up to and including #4, because a pull request is judged by `main`'s copy of the workflow; the next pull request is the first the repaired copy judges. Until it has been seen to pass and to refuse (step 1.4), Claude also runs the evidence check (`node scripts/review-gate.js --base origin/main --head HEAD`) and gives the owner its result.
- **`AGENTS.md` is behind on one point:** it still says nothing is deployed and the deploy is switched off. Its correction is a governance change (`docs/FEATURES.md`, "Next", item 2).

## Latest merges

- `062a071` (2026-11-26), pull request #4, **F-316**: the `Merge policy` workflow no longer fetches `main` without credentials; it reads the base branch's tip from what its own checkout fetched, by its exact name, and stops if that is not a commit. Three tests added. Codex: design review, then seven final reviews, none approving (`docs/reviews/F-316.md`); the last left one small finding, F-316-R7-01 (no test holds the "must be a commit" check), which the owner accepted, a follow-up test owed. The owner merged by hand, knowing the evidence check does not pass a governance change whose final review did not approve. CI passed on its head `0bc01da`; `Merge policy` was red on it, as expected.
- `4116716` (2026-11-26), pull request #3: the handoff and the tracker after F-314, documents only: F-316 and F-317 added to the tracker, the handoff's earlier sections moved to `docs/CHANGELOG.md` word for word, two points of Codex's automatic review of the pull request taken up. CI passed on its head `1b9aefe`; the `Merge policy` check was red on it, as on every pull request (F-316).
- `d344123` (2026-11-26), pull request #2, **F-314**: Supabase's default access to new objects in `public` closed for its API roles; the browser tests follow the map home page. Codex: design review, then four final reviews, the fourth approving (`docs/reviews/F-314.md`). One gap carried to section A: the browser tests do not check the drawn map (F-317). After the deploy (run 45869339321), the owner's read-only hosted check: the three defaults of `postgres` in `public` now name `postgres` only, no API role; the defaults in `storage`, Supabase's own defaults, the `public` schema's own access, who may create in it and Supabase's function `rls_auto_enable()` are as before; no table, view or sequence in `public`. The owner signed in and opened Team: both work.
- `210497e` (2026-11-26), pull request #1, **F-313**: two files the rename left unformatted, formatted.
- Before `main` existed, on `seed`: `9f3ccb9` (the deploying workflows switched off, Dependabot paused); the rules and the review (`342c0cd`); the fixes for Codex's first review (`docs/reviews/F-313-1.md`); the strip and the one database (`d0e0d13`, `8d52f5f`, `b0d6752`, `8ef3d37`).

## Not verified yet

- **Codex has not re-reviewed the fixes of F-313's first review** (step 1.2, round 2); they wait for the in-depth review.
- **The `Merge policy` workflow has never completed here** (repaired by F-316, not yet run on a pull request since), so nothing after its formerly failing step has run in this repository: the owner's approval of a governance change by label and comment, the withdrawal of automatic merging, the check of the registers on `main`.
- **The runner's audit mode** has only been exercised against a throwaway repository with a stand-in for Codex.
- **Codex's rounds are run by the owner** in Codex's cloud environment from a prompt Claude builds with `run-review.js --dry-run`; the runner has not called Codex itself here.

## Next exact task

**F-318** (`docs/FEATURES.md`, "Changes" and "Next", item 3): the review loop made reliable, governance, first by the owner's word of 2026-11-26. The owner answered (the tracker has the answers); the plan is with Codex for its design review, and no rule changes before it. After it: item 2, the merge procedure recorded (the owner's answers are in the tracker), which is also the first pull request the repaired `Merge policy` check judges if F-318 is not; then F-316's owed test (F-316-R7-01) and step 1.4's two test pull requests. F-315 needs the owner's three answers before any code.

## How to run things

`AGENTS.md`, "Commands". Until step 2 renames the packages and makes the database folders one, the local database, the API's database tests and the browser tests run as `README.md` describes for the copied code.
