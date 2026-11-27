# Changelog

Where the older lines of `docs/HANDOFF.md` and the finished rows of `docs/FEATURES.md` go, word for word, newest first, so that those two stay short. What happened before the copy is in the history that came with it (`git log`), in `docs/FEATURES_OIL_GAS.md` and in the other repository.

## 2026-11-27 — From `docs/FEATURES.md`, "Changes (strict review)", the rows of F-323 and F-323-2, moved after F-323-2 (word for word)

| ID | What | Status |
|---|---|---|
| F-323 | **High priority (the owner, 2026-11-26).** A migration and a load never overlap in the shared database: one lock in the database that every new migration takes itself (the evidence check refuses one without it), a deploy that refuses a pending migration unless the owner's variable `PETROLEUM_LOADS` says every loader takes it (`locked`), and a pull request with a migration held for the owner's approval (`docs/AI_WORKFLOW.md` §11.6; `docs/DECISIONS.md`, 2026-11-27). From F-319-2-D3-01 and F-319-2-R6-01. Governance | Done here: pull request #16, `41f2470`, 2026-11-27 (`docs/reviews/F-323.md`: one design review, the full review, one verification; 186,133 Codex tokens); Deploy run 16 passed. **The owner's part:** the other repository's loaders given the lock, there, from the brief in F-323-2's pull request; then `PETROLEUM_LOADS` set to `locked`. Until then no migration is applied here. The row as first written is in `docs/CHANGELOG.md` |
| F-323-2 | The loaders of this repository take the lock: all eleven open each write through `beginLoad`, and their workflows, kept off, hand each write the fingerprint of the applied migrations, which a load compares under the lock (F-323-D1-03, F-323-R1-03); the two loaders that write twice are stated as two loads (F-323-D1-04); the transaction check reads SQL as PostgreSQL does (F-323-R2-01, -02). Governance (the loader workflows) | Under way: `docs/reviews/F-323-2.md` (one design review, the full review, one verification; 263,778 Codex tokens); waits for the owner's approval |

## 2026-11-27 — From `docs/FEATURES.md`, "Changes (strict review)", the row of F-323 as first written, moved with F-323 (word for word)

| ID | What | Status |
|---|---|---|
| F-323 | **High priority (the owner, 2026-11-26).** A migration and a load never overlap in the shared database: until the switch-over the other repository loads into it on its schedules, and a merge here applies its migrations at once, with nothing between them (the plan, section 3.5). To build: the rule of `docs/AI_WORKFLOW.md` §11.6 enforced (a pull request with a migration cannot merge automatically), and a safeguard both sides respect, so that the deploy waits for or refuses to run beside a load, and a load beside a deploy. Open question for the owner: whether the switch-over (item 8) comes first, which removes the second loader. From F-319-2-D3-01. Governance (the deploy workflow, the gate) | To do. Until then the owner merges every pull request with a migration by hand, when no load is running in the other repository |

## 2026-11-27 — From `docs/FEATURES.md`, "Changes (strict review)", the rows of F-319 and F-324, moved with F-327 (word for word)

| ID | What | Status |
|---|---|---|
| F-319 | The rules brought in line with 2026-11-26 ("Next", item 2): the deploy is on; `main` protected and automatic merging allowed (the owner, a paid GitHub plan); where the work is done. `docs/DECISIONS.md`, `docs/AI_WORKFLOW.md`, `AGENTS.md`, the `codex-review` skill. Documents only; nothing enforced changes. Governance | Done as **F-319-2**: pull request #11, `8075c71`, 2026-11-26, merged by the owner with the ruleset off after two design and six final reviews (`docs/reviews/F-319-2.md`); the one finding left open, F-319-2-R6-01, is F-323's. F-319 itself (pull request #10) stopped after five final reviews and was closed unmerged, keeping its register |
| F-324 | **First of all (the owner, 2026-11-26).** A review loop that ends: one full review per pull request, then checks of the fixes only; only serious findings block; what is already on `main` never blocks; a hard stop at three rounds that decides. The problem, its nine causes, the rules, the files, the tests and how it merges are in `docs/REVIEW_LOOP_FIX_PLAN.md`. Governance | Done: pull request #12, `fcc2e0a`, 2026-11-26; `docs/reviews/F-324.md` (one design review, the full review, one verification; round 2 approved; about 240,000 Codex tokens). Two changes the owner chose after the design review (`docs/DECISIONS.md`, "A review loop that ends"). The owner merged it with the ruleset off, once. Deferred: F-325, F-326 |

## 2026-11-26 — From `docs/HANDOFF.md`, "Latest merges", moved with F-324 (word for word)

- `fefd754` (2026-11-26), pull request #6: the handoff and the tracker after F-318, documents only; where the work is done recorded. `check` and `Merge policy` passed on its head `a30eb0f`; Codex's automatic review of the pull request found nothing. The owner merged it by hand, squashed.
- `7db3a39` (2026-11-26), pull request #5, **F-318**: the rules of the review loop. A final review of a high-risk or governance change passes with only small (P3) findings left, each settled in the register; the final review's issue count must match its rows whatever the verdict; the pull request's own register is left out of what Codex reviews; after the last review only that register and the carried record may change. Codex: design review (four findings, fixed), then one final review, approving, with two small findings accepted and owed in F-318-2: F-318-R1-01 (the issue count read loosely) and F-318-R1-02 (one line of the guide still says a final review must approve) (`docs/reviews/F-318.md`). The owner merged by hand: the `Merge policy` check on it ran `main`'s copy, the rule as it was, and was red.
- `4116716` (2026-11-26), pull request #3: the handoff and the tracker after F-314, documents only: F-316 and F-317 added to the tracker, the handoff's earlier sections moved to `docs/CHANGELOG.md` word for word, two points of Codex's automatic review of the pull request taken up. CI passed on its head `1b9aefe`; the `Merge policy` check was red on it, as on every pull request (F-316).
- `d344123` (2026-11-26), pull request #2, **F-314**: Supabase's default access to new objects in `public` closed for its API roles; the browser tests follow the map home page. Codex: design review, then four final reviews, the fourth approving (`docs/reviews/F-314.md`). One gap carried to section A: the browser tests do not check the drawn map (F-317). After the deploy (run 45869339321), the owner's read-only hosted check: the three defaults of `postgres` in `public` now name `postgres` only, no API role; the defaults in `storage`, Supabase's own defaults, the `public` schema's own access, who may create in it and Supabase's function `rls_auto_enable()` are as before; no table, view or sequence in `public`. The owner signed in and opened Team: both work.

## 2026-11-26 — From `docs/FEATURES.md`, "Next", item 2, moved with F-324 (word for word)

2. **The merge procedure, recorded: F-319** (the table above), which also corrects `AGENTS.md`. What follows is the record of how the question stood (governance; from F-314-D1-01): `main` has no branch protection (GitHub does not enforce it on a private repository on the free plan); Codex's final review and green CI are the safeguard, and the owner merges by hand. A dated entry in `docs/DECISIONS.md` and the matching lines of `docs/AI_WORKFLOW.md`. **F-316**'s fix is merged (above); its owed test is its own pull request, right after (the owner, 2026-11-26). The owner's answers of 2026-11-26: no paid GitHub plan for now; a merge by the owner without Codex's approval stays an exception each time, with its reason written in the register, never a standing rule. **Changed by the owner later on 2026-11-26:** a paid plan (GitHub Pro) taken, `main` protected and automatic merging allowed, by the steps of `docs/AI_WORKFLOW.md` §11.9 (`docs/HANDOFF.md`, Status); so this item now records that procedure, not merging by hand, and the question of a paid plan below is answered. Also to settle here: `AGENTS.md` still says nothing is deployed and every deploying workflow is off, which stopped being true on 2026-11-26; and whether a paid GitHub plan, which allows branch protection on a private repository, is wanted (the owner's decision; price to be checked).
   - **Moved to F-321 (the owner, 2026-11-26), as first asked:** `/start` (`.claude/commands/start.md`) first fetches from GitHub and works from the latest `origin/main`, and stops and says so if the fetch fails; a session on the owner's computer starts from what its folder last held, and nothing in the repository tells it to fetch (nor did the other repository's `/start`; there it was Claude's habit).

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
