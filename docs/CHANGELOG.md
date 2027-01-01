# Changelog

Where the older lines of `docs/HANDOFF.md` and the finished rows of `docs/FEATURES.md` go, word for word, newest first, so that those two stay short. What happened before the copy is in the history that came with it (`git log`), in `docs/FEATURES_OIL_GAS.md` and in the other repository.

## 2026-12-31 — From `docs/items/F-558.md`, moved with F-558-7 (word for word), to keep the item under its size

| **Against us:** a button in a hover pop-up | Carbon: none in a tooltip |

## 2026-12-31 — From `docs/items/F-558.md`, moved with F-558-5 (word for word), to keep the item under its size

2. Overview: F-558-1 to -3, live; -4, a chain at every line: "good to have the sources" (the owner, 2026-12-31).

## 2026-12-09 — From `AGENTS.md`, moved with F-537 (word for word), to keep it under its size

The copy of the other platform's repository was taken at its commit `6a4f371`.

## 2026-12-09 — From `AGENTS.md`, moved with F-533 (word for word), to keep it under its size

IDs continue the copied numbering: `F-313` is the split itself, new items start at `F-314`.

## 2026-12-09 — From `docs/items/F-523.md`, moved with F-523-2 (word for word), to keep the item under its size

**Built (F-523-1):** `packages/domain/src/waterflood.ts` and its tests on made-up records: the contract (rows, each well's expected months as producer or injector, the first month of injection, excluded months, interventions), refused whole when broken; group and well totals and cumulatives in exact thousandths, a total marked complete only when every expected well is known; water cut, WOR, GOR and the surface ratio, null for an unknown term or a zero divisor. And `waterfloodDecline.ts`: the fixed group and the wells reported apart, exponential and hyperbolic fits of each month's average rate on 12, 24 and 36 months, baselines integrated over each month, oil above them (low, central, high) over summed months only, the lag, a descriptive correlation, and oil per m3 injected only when every injector is known.

## 2026-12-07 — From `docs/items/F-456.md`, moved with F-495 (word for word), to keep the item under its size

**Data (the owner, 2026-12-04).** "I agree with what you said about data, we will use that route": made-up records for building and tests (a stand-in server answering in the contract's shape); real data in the deployed app, seen by the owner alone while owner-only holds, each layer marked "under review" until its section's audit is signed off; each layer's date and warnings shown.

## 2026-12-07 — From `docs/items/F-456.md`, moved with F-491 (word for word), to keep the item under its size

**F-456-14 (in part):** the workspace tabs and Save (F3), in this page only (G5): each tab keeps its own layers, filters and pick; New workspace has Wells on only, as the board; a close hands over to the tab before; the dot marks a changed layer or filter, never a pick. Save turns to "Saved" until the next change; the page's first Save says it is kept in this page only, until B-4; no warning on a close or a reload (the owner, 2026-12-05). Nothing stored or sent. All workspaces and renaming are not built.

## 2026-12-07 — From `docs/items/F-456.md`, moved with F-490 (word for word), to keep the item under its size

**The order of the pull requests.**

1. F-455-2 (governance): the evidence check of a screen extended to `apps/console`, this record's form with it. Merges first, with the owner's approval.
2. The written contract of the Worker's routes the workspace reads (F-370's rule), reviewed: `docs/contracts/map-workspace.md` (F-456-3), with what the board shows that no route answers (G1 to G6) and the owner's questions on them.
3. The app itself (high risk, a design review first): its build, sign-in, its calls to the Worker, and the tokens from "The palette" with their colour tests. In three pull requests: F-456-4 the app and its frame; F-456-5 the wells; F-456-6 the rest; each layer's made-up records with the one that draws it.
4. The workspace's pieces, each a pull request naming this record, `(in part)`; the last `(finishes the screen)`, after the owner says the built screen matches the mock-up (a line `- Matches the mock-up: <the commit compared> (the owner, YYYY-MM-DD)` in the part above).

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-14 (word for word), to keep the item under its size

**F-456-13 (in part):** Show where I am (F6) works (the owner, 2026-12-05: "keep Show where I am on", the answer to F-456-4-R1-02's question): Mapbox loads the map around the person, as for any move. A click asks the browser for the position once, coarse and at most a minute old; the map flies there at zoom 11 at least, never further out, in the widest part of the map the open panels leave free, the layer's editor included; the note says it, or that the browser did not share the position, could not find it, or cannot share it. The position is used for that move only: not kept, not stored, not sent to the Worker. While the map is not ready the button is off; a second click while the browser has not answered asks nothing; an answer after sign-out moves nothing. No mark is drawn where the person is: the board draws none. On real data the view after the move reaches the Worker: F-467.

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-13 (word for word), to keep the item under its size

**F-456-11 (in part):** the Land sales layer (F13), on made-up records in the routes' shape: its row in Layers after Wells (a square of the parcels' faint fill and dark edge, the newest sale's date and the load's, its switch, More for Land sales, none built yet), off at start, dark grey when on (the owner, 2026-12-05); far out a dot per parcel, asked for once and kept; from zoom 9 the outlines of the view, filled faintly, each piece and hole drawn; under the pipelines and the wells; its legend entry "A parcel offered" with its date. A click on a parcel, where no well or pipeline is over it, opens the shared place saying the parcel's panel is coming soon, with its contract number, its sale's date, its load's date and, for a parcel placed by its land, the warning that says so (the owner, 2026-12-05). A keyboard way to open a parcel waits for that panel (F-464).

**F-456-12 (in part):** the Township grid (F14) on a made-up lattice (W0): last in Layers, on at start, "Alberta Township System" for a date; dashed lines under every layer, each edge once; the Worker's levels by zoom, none below 7; the legend names the level drawn. No labels, no click, as on the board.

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-11 (word for word), to keep the item under its size

**F-456-10 (in part):** the Pipelines layer (F12), on made-up records in the route's shape: its row in Layers (a line in the layer's colour, its date, its switch, More for Pipelines with the board's items, none built yet), off at start, orange-red when on (the owner, 2026-12-05); the lines by square at the Worker's four levels, under the wells, each part drawn apart; its legend entry "A licensed pipeline" with its date. The squares of one view come from one load. A click on a line, where no well is under it, opens the well's panel's place saying the segment's panel is coming soon (the owner, 2026-12-05: drawn next, on a canvas first); nothing is asked of the segment route. A keyboard way to open a segment waits for that panel (F-464).

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-10 (word for word), to keep the item under its size

**F-456-9 (in part):** the search in the top bar (F8), on made-up records: wells by UWI, licence or well name, and operators by name, over the whole Wells layer the page holds; at most 8 wells and 5 operators listed, with the totals; the layer's dates under the list. A well opens its panel and the map flies to it; an operator sets the layer's operator filter to it, the other filters kept, and switches the layer on. A found well the map cannot draw says why (no map, the layer off, a filter). The query never leaves the page. Place names are not searched, so the field says "wells, licences, operators", not the board's "places". Off on a source without the whole layer: a search on real data waits for B-3.

**F-456-8 (in part):** the well's panel (F17), made up, opened from a mark or a UWI, kept until closed: Overview with its answer's dates; Production, months not read, unknown or not reported never drawn or counted; Zoom to well. Not built: Open the record, a licence's legs. F-462 follows.

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-9 (word for word), to keep the item under its size

**F-456-7 (in part):** the Wells layer's table under the map, as the board draws it, on made-up records: the layer's rows, All (the whole layer, offered only by a source that holds it all: the made-up records) or In view (the map's answer), search over UWI, licence, well name and operator, at most 1,000 rows drawn with the full count said; columns Well, Status, Operator, Licence, Spud date, Total depth and the newest month's oil with "Preliminary" (left out on a source without it, gap G1). It follows the layer's filters and lists nothing while the layer is off; it carries the file and load dates and the made-up label. A zero oil is written 0, an unknown "—". "Download the rows" is an export, not built, and not drawn. The map now follows its own box, so opening the table asks again for the view; the editor offers the whole layer's operators. The well's panel follows.

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-7 (word for word), to keep the item under its size

**F-456-6 (in part):** the Wells layer's filters by spud date, status and operator (the owner, 2026-12-05: "Filters only"), in "Edit the layer" from the row's menu, as the board draws them; the map, the legend's counts, the oil total and the operators follow them, counted over the wells received for the view, never asked of the server. Kept in the page's memory only. The years offered run from this year to 1900 (the board's fixed fifteen would leave out older wells); at phone width the editor takes the panel's place. The table and the well's panel follow.

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-6 (word for word), to keep the item under its size

**The seven status colours (the owner, 2026-12-05, "Approve version 1796435451-7dc5").** A board of its own on the same canvas, "Well statuses, seven colours (made-up records)", frozen at `docs/design/console/well-statuses-1796435451-7dc5.dc.html`: each of the Worker's seven statuses with its colour, its mark (an open ring for licensed, not drilled; struck through for abandoned; a filled dot for the rest, each in a white ring inside a thin black edge) and its tag. The workspace's board (`project/Rail.dc.html`) is the same file in that version (SHA-256 as frozen); a later canvas version (1796435546-5415) changed only the canvas tool's own files. Approved as drawn, so the closest pair for a green-blind reader (producing and suspended) and drilling in light cyan stay as they are. The owner gave the "build it" for this version on 2026-12-05, and chose for F-456-5 the wells' points, their row in Layers and the legend with its counts; the filters, the table and the well's panel follow in pull requests of their own.

**F-456-5 (in part):** the made-up wells on the map in the seven marks, the Wells row in Layers, the legend and its counts; the map's zero height fixed.

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-5 (word for word), to keep the item under its size

**Approved again** (the owner, 2026-12-04, "Approve version 1796422605-a18d"): the canvas had moved on from version 1796420467-7053, first approved; and "Build it from version 1796422605-a18d". A later canvas version (1796424089-705a) changed only the canvas tool's own files, the board's file the same (SHA-256). The board is frozen at `docs/design/console/map-workspace-1796422605-a18d.dc.html` (F-456-2), and the build reads it there, not the canvas.

**The owner's answers on the app (2026-12-05; F-456-4's design review):** (1) "Yes": the real app's sign-in at `/` until a sign-in screen is drawn; (2) "Yes as long as we can re-route it to the original domain once the data is passed through": at `/console/` now, later built at `/` in place of the old app; (3) "Yes": the seven status colours approved on the canvas before F-456-5; (4) "Yes": three pull requests.

**The order of the data (the owner, 2026-12-04):** "demo data on the web first, checked, then real data layer by layer". So the console is deployed first with every layer on made-up records, and the owner checks it there; then each layer is switched to its real route by a pull request of its own, after the owner has checked the one before. The contract, section 1, holds the order of the layers.

**The owner's answers** to the five questions on the gaps and the demo (2026-12-05): `docs/contracts/map-workspace.md`, section 6. The features they lead to: `docs/FRONT_END_FEATURES.md` (F-460).

## 2026-12-05 — From `docs/items/F-456.md`, moved with F-456-4 (word for word), to keep the item under its size

**What the board holds** (as approved): the side menu folded to icons, opening on a short hover; one top bar with the workspace tabs, the search and Save; map tools floating at the bottom; zoom at the bottom right, under the well's panel; layers as rows with a switch and a menu opening to the right (edit, rename, zoom, view the data, duplicate, remove), "Add a layer", each layer with its own filters and colour.

## 2026-12-02 — From `docs/HANDOFF.md`, "Status", moved with F-368 (word for word): the line on merging

- **Merging (the owner, 2026-11-26, later the same day):** the owner took a paid GitHub plan (GitHub Pro) and reports the steps of `docs/AI_WORKFLOW.md` §11.9 done, as adapted to a `main` that already exists: squash merging only; a ruleset protecting `main` (no deletion, a pull request required, `check` and `Merge policy` required from GitHub Actions and up to date, no force pushes, nobody bypassing); the two approval labels; automatic merging allowed. Claude cannot see these settings. Seen so far: GitHub accepts a request for automatic merging (it refused #6's only because its checks were already green), and **the `Merge policy` check passed for the first time**, on pull request #6. Seen since: pull request #7 merged by GitHub by itself. Not yet seen: `main` refusing a merge with a check red or missing. The owner's approval of a governance change by comment and label was seen on pull request #14. From now on Claude turns automatic merging on when it opens a pull request, once the evidence check passes locally. Claude read GitHub's rules for `main` on 2026-11-26: `check` and `Merge policy` are required. The rules documents are brought in line by F-319-2. CI (`check`) and the deploy were green on `main` at `7db3a39` (CI run 32, Deploy run 7).

## 2026-12-02 — From `docs/HANDOFF.md`, moved with F-371-3 (word for word): the last four lines of "Latest merges", a list the handoff no longer keeps. The 32 rows of the tracker's table "Changes (strict review)" became the files of `docs/items/`, each row's two cells word for word

- `ac6f479` (2026-12-02), pull request #91, **F-371-1**: the owner's approval only for what enforces; every other document under `docs/` or at the top is normal, but the records and the history; the rules documents, `AGENTS.md` and `.claude/` stay the owner's (narrowed by Codex). Governance, three rounds. Deferred: F-381 to F-383.
- `9664302` (2026-12-02), pull request #90, **F-378**: an ST37 kelly bushing or ground elevation of 0 is stored as not given. High (a loader). Each ST37 set takes it when next loaded. R1-01 carried under section F.
- `10d1164` (2026-12-02), pull request #89: the records after #84 to #87. Documents only.
- `ca21bbc` (2026-12-02), pull request #88, **F-365-3**: the land holdings loader refuses a shape it cannot read, and a short read. High (a loader).

## 2026-12-02 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-371-2 (word for word): the two oldest lines of "Latest merges"; the tracker's row of step 1.1b (done)

- `bc00ec6` (2026-12-02), pull request #87, **F-369**: Claude reads the hosted database only through the read-only connector `SupabaseRead`. The old full-access connector removed by the owner. Five rounds. **The first approval by the label alone.** Deploy passed.
- `8394d93` (2026-12-02), pull request #86: the records after #82 to #84. Documents only.

| 1.1b | Second commit: the rules and the review (`AGENTS.md`, `/start`, the strict process and its four tiers, the audit mode and registers, the unlock check, these fresh documents, the decisions cut to oil and gas) | Done (`342c0cd`) |

## 2026-12-02 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-371-1 (word for word): the two oldest lines of "Latest merges"; the tracker's rows of F-365, F-337 and F-369 (done)

- `2a1764b` (2026-12-02), pull request #84, **F-370**: the owner's answers written into the specification (`docs/SPECIFICATION.md`).
- `f9649a9` (2026-12-02), pull request #85, **F-365-2**: the AER's ST37 wells refuse a record they cannot read (bottom holes, surface holes, paths, strings), named by layer, position and reason; any refusal loads nothing; the Duvernay picker refuses a string in its pools without a readable licence (the owner, 2026-12-02). Today's file: 0 refused.

| F-365 | **Loaders passing over unreadable lines.** High, sections B and C | Done: #82, #85, F-365-3; row in `docs/CHANGELOG.md` |
| F-337 | **Approval by the label alone.** Governance | Done: #83; its trial seen marked. The row: `docs/CHANGELOG.md` |
| F-369 | Claude reads the hosted database through the read-only connector `SupabaseRead` only. Governance | Done: pull request #87; the switch-over seen in a session (`docs/HANDOFF.md`). The row: `docs/CHANGELOG.md` |

## 2026-12-02 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with the records after F-369 (word for word): the two oldest lines of "Latest merges"; a line of "Not verified yet" on the approval by comment and label, replaced by F-337; the tracker's row of F-369 (done)

- `502da0c` (2026-12-02), pull request #82, **F-365-1**: the AER's ST103 field and pool list refuses a line it cannot read (cells differing from the header, no field, half a pool, a name over 60 characters, a name given two ways), named by line number; any refused line loads nothing; a marked UTF-8 file read as UTF-8. Today's file: 0 refused.
- `66202fe` (2026-12-02), pull request #83, **F-337**: the owner approves a governance pull request with the `owner-approved-merge` label alone, added after its last commit; no `approve-merge` comment. Governance.

- **Seen on pull request #14:** the `Merge policy` passing under F-324's rules for a pull request with a register, after the owner's approval by comment and label. **Not yet seen:** automatic merging switched on from a cloud session for a governance pull request (GitHub's tool there refuses while `Merge policy` is red, and again once everything is green; F-320).

| F-369 | **Database reads without a prompt** (the owner, 2026-12-01): Claude reads the hosted database through a way the database itself keeps read-only, so it can be allowed without asking; writes stay migrations and loads (rule 13). Open for the design: the Supabase connector's read-only mode or a read-only role, and where its secret is kept. Governance; high (the database) | Under way: the plan and Codex's design review |

## 2026-12-02 — From `docs/FEATURES.md`, moved with F-365-3 (word for word): the row of F-365, done

| F-365 | **Other loaders that pass over a line they cannot read with only a count** (seen with F-363, 2026-12-01): the ST103 fields and pools list, the ST37 wells and the land holdings shapes each print "skipped as unreadable" and load the rest (`scripts/load-st37.js`, `scripts/load-land.js`). Under the standing rule of 2026-12-01 a line that cannot be read refuses the load, or, where the owner has chosen it (as for F-363), refuses only when what it holds is used. Find what each skips today, then bring each under the rule, one pull request each. High (loaders), sections B and C | ST103 done (#82, `502da0c`); ST37 wells in F-365-2; land holdings to do |

## 2026-12-02 — From `docs/HANDOFF.md`, moved with F-365-3 (word for word): the two oldest lines of "Latest merges"

- `ffd08a5` (2026-12-02), pull request #81, **F-370**: the product specification from the owner's answers of 2026-12-01 (`docs/SPECIFICATION.md`); its section 9 adds that remote layers wait for their own governance change.
- `c823c94` (2026-12-02), pull request #80, **F-364**: a land sale parcel on an uneven township section is drawn from the grid's own legal subdivisions, counted first; a section whose subdivisions do not match the count refuses a parcel on it; a section of sixteen even subdivisions stays placed by its corners, exact to 25 m (the owner, 2026-12-02).

## 2026-12-02 — From `docs/HANDOFF.md`, moved with the records after F-337 (word for word): the first line of "Not verified yet" (the ruleset, switched back on the same day)

- **The ruleset on `main` was found off** (2026-12-02, F-320's plan): from a cloud session GitHub said `main` was not protected; the owner confirmed it was not Active and switched it back on the same day. Since then this session reads its rules: no deletion, no force push, a pull request, `check` and `Merge policy` from GitHub Actions, up to date. Every merged pull request #13 to #77 had both checks passed on its head. When it went off is not known.

## 2026-12-02 — From `docs/FEATURES.md`, moved with F-365-2 (word for word): the row of F-337, merged

| F-337 | **Approval by the label alone** (the owner, 2026-11-27): a governance pull request merges once the owner adds `owner-approved-merge` after its last commit, with no `approve-merge <commit>` comment. The Merge policy must still tie the approval to the exact commit: the label's own "labeled" event in GitHub's timeline, by the owner, after the commit was first seen; a push removes it as today. Governance (`scripts/review-approval.js`, the Merge policy, `docs/AI_WORKFLOW.md`, `AGENTS.md`). **The owner, 2026-12-02:** the label alone, from github.com or GitHub Mobile | Reviewed (#83); waits for the owner. Then F-337-D1-02's trial |

## 2026-12-02 — From `docs/HANDOFF.md`, moved with F-365-2 (word for word): the two oldest lines of "Latest merges"

- `a6bf57f` (2026-12-02), pull request #79, **F-320**: one way for Claude to ask for a merge, `scripts/review-auto-merge.js`, which only switches automatic merging on, never merges at once, and in a cloud session checks everything and stops so the owner merges; the merge guard refuses anything else. Governance.
- `50fdbfe` (2026-12-01), pull request #77, **F-368**: the project way of working recorded (`docs/PROJECT_SETUP.md`, the project instructions); the handoff's next task; #75 and #76 recorded. Documents only.

## 2026-12-02 — From `docs/FEATURES.md`, moved with F-365-1 (word for word): the done rows of F-320 and F-364, each already a pointer

| F-320 | How Claude asks for a merge, made one operation that can only switch automatic merging on. Governance | Done: pull request #79, `a6bf57f`. The row: `docs/CHANGELOG.md` |
| F-364 | Parcels on an uneven section placed from the grid's own legal subdivisions, counted first. High, section C | Done: pull request #80. The row: `docs/CHANGELOG.md` |

## 2026-12-02 — From `docs/HANDOFF.md`, moved with F-365-1 (word for word): the two oldest lines of "Latest merges"

- `5b1146e` (2026-12-01), pull request #76: the tracker's F-368 to F-371 (parallel work in a project, database reads without a prompt, the front end started, the three cuts). Documents only.
- `c80bb66` (2026-12-01), pull request #75: the handoff and tracker after #74. Documents only.

## 2026-12-02 — From `docs/FEATURES.md`, moved with F-365-1 (word for word): the tracker's row of F-320 (its status brought to Done)

| F-320 | How Claude asks for a merge, made one operation that can only switch automatic merging on and never merges at once, in a terminal and in a cloud session alike; the merge guard taught to refuse anything else. Governance (a rules file), with tests. The full row: `docs/CHANGELOG.md` | Done: pull request #79, `a6bf57f` |

## 2026-12-02 — From `docs/FEATURES.md`, moved with F-364 (word for word): the tracker's row of F-364 (its status brought to Done)

| F-364 | **Parcels on a fragment of a section drawn stretched** (found with F-363, 2026-12-01): the grid answers some sections as a fragment (746 of 116,045 in the Duvernay area are under 1.5 km², a full section about 2.6), and the loader places a parcel's legal subdivisions by stretching them over the fragment's four extreme points, so its shape is wrong. 185 parcels on show touch one; 184 of them are already marked inexact. Read the grid's own quarter-section and legal subdivision outlines (its layers 19 and 20) instead of working them out from four corners, or mark every parcel on a fragment inexact. High (a loader), section C | Done |

## 2026-12-02 — From `docs/FEATURES.md`, moved with F-320 (word for word): the rows of steps 1.3 and 3.1, both done (each keeps one line there)

| Step | What | Status |
|---|---|---|
| 1.3 | The owner protects `main` first, then makes `seed` the main branch, turns Actions on, registers the checks and allows automatic merging (`docs/AI_WORKFLOW.md` §11.9, eight numbered steps) | Done by the owner on 2026-11-26, as adapted to a `main` that already existed (F-319-2; `docs/DECISIONS.md`, the entry "`main` protected, automatic merging, the deploy on, and where the work is done") |
| 3.1 | The owner sets up the home: `petroleum-staging` moved into its own organization, the deploy token, the accounts connection, the keys | Done by the owner, 2026-11-26, as far as the repository and the site show: `main` exists, the deploy is on and green at `d344123`, the owner signs in and the Team page lists the owner. The owner, 2026-11-27: the project is in its own Supabase organization, `petroleum`. Not checked by Claude: that move and the Worker's own keys (`docs/SETUP.md`, parts 1 and 5) |

## 2026-12-02 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-320 (word for word): the oldest line of "Latest merges"; the tracker's "Next", item 1 (done); the last sentence of "Waiting for the owner", item 1 (settled: the owner found the ruleset off on 2026-12-02 and switched it on)

- `90a446d` (2026-12-01), pull request #74, **F-359**: the gas archive's table is read from whole tags, so a tag's name inside a quoted attribute no longer cuts it; the archive is refused unless its header is exact (the owner, 2026-12-01), a cell holds anything but plain text, a year appears twice, or the archive is hidden or inside what hides it; the province's page reads as before (393 months). One design review (22,127 tokens), the full review (76,208) and two verifications (33,650 and 34,103), round 3 of 3; R3-01 deferred to F-367, D1-03 to F-366 (`docs/reviews/F-359.md`). Deploy run 74 passed.

1. **Items 1 and 2 (F-314; the merge procedure, as F-319-2): done.** Their lines: `docs/CHANGELOG.md`.

**The ruleset on `main`:** the owner's word that it is Active again after the merge of #12 (Claude cannot see it).

## 2026-12-01 — From `docs/HANDOFF.md`, moved with F-368 (word for word): the second paragraph of "Next exact task"; the oldest line of "Latest merges"

- `8ee0639` (2026-12-01), pull request #72, **F-363**: a township section the grid answers in pieces, with land cut out or enclosing no area is kept as not read, never drawn; a land sales load with a parcel on one, or a parcel any part of which encloses no area once placed and rounded, refuses itself (exit 2) and the last good load stays; anything else the grid answers that cannot be keyed refuses the grid step. Checked against the real grid in the session (nothing in Git): 22 sections in pieces and 2 enclosing no area kept as not read; the 1,101 sale files run through the new step locally give the same 68,290 parcels, no refusal. One design review (37,194 tokens), the full review (68,302) and one verification (41,546), round 2 of 3 (`docs/reviews/F-363.md`). Deploy run 72 passed.

**F-351-2** and **F-356** are done (pull requests #58 and #59). **F-333 is done** (pull request #61). **F-333-4 is done** (pull request #62). **F-360, F-361 and F-333-2 are done** (pull requests #63 to #65). **F-333-5 is done** (pull request #66); frac run 2 passed and was reconciled. **F-333-3 is done** (pull request #67; the first scheduled frac run is 2026-12-20). **F-334 and F-334-2 are done** (pull requests #69 and #70); land sales run 1 passed and was reconciled; the owner looks at the map. The first scheduled price run (2026-12-01, 15:30 UTC) never started, so the owner ran one by hand (run 5); the next is the 16th, checked at `/start`. **F-363 is done** (pull request #72); F-358 closed with nothing to build. **F-359 is done** (pull request #74). Next (the owner, 2026-12-01): **F-320** (automatic merging from a cloud session), then **F-336** with **F-369** (reads without a prompt), then **F-368** (parallel work); the specification of **F-370** with the owner alongside. F-364 to F-367 after.

## 2026-12-01 — From `docs/FEATURES.md`, moved with F-368 to F-370 (word for word): the tracker's rows of F-314, F-319, F-332 to F-332-5 (with F-349 to F-355), F-333-3, F-334-2, F-359 and F-363, all done; and two done lines of F-329 ("Next", item 8; "Waiting for the owner", item 5)

| F-314 | Supabase's default access to new objects in `public` closed; browser tests up to the map | Done: pull request #2, `d344123`. Full row: `docs/CHANGELOG.md` |
| F-319 | The rules brought in line with 2026-11-26. Governance | Done as F-319-2: pull request #11, `8075c71`. Full row: `docs/CHANGELOG.md` |
| F-332 to F-332-5, F-349, F-350, F-352 to F-355 | The price loader fixed and its workflow on, by hand only: every version kept, a kept price marked, each price read exactly, on the tested setup, names in any case, six misfiled prices withdrawn, a price with anything inside refused. Governance; high, section F | Done: pull requests #41 to #50, #52, #53 and #55, 2026-11-30. Price run 3 passed and was reconciled; run 4 passed and was reconciled. The rows: `docs/CHANGELOG.md` |
| F-333-3 | The frac workflow's monthly schedule, the 20th at 06:10 UTC. Governance | Done: pull request #67, `0a294b8`. The row: `docs/CHANGELOG.md` |
| F-334-2 | The land sales workflow switched on, by hand only; a load never loses a sale, parcel or result on show. Governance | Done: pull request #70, `8552386`. Land sales run 1 passed and was reconciled (`docs/HANDOFF.md`) |
| F-359 | The gas archive's table read from whole tags; its header exact, its cells plain, each year once. High, section F | Done: pull request #74, `90a446d`. The row: `docs/CHANGELOG.md` |
| F-363 | A township section not read is kept as not read; a parcel on one refuses the land sales load. High, section C | Done: pull request #72, `8ee0639`. The row: `docs/CHANGELOG.md` |

8. **The switch-over: F-329**: done (its row: `docs/CHANGELOG.md`).
5. **The switch-over day (F-329): done by the owner on 2026-11-27** (all four steps, and the answer on the Supabase organization). The detail: `docs/CHANGELOG.md`.

## 2026-12-01 — From `docs/FEATURES.md`, moved after F-359 (word for word): the tracker's row of F-359 (its status brought to Done)

| F-359 | **The gas archive's table read from whole tags** (F-356-D1-02, R2-01): its edges, rows and cells are found by searching for `</table>`, `<tr>` and `<td>` in the text, so the same words inside a quoted attribute (a link's title holding "</TABLE>") cut the table, and the years after it are dropped with no word; the loader still loads if 360 months remain. A reader that walks whole tags, quoted attributes included. None on the province's page today (2026-11-30). High, section F | Done: pull request #74, `90a446d` |

## 2026-12-01 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-363 (word for word): the oldest paragraph of "Next exact task" (price run 4); the oldest line of "Latest merges"; the tracker's row of F-363 (its status brought to Done)

- `8552386` (2026-12-01), pull request #70, **F-334-2**: the land sales workflow on, by hand only, with the certificate check; a load that would lose a sale (PL002), a parcel (PL004) or a result (PL001) on show refuses itself; a line of counts and the load's number in the log; its database test in CI. One design review (63,922 tokens), the full review (88,743) and one verification (32,023), round 2 of 3 (`docs/reviews/F-334-2.md`). Deploy run 70 passed. **Land sales run 1** (2026-12-01, 16:25 UTC, started by the owner) passed: load 7, 1,101 files read, 550 sales (2003-03-19 to 2027-01-13), 68,290 parcels in the Duvernay area, 68,072 with results (57 more than before: the sale of 2019-08-28's results, read since F-334), nothing on show lost. **Reconciled by Claude** (read only, nothing of the files in Git): the department's files and the province's grid fetched again and loaded locally give a digest of every parcel, field by field, and of the load's row equal to the database's. **Price run 5** (2026-12-01, 17:03 UTC, started by the owner: the scheduled run of 15:30 never started) passed: load 7, 4,599 prices, none new, revised or kept, the same 8 files unread.

**Price run 4** (2026-11-30, started by the owner after Deploy run 53) passed: load 6, 4,599 prices read in 23 series, 18 new, none revised, none kept, 8 files unread (12 before: the four 1996 sheets now read; the four scans remain). **Reconciled by Claude** (2026-11-30, the same way, the owner's leave: read only, nothing of the prices in Git, the logs or a pull request): the province's files read again in the cloud session with the loader's reader (`pdftotext` 24.02.0) give the same 4,599 prices and 8 unread; all 23 series on show match them exactly in count, amount and source; 1996-01, 02, 03 and 05 show their 18 liquids prices; 1996-11 shows its gas price and no liquids; the six withdrawals are recorded, the six versions kept (4,605 in all).

| F-363 | **Township sections the grid answers in a form the loader cannot read** (land sales run 1, 2026-12-01): of 116,023 sections in the Duvernay area, 22 are skipped as unreadable (`scripts/load-land-sales.js`, `sections`; `sectionCorners`). A parcel on show cannot be lost by it (PL004, F-334-2), but a new parcel lying only on those sections is counted outside the area, and one partly on them is drawn smaller. Find what the 22 are (their shape, not their land), and read them or refuse. High (a loader), section C. The owner, 2026-12-01: refuse (the standing rule of 2026-12-01, `docs/DECISIONS.md`: a line or file that cannot be read refuses the load); consistency and ease of diagnosing first, for a platform meant to stand beside the commercial land and well services | Done: pull request #72, `8ee0639` |

## 2026-12-01 — From `docs/FEATURES.md`, moved with F-363 (word for word): the tracker's rows of F-333-5, F-334, F-362 and F-358 (F-358's status brought to Done)

| F-333-5 | The frac file's closing lines read, and its own row count checked. High, section F | Done: pull request #66, `2c6a5fc`. Frac run 2 passed and was reconciled (`docs/HANDOFF.md`). The row: `docs/CHANGELOG.md` |
| F-334 | A land sales load refused when a listed sale file cannot be read whole; a load that would lose a result on show refuses itself. High, section C | Done: pull request #69, `583c545`. The row: `docs/CHANGELOG.md` |
| F-362 | **A land sales reload over a narrower scope** (F-334-R2-01): since F-334 a load that would lose a result on show refuses itself, so a run with a later first year (or a play's smaller area) than the last load is refused. Open for the owner: is such a reload ever wanted (then an explicit way to narrow, recorded in the load), or is refusing it right? High, section C The owner, 2026-12-01: refuse it (F-334-2's extra safeguard); a narrower reload, if ever wanted, is its own deliberate step | Answered; built by F-334-2 |
| F-358 | **The loads before F-351: their unread months labelled** (F-351-R1-02): their files not read are only addresses, so until the next price run those months say "none published". After that run, if any month known unread is still unlabelled, take its month from the address (a sheet's name, a `#for-` mark) with the reason unknown. High (a migration), section F | Done, nothing to build: after price run 5 (load 7), every file the loads before F-351 left unread is either labelled by load 7 (6) or read since (5); none is left saying "none published" (Claude, 2026-12-01, read only) |

## 2026-12-01 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-334-2 (word for word): the two oldest lines of "Latest merges"

- `583c545` (2026-12-01), pull request #69, **F-334**: a land sales load refused when a listed sale file cannot be read whole (each year's list, each file checked whole, a PDF with no XML), and a load that would lose a result on show refuses itself in its transaction; the results reader takes a hyphenated sale date (the sale of 2019-08-28's file, passed over before). All 1,101 files listed since 2003 read whole in a session. One design review (42,855 tokens), the full review (66,974) and one verification (36,314), round 2 of 3 (`docs/reviews/F-334.md`). Deploy run 69 passed.
- `0a294b8` (2026-12-01), pull request #67, **F-333-3**: the frac workflow on a schedule, the 20th of every month at 06:10 UTC (00:10 in Alberta), and by hand; at each `/start` every 20th since the last one checked needs its scheduled run, and a failed run that printed a load number is checked in `petro.frac_loads` before another is started. One design review, the full review and one verification, round 2 of 3 (`docs/reviews/F-333-3.md`; tokens not recorded). Deploy run 67 passed.

## 2026-12-01 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-334-2 (word for word): the oldest line of "Latest merges"; the tracker's row of F-334 (its status brought to Done)

- `2c6a5fc` (2026-12-01), pull request #66, **F-333-5**: the frac file's closing lines read (the count of rows, then a completion time), both required; the load refused unless the rows read equal the file's own count. One design review (37,977 tokens), the full review (72,599) and one verification (28,823), round 2 of 3 (`docs/reviews/F-333-5.md`). Deploy run 66 passed. **Frac run 2** (2026-12-01, 04:31 UTC, started by the owner) passed: load 2, file of 2026-11-16, 602,436 rows read (as many as the file says), 28,913 wells, 8 marked as likely reporting errors, none with water or proppant unknown. **Reconciled by Claude** (2026-12-01, read only, nothing of the file in Git, logs or a pull request): the AER's file fetched again (the same date) and read with the loader's reader gives a digest of every well, field by field, equal to the database's; counted apart from the reader: 602,436 rows, 28,913 wells, 29,811 reports, as loaded. The earliest dates (1973 to 1988) are the AER's own, on carrier-fluid lines.
| F-334 | **A land sales load keeps the results already loaded.** A results file the page lists but the site answers with a short page is passed over, and the load then replaces the parcel table with that sale's status and prices empty, so an accepted parcel shows as unsold (`scripts/load-land-sales.js`). A listed results file must be read, or the last good results kept. From F-329-3-R1-01. The owner, 2026-12-01: a listed file that cannot be read refuses the whole load, the last good load staying (as Petrinex and frac). High (a loader), section C; then its workflow switched on (governance, F-334-2) | Done: pull request #69, `583c545` |

## 2026-12-01 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-333-3 (word for word): the oldest line of "Latest merges"; the tracker's row of F-333-3 (its status brought to Done)

- `9440db2` (2026-12-01), pull request #65, **F-333-2**: the frac workflow on, by hand only, with F-361's certificate check; a load with more than 1% fewer wells than the last refused; the load's number printed before its commit; an unreadable depth unknown. Round 3 of 3 (`docs/reviews/F-333-2.md`). Deploy run 65 passed. **Run 1** (2026-12-01, 03:46 UTC, started by the owner) was refused, nothing loaded: lines 602,446 and 602,449, field count, which are the AER's export footer (F-333-5).
| F-333-3 | **The frac workflow's monthly schedule** (the owner, 2026-12-01: "monthly like the AER"): the 20th of each month, after the AER's update, once the first run by hand is checked. The owner, 2026-12-01: the run checked both ways, the owner on the map and Claude by reconciling it (frac run 2, `docs/HANDOFF.md`); 06:10 UTC. Governance | Done: pull request #67, `0a294b8` |

## 2026-12-01 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-333-3 (word for word): the oldest line of "Latest merges"; the tracker's row of F-333-5 (its status brought to Done)

- `6619b60` (2026-12-01), pull request #64, **F-361**: the deploy and every loader verify the database's server against Supabase's root certificate (verify-full), after checking the trust file is exactly the one pinned; tried before merge against a local TLS fixture (both psql and the supabase command refuse a rogue or misnamed server); Deploy run 64 passed, connecting with it. One design review (44,056 tokens), the full review (68,032) and one verification (35,398), round 2 of 3 (`docs/reviews/F-361.md`).
| F-333-5 | **The frac file's closing lines** (the first run of F-333-2): the AER's file of 2026-11-16 ends, after its data, with the closing lines of the database tool that exported it, blank lines around "(N rows affected)" and "Completion time: …"; they are not data (the old loader skipped them as its 2 unreadable lines). The reader recognises exactly that footer at the end, and refuses the load unless the data rows it read equal N. Seen by Claude in the owner's copy (2026-12-01), the shape only, no row read: N matches the data rows. High, section F | Done: pull request #66, `2c6a5fc` |

## 2026-12-01 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-333-5 (word for word): the two oldest lines of "Latest merges"; the tracker's rows of F-361 and F-333-2 (their status brought to Done)

- `33defad` (2026-12-01), pull request #63, **F-360**: a proppant left out (another unit, or an amount that cannot be read) makes its total unknown, counted for the first completion and the later fracs; an amount not written cleanly is unreadable, water too; the royalty says why C* waits; the answer at v3; Deploy run 63 passed, applying its migration (schema 34). One design review (55,000 tokens), the full review (93,548) and one verification (30,848), round 2 of 3 (`docs/reviews/F-360.md`). The owner's standing rule recorded in `docs/DECISIONS.md`.
- `e781a14` (2026-12-01), pull request #62, **F-333-4**: a frac line that cannot be read (field count, UWI, a start, end or submission date not a day or a day and time) refuses the whole load, naming each line's number and column, never a value, every one logged; a reading with lines skipped refused (the owner, 2026-12-01). One design review (40,539 tokens), the full review (49,285) and one verification (29,543), round 2 of 3 (`docs/reviews/F-333-4.md`). The last load (file of 2026-11-16) skipped 2 lines: the first run after F-333-2 will likely be refused on them.

| ID | What | Status |
|---|---|---|
| F-333-2 | **The frac workflow switched on, by hand only**: `.github/workflows-off/load-frac.yml` moved back, its schema check raised from 20 to 33, F-361's certificate check; a load with more than 1% fewer wells than the last refused (the owner, 2026-12-01); the loader's request no longer names the other platform. Governance | Done: pull request #65, `9440db2`, 2026-12-01 (`docs/reviews/F-333-2.md`); Deploy run 65 passed. Its first run (run 1, 2026-12-01 03:46 UTC) was refused, nothing loaded: 2 lines of the file unreadable (field count), which are the AER's export footer (F-333-5) |
| F-361 | **The workflows confirm they reach the real database** (F-333-2-R1-04, a security finding; details in the register once fixed): every workflow that connects to the database, the deploy and every loader, verifies the server's certificate against Supabase's public root certificate, which the owner downloads once. The owner, 2026-12-01: every workflow at once, before F-333-2. Governance | Done: pull request #64, `6619b60`, 2026-12-01 (`docs/reviews/F-361.md`); Deploy run 64 connected with it. The certificate (Supabase Root 2021 CA) expires 2031-04-26: replace it before then |

## 2026-12-01 — From `docs/FEATURES.md`, moved with F-361 (word for word): the tracker's row of F-360 (its status brought to Done)

| ID | What | Status |
|---|---|---|
| F-360 | **A frac proppant total that is not complete** (named in F-333-4's plan): a Proppant line in a unit other than Metric Tonnes (counted, logged) or whose tonnes are not a number is left out, and the well's proppant is shown, and used by the royalty's C*, as complete. The owner (2026-12-01): mark the well's proppant unknown, like water, with the count of what was left out; the royalty's C* then waits for a known proppant. High, section F | Done: pull request #63, `33defad`, 2026-12-01 (`docs/reviews/F-360.md`); Deploy run 63 passed, applying its migration |

## 2026-12-01 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-360 (word for word): the status's oldest sub-line (Petrinex, checked on 2026-11-30); the tracker's row of F-333-4 (its status brought to Done)

- **Petrinex is on since F-331-2** (pull request #34), the line it stood under:
  - **Checked on 2026-11-30** (read only, counts only, the owner's leave): load 4 records 58 files, 2,154 wells, 86,802 well-months, none not read, none withdrawn; it added 34 versions, 34 well-months of 7 wells (2026-06 to 2026-10), each with the same volumes as before and hours where load 3 had none. Current months with hours unknown: 656 (690 before). The owner reports all four steps of the day done: (a) the other repository's loaders and AER job off, (b) `PETROLEUM_LOADS` locked, (c) `map.torvenco.com` pointed at this Worker, (d) the old Worker's oil and gas routes and connection removed and the two passwords changed. Claude can see none of these (the cloud session's network does not reach the address). **Seen since:** Deploy runs 23 to 25 passed, run 25 applying a migration, so the deploy signs in with the new `postgres` password. **Seen on 2026-11-28** (read only on `petroleum-staging`, with the owner's leave; counts and times only): the AER job's scheduled runs of 2026-11-27 22:00 UTC and 2026-11-28 14:00 UTC stored files and readings; the licence lists' run started by hand by the owner passed and recorded a load (about 21:00 UTC). **Seen on 2026-11-29:** the licence lists' schedule started for the first time: run 2 of "Load licence transfers", started by the schedule at 21:25 UTC, about eight hours after its 13:30 time, passed on GitHub (not checked in the database). None started on 2026-11-28. GitHub can start a scheduled run late, or skip it, when it is busy.

| ID | What | Status |
|---|---|---|
| F-333-4 | **A frac line that cannot be read refuses the load** (F-333-2-D1-01; the owner, 2026-12-01: refuse the whole load): today a line with the wrong number of fields, a malformed well identifier or a date not in its form is skipped, so a report can vanish and a well's water show as a known subtotal. The run is refused, naming each line's number and what was wrong, never its contents. The last load (file of 2026-11-16) skipped 2 lines, so the first run will likely be refused on them; the owner then decides with the count in hand. High, section F | Done: pull request #62, `e781a14`, 2026-12-01 (`docs/reviews/F-333-4.md`) |

## 2026-12-01 — From `docs/HANDOFF.md`, moved with F-333-2 (word for word): the oldest line of "Latest merges"

- `316d96c` (2026-12-01), pull request #61, **F-333**: a missing frac water volume stays unknown, with the count of reports that gave none; an impossible date refuses the load, naming its line; the answer at a new address (the old one says reload); the read takes the wells' lock before its snapshot; Deploy run 61 passed, applying its migration (schema 33). One design review (59,391 tokens), the full review (79,322) and two verifications (33,406 and 30,183), round 3 of 3; nothing deferred (`docs/reviews/F-333.md`). Until the next frac load every well's water reads "not known".

## 2026-12-01 — From `docs/FEATURES.md`, moved with F-333-4 (word for word): the tracker's row of F-333 (its status brought to Done)

| ID | What | Status |
|---|---|---|
| F-333 | **A missing frac water volume stays unknown,** through the reader, the table and the well panel, instead of 0 (`packages/domain/src/frac.ts`; `AGENTS.md` rule 6). With it, from F-329-3-D1-04: the reader takes a day outside its month, which only the database refuses. High (the domain package, a loader), section F; then its workflow switched on (governance) | Done: pull request #61, `316d96c`, 2026-12-01 (`docs/reviews/F-333.md`); Deploy run 61 passed, applying its migration. The owner's choices (2026-11-30): a well whose reports do not all give a volume shows its water as unknown, with the count of reports that gave none; an impossible date refuses the whole load, naming only the line's number. Its workflow and schedule stay off until F-333-2 (governance) |

## 2026-12-01 — From `docs/HANDOFF.md`, moved with F-333-2 (word for word): the oldest line of "Latest merges"

- `a6f9120` (2026-11-30), pull request #59, **F-356**: a gas archive year is read only when written plainly (four digits, inside at most a link or a bare inline tag), or the archive is refused, naming the row; today's page reads the same 393 prices; Deploy run 59 passed. One design review (30,816 tokens), the full review (44,109) and one verification (29,492), round 2 of 3; D1-02 deferred to F-359 (`docs/reviews/F-356.md`).

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-356 (word for word): the two oldest lines of "Latest merges"; the tracker's rows of F-351-2 and F-356 (their status brought to Done)

- `09d251c` (2026-11-30), pull request #58, **F-351-2**: after its load is written, a price run fails on GitHub, so GitHub mails the owner, when a file was not fetched or is unread for the first time, naming each; a load is reported again by its number (`load-prices.js report <load id>`); the workflow's schema check raised to 32; Deploy run 58 passed. One design review (71,770 tokens), the full review (58,603) and two verifications (30,418 and 28,211), round 3 of 3; nothing deferred (`docs/reviews/F-351-2.md`). Not yet seen in a real run: the first is the scheduled one of 2026-12-01.
- `f77dbef` (2026-11-30), pull request #57, **F-351**: each price load records each file it did not read, its months and why (`petro.price_load_unread`, schema 32); the Prices screen says "withdrawn", "not read (scanned sheet)", "not read" or "none published", with the province's file; the count of problems gone; Deploy run 57 passed, applying its migration. One design review (61,521 tokens), the full review (97,131) and two verifications (45,859 and 31,400), round 3 of 3; R1-02 deferred to F-358, R1-04 to F-351-2 (`docs/reviews/F-351.md`). The labels show from the first price run after it.

| ID | What | Status |
|---|---|---|
| F-351-2 | **A failed download tells the programmer** (the owner, 2026-11-30): not on the screen, in the back end. A run whose load leaves a file not fetched, or unread for the first time (an address not among the previous load's unread), fails on GitHub after its load is written, naming the addresses, so GitHub mails the owner; it replaces the by-hand comparison at `/start` (F-332-6-D1-01). With it, the workflow's schema check before the download raised to 32 (F-351-R1-04). Governance (the price workflow) | Done: pull request #58, `09d251c`, 2026-11-30 (`docs/reviews/F-351-2.md`) |
| F-356 | **A gas archive year split by a line break** (F-349-R2-01): a year cell written "20<br>26" reads as 2026, as before F-349; a line break there should refuse the row (the archive refused, naming the row), while inline markup ("20<span>26</span>") still reads. No such cell in the province's archive today. High, section F | Done: pull request #59, `a6f9120`, 2026-11-30 (`docs/reviews/F-356.md`); D1-02 deferred to F-359 |

## 2026-11-30 — From `docs/HANDOFF.md`, moved with F-351-2 (word for word): the oldest line of "Latest merges"

- `9e8cce4` (2026-11-30), pull request #56, **F-332-6**: the price workflow on a schedule, the 1st and 16th, 15:30 UTC, beside the hand start; each scheduled run checked at the next `/start` (below). One design review (57,352 tokens), the full review (51,627) and one verification (29,654), round 2 of 3; F-332-6-D1-01's screen part deferred to F-351 (`docs/reviews/F-332-6.md`).

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-351 (word for word): the oldest line of "Latest merges"; the tracker's row of F-351 (its status brought to Done)

- `d23570b` (2026-11-30), pull request #55, **F-349**: a written price with a space or `$` inside is refused, never joined; a tag in a gas price cell is a break; the province's files, recorded once and read by both readers, give the same 4,599 prices and 8 unread; Deploy run 55 passed. One design review (38,130 tokens), the full review (61,650) and one verification (42,724), round 2 of 3; F-349-R2-01 deferred to F-356 (`docs/reviews/F-349.md`).

| ID | What | Status |
|---|---|---|
| F-351 | **A month not read shown as not read** (F-332-2-R1-02, F-332-6-D1-01, F-355-R1-01): the Prices screen calls every month with no price "none published". The owner's choices (2026-11-30): each load records each file it did not read, its month and why; a month with no price says "not read (scanned sheet)", "not read" (any other cause, a failed download included: the screen gives no reason for a failure) or "withdrawn", with a link to the province's file; the four scans stay unread (OCR is F-357). A scan is a sheet whose text holds no price and whose file holds pictures. High (a migration, a loader, the Worker, the screen), section F; waits for the owner's approval (a migration) | Done: pull request #57, `f77dbef`, 2026-11-30 (`docs/reviews/F-351.md`); Deploy run 57 passed, applying its migration |

## 2026-11-30 — From `docs/FEATURES.md`, moved with F-351's round 1 (word for word): the tracker's rows of F-323, F-324 and F-331

| ID | What | Status |
|---|---|---|
| F-323 | A migration and a load never overlap: one lock in the database. Governance | Done: pull requests #16 (`41f2470`) and #17 (`1270729`). Full rows: `docs/CHANGELOG.md` |
| F-324 | A review loop that ends. Governance | Done: pull request #12, `fcc2e0a`; deferred F-325, F-326. Full row: `docs/CHANGELOG.md` |
| F-331 | The Petrinex loader keeps every production month and every version; its workflow on since F-331-2. High, section B | Done: pull requests #25 and #34. The row: `docs/CHANGELOG.md` |

## 2026-11-30 — From `docs/FEATURES.md`, moved with F-351 (word for word): the tracker's rows of F-332-6 (its status brought to Done) and F-329

| ID | What | Status |
|---|---|---|
| F-332-6 | **The price workflow's schedule** (the 1st and 16th, 15:30 UTC) switched on once the first run is reconciled. Governance | Done: pull request #56, `9e8cce4`, 2026-11-30 (`docs/reviews/F-332-6.md`). Each scheduled run's unread addresses compared at the next `/start` with load 6's (D1-01); a missed 2026-12-01 run started by hand (D1-02) |
| F-329 | The switch-over (the owner, 2026-11-27): the loading moves here. Governance | Done: pull requests #19, #20, #22; the licence lists' schedule seen starting on 2026-11-29 (21:25 UTC, about eight hours late). Full row: `docs/CHANGELOG.md` |

## 2026-11-30 — From `docs/HANDOFF.md`, moved after F-332-6 (word for word): the next task's paragraph on F-353 and price run 3

**F-353 is done** (pull request #50: the workflow pinned to Ubuntu 24.04, its tool's version checked). **Price run 3** (2026-11-30) passed: load 5, 4,581 prices read, 113 new, none revised, 6 kept, 12 files unread; **reconciled by Claude** (read only, by series fingerprints, no price in Git or the logs): all 23 series match the province's files in count, amount and source. It found F-354 (four 1996 sheets in capitals), F-355 (six 1996-11 prices that are 1997-11's) and four scanned sheets (F-351); the owner chose to fix the first two and accept the scans. F-354 and F-355 are done (pull requests #52, #53).

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-332-6 (word for word): the oldest line of "Latest merges" and the next task's paragraph "Done, in order"; the tracker's row of F-349 (its status brought to Done)

**Done, in order:** F-331-2, F-340, F-341 (pull requests #34 to #37: Petrinex on; run 4 passed and checked); F-342 closed with no code (the owner, 2026-11-30: in October 2026's file all 16,504 identifiers `***` are dispositions; if a run ever stops on it, it is fixed then, with that file in hand); F-343, F-332, F-332-3, F-332-4, F-344, F-332-5, F-350 and F-332-2 (pull requests #39 to #48: the price loader fixed, then on, by hand only).

- `6560160` (2026-11-30), pull request #53, **F-355**: the six 1996-11 prices filed from 1997-11's sheet withdrawn by a new record (a table of withdrawals; the view leaves a withdrawn month out, nothing edited or deleted); Deploy run 53 passed, applying its migration. One design review (49,841 tokens), the full review (75,184 tokens) and one verification (30,648 tokens), round 2 of 3; F-355-R1-01 deferred to F-351 (`docs/reviews/F-355.md`).

| ID | What | Status |
|---|---|---|
| F-349 | **A price with a space or `$` inside** (F-332-5, round 2's observation): `priceOf` drops every space and `$`, so "1$2.34" reads as 12.34; allow a leading `$` and outer spaces only. High, section F | Done: pull request #55, `d23570b`, 2026-11-30 (`docs/reviews/F-349.md`); Deploy run 55 passed |

## 2026-11-30 — From `docs/HANDOFF.md`, moved with price run 4's reconciliation (word for word): the paragraph on price runs 1 and 2

**Price run 1** (2026-11-30, started by the owner) was refused at reading, nothing written: 22 of the 371 monthly sheets set some prices in three layouts the reader does not know (two prices on one line, 2000 to 2001; a price in a sentence, 2001-11 and 2001-12; a unit written without "/", 2008-03 to 2008-06), which before #46 were taken as missing. **F-352 is done** (pull request #49: the reader learns the three layouts). **Price run 2** (2026-11-30) was refused at reading too: GitHub's runner is now Ubuntu 26.04, whose newer `pdftotext` lays the 2001-08 sheet out differently from the 24.02 every check used.

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-355 (word for word): the oldest line of "Latest merges"; the tracker's row of F-355 (its status brought to Done)

- `f8fae7c` (2026-11-30), pull request #52, **F-354**: the monthly price sheets' series names read in any case, so the four 1996 sheets in capitals give their months' liquids prices (shown by both readers on the same 371 captured sheets: only those four months differ); Deploy run 52 passed. One design review (41,573 tokens) and the full review (108,859 tokens), round 1 of 3; one pre-existing P3 carried to section F (`docs/reviews/F-354.md`).

| ID | What | Status |
|---|---|---|
| F-355 | **Six prices of 1996-11 withdrawn** (price run 3's reconciliation): an earlier load (load 4) filed the sheet listed for 1996-11, which is 1997-11's, under 1996-11; its six prices (propane, butanes and pentanes) equal 1997-11's and stay on show as kept. The owner's choice (2026-11-30): a new record withdraws them, nothing edited or deleted (rule 8), so 1996-11 shows no price. High (a migration), section F; waits for the owner's approval | Done: pull request #53, `6560160`, 2026-11-30; Deploy run 53 applied its migration |

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-355 (word for word): the oldest line of "Latest merges"; the tracker's row of F-354 (its status brought to Done)

- `b3f3257` (2026-11-30), pull request #51, documents only: the handoff and tracker after #50 (price run 3 passed and reconciled; F-354 and F-355 added, the owner's choices); finished rows and the oldest merge lines moved to the changelog. No Codex round (cosmetic).

| ID | What | Status |
|---|---|---|
| F-354 | **Sheet names in capitals** (price run 3's reconciliation): the sheets of 1996-01, 02, 03 and 05 write "PROPANE REFERENCE PRICE $…", which the reader's names do not match, so their months have no liquids prices. The owner's choices (2026-11-30): every series name the reader knows matched in any case, not only the four sheets'; the four checked against their sheets; the next price run by hand after F-355 too. High, section F | Done: pull request #52, `f8fae7c` |

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-354 (word for word): the oldest line of "Latest merges"; the tracker's rows of F-327 and F-330

- `4896d14` (2026-11-30), pull request #50, **F-353**: the price workflow runs on Ubuntu 24.04 and refuses any `pdftotext` but 24.02.0, the version every check of the reader used; the exact build printed in the run's log; approved by the owner; Deploy run 50 passed. One design review (32,778 tokens) and the full review (40,377 tokens), which approved: round 1 of 3 (`docs/reviews/F-353.md`).

| ID | What | Status |
|---|---|---|
| F-327 | CI made faster: two jobs side by side. Governance | Done: pull request #14, `0c8a81d`. Full row: `docs/CHANGELOG.md` |
| F-330 | A monthly rig archive kept day by day. High, section E | Done: pull request #24, `c8ff3d9`. Full row: `docs/CHANGELOG.md` |

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-353 (word for word): the two oldest lines of "Latest merges"; the tracker's rows of F-353 (its status brought to Done), F-332 and F-332-3 to F-332-5

- `ef00336` (2026-11-30), pull request #48, **F-332-2**: the price workflow switched on, by hand only (no schedule until its first run is reconciled, F-332-6); its schema check raised to 30; nine loaders on, two held off; approved by the owner; Deploy run 48 passed. One design review (60,137 tokens), the full review and one verification (100,566 and 38,813 tokens), which approved: round 2 of 3 (`docs/reviews/F-332-2.md`). R1-01 fixed by F-350 first; R1-02 deferred to F-351.

- `441c14d` (2026-11-30), pull request #49, **F-352**: the price reader learns three sheet layouts that refused run 1 (two series on one line; the sulphur price in a sentence under a heading; a unit without its slash), every piece of a shared line holding its amount; against the 371 sheets listed (by shape and counts only) the 348 read before give the same prices and the 22 refused now read, their 38 new prices matching an independent reading; no migration; Deploy run 49 passed. One design review (34,704 tokens), the full review and one verification (69,904 and 29,013 tokens): round 2 of 3 (`docs/reviews/F-352.md`).

| ID | What | Status |
|---|---|---|
| F-353 | **The price workflow on the tested setup** (price run 2, 2026-11-30, refused at reading on the 2001-08 sheet): GitHub's `ubuntu-latest` is now Ubuntu 26.04, whose `pdftotext` is newer than the 24.02 every check of the sheets and letters used, and lays at least one sheet out differently. The owner's choice (2026-11-30): the workflow runs on `ubuntu-24.04` and refuses to read with any `pdftotext` but the tested version. Governance | Done: pull request #50, `4896d14`, 2026-11-30; Deploy run 50 passed. Price run 3 passed and was reconciled (`docs/HANDOFF.md`) |
| F-332 | A price load never replaces a complete set with a partial one. High, section F | Done: pull request #41, `a69c91e`, 2026-11-30 (`docs/reviews/F-332.md`); Deploy run 41 passed. Full row: `docs/CHANGELOG.md`. Next, in this order: F-344, F-332-2 |
| F-332-3 to F-332-5 | A kept price marked on the screens; a price's source and each view's load; a price read exactly, or the file refused. High, section F | Done: pull requests #43, #44 and #46, 2026-11-30. The rows: `docs/CHANGELOG.md` |

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-353 (word for word): the oldest line of "Latest merges"; the tracker's row of F-352 (its status brought to Done)

- `24a8d2e` (2026-11-30), pull request #47, **F-350**: each oil par price bound to its row's name, in any order (F-332-2-R1-01, a P1); a number where no price stands, text other than the letters' own density wording, or a grade word it cannot name refuses the letter; the 178 letters listed for their own month read as before (by shape only); no migration; Deploy run 47 passed. One design review (28,390 tokens), the full review and one verification (46,482 and 31,016 tokens), which approved: round 2 of 3 (`docs/reviews/F-350.md`).

| ID | What | Status |
|---|---|---|
| F-352 | **Three sheet layouts the price reader does not know** (price run 1, 2026-11-30): 22 of the 371 monthly sheets set prices as two on one line ("Ethane Reference Price *a* Ethane Par Price *b*", 16 sheets, 2000 to 2001), in a sentence under a heading ("The sulphur default price for November 2001 is *x* $ / tonne", 2001-11 and 2001-12), or with the unit written without "/" ("$*x*GJ", 2008-03 to 2008-06); since F-332-5 each refuses the run. The owner's choice (2026-11-30): the reader learns the three exactly. High, section F | Done: pull request #49, `441c14d`, 2026-11-30; Deploy run 49 passed. Run 2 refused at reading: F-353 |

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-352 (word for word): the oldest line of "Latest merges"; the tracker's rows of F-332-2 and F-350 as they stood

- `fe784a8` (2026-11-30), pull request #46, **F-332-5**: a price read exactly, or the file refused: an oil price taken whole ("1,234.56"), a sign, a dash or an odd shape refusing the letter; a sheet's or the gas table's amount it cannot take refuses the file, a minus written as HTML read; the guard of 50 revisions with its own code (PR050) after a line of counts; no amount in an error; no migration; Deploy run 46 passed. One design review (42,557 tokens), the full review and one verification (77,543 and 53,944 tokens), which approved: round 2 of 3 (`docs/reviews/F-332-5.md`). Its observation is F-349.

| ID | What | Status |
|---|---|---|
| F-332-2 | **The price workflow switched on, by hand only** (governance). The owner, 2026-11-30, on its design review's P1 (F-332-2-D1-01: a run publishes with no check against the province's files): first F-332-5; then the workflow switched on with its hand start only, no schedule; its first run started by the owner and reconciled by Claude against the province's files, outside Git; then F-332-6 | Done: pull request #48, `ef00336`, 2026-11-30 (`docs/reviews/F-332-2.md`); Deploy run 48 passed. Run 1 (the owner, 2026-11-30) refused at reading, nothing written: F-352 |
| F-350 | **Each oil par price bound to its row's name** (F-332-2-R1-01, a P1): the reader gives the four prices to light, medium, heavy and ultra heavy by their order in the letter, so a letter in another order loads each under the wrong series; a row it cannot name refuses the letter. High, section F | Done: pull request #47, `24a8d2e`, 2026-11-30 (`docs/reviews/F-350.md`) |

## 2026-11-30 — From `docs/HANDOFF.md`, moved with F-332-2 (word for word): the oldest line of "Latest merges"

- `97f1aab` (2026-11-30), pull request #45, **F-344**: two loads never overlap: every loader's write first takes its turn (a second lock, exclusive, waited for at most ten minutes), then the shared migration lock; a waiting load holds nothing, and a migration waiting goes first; the AER job takes no turn (left to Claude); no migration; Deploy run 45 passed. The owner did the switch-over (F-348): the two scheduled loaders disabled before the merge, enabled after. One design review (63,888 tokens), the full review and one verification (73,453 and 28,433 tokens): round 2 of 3 (`docs/reviews/F-344.md`).

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-350 (word for word): the oldest line of "Latest merges"; the tracker's rows of F-344 and F-348, F-338 to F-343, F-332-3, F-332-4 and F-332-5 as they stood (F-332-5's with its status brought to Done)

- `689a625` (2026-11-30), pull request #44, **F-332-4**: a price's source is the file that last gave it: a month read at the price on show from another address is recorded (`petro.price_source_changes`), not a version nor a revision; the Prices section and every royalty estimate name the load they read by its number; the month pointed at links each series' own file; one migration (schema version 30), approved by the owner; Deploy run 44 passed, applying it. One design review (54,761 tokens), the full review and one verification (87,473 and 29,556 tokens), which approved: round 2 of 3 (`docs/reviews/F-332-4.md`).

| ID | What | Status |
|---|---|---|
| F-338 to F-343 | Petrinex's lines and records read (F-338 to F-341), F-342 closed with no code, the price reader (F-343). High, sections B and F | Done: pull requests #28 to #39, 2026-11-28 to 2026-11-30. The rows as they stood: `docs/CHANGELOG.md` |
| F-344, F-348 | Two loads never overlap: every loader takes its turn; the switch-over done by the owner. Governance | Done: pull request #45 (`97f1aab`), 2026-11-30; Deploy run 45 passed. The rows: `docs/CHANGELOG.md` |
| F-332-3, F-332-4 | A kept price marked on the screens; a price's source is the file that last gave it, each view naming its load by number. High, section F | Done: pull requests #43 (`8e7258f`) and #44 (`689a625`), 2026-11-30; Deploy runs 43 and 44 passed. The rows: `docs/CHANGELOG.md` |
| F-332-5 | **A price read exactly, or the file refused** (F-332-2-D1-01 to D1-03): an oil price taken whole ("1,234.56"; the owner, 2026-11-30), a sign before it refused; a sheet's or the gas table's amount it cannot take refuses the file; the guard of 50 revisions with its own code (PR050) after its counts; no amount in an error. High, section F | Done: pull request #46, `fe784a8`, 2026-11-30 (`docs/reviews/F-332-5.md`); its observation is F-349 |

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-332-5 (word for word): the oldest line of "Latest merges"; the tracker's rows of F-344 and F-348 as they stood (their status brought to Done), and F-331's

- `8e7258f` (2026-11-30), pull request #43, **F-332-3**: a kept price marked: the Prices screen names the latest load (its day and time in Alberta) and the problems it recorded, and marks each kept price with when it was last read (its chart's readout, a hollow circle, a star in the table, a list of the period's kept prices); the royalty estimate uses a kept price and says so beside the figures, and when it can change later rates through C*; no migration; Deploy run 43 passed. One design review (51,300 tokens), the full review and two verifications (69,849, 32,634 and 26,221 tokens), which approved: round 3 of 3 (`docs/reviews/F-332-3.md`). D1-06 deferred to F-332-4.

| ID | What | Status |
|---|---|---|
| F-344 | **Two loads never overlap** (rule 7; F-332-D1-04): every load takes the load lock shared (`scripts/review-migration-lock.js`, `beginLoad`), which keeps a migration out but lets two loaders of different workflows write at once, each size guard blind to the other's growth. Each workflow's concurrency group covers only itself. High (every loader), with a two-session database test | Done: pull request #45, `97f1aab`, 2026-11-30 (`docs/reviews/F-344.md`); Deploy run 45 passed. The AER job takes no turn (the owner left it to Claude, 2026-11-30) |
| F-348 | **F-344's switch-over, by the owner** (F-344-D1-01): an old loader run takes no turn, so none may be queued or running at F-344's merge. (1) Actions → "Load licence transfers" and "Load Petrinex production" → ··· → Disable workflow; (2) wait until no loader run is queued or in progress; (3) approve F-344, let it merge and its Deploy run pass; (4) enable both again. Never re-run an earlier run: start a new one. Governance | Done by the owner at #45's merge, 2026-11-30: both workflows seen enabled again afterwards |
| F-331 | The Petrinex loader keeps every production month and every version. High, section B | Done: pull request #25, `44c49f4`, 2026-11-28 (`docs/reviews/F-331.md`). **F-331-2**, its workflow switched on (governance): done, pull request #34, `e008148`, 2026-11-29 (`docs/reviews/F-331-2.md`); Deploy run 34 passed. Its first run by hand (run 1) was refused whole, nothing written: 652 well-months could not be read; next, F-340. Full row: `docs/CHANGELOG.md` |

## 2026-11-30 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved with F-344 (word for word): the oldest line of "Latest merges"; the tracker's rows of F-332-3 and F-332-4 as they stood (F-332-4's with its status brought to Done)

- `a69c91e` (2026-11-30), pull request #41, **F-332**: the price load only adds: a version when a month's price is new or changed, the old kept; a month not read keeps its last price, recorded with the latest load that read it (`kept_from` in the current view and the prices route); triggers refuse any change, deletion or emptying; more than 50 prices on show revised at once refuses the run; one migration (schema version 29), approved by the owner; Deploy run 41 passed; the workflow still off. One design review (53,709 tokens) and the full review (76,619 tokens), which approved: round 1 of 3 (`docs/reviews/F-332.md`). R1-01 and R1-02 deferred to F-332-3.

| ID | What | Status |
|---|---|---|
| F-332-3 | **A kept price marked on the screens** (the owner, 2026-11-30: F-332's next step split in two; the wording, and whether a kept price is used, left to Claude: it is used, and said; F-332-R1-02): the Prices screen names the latest load and marks each kept price with when it was last read; the well's royalty estimate says how many months use one, and when it can change later rates through C*. High (the browser's calculations), section F | Done: pull request #43, `8e7258f`, 2026-11-30 (`docs/reviews/F-332-3.md`); Deploy run 43 passed |
| F-332-4 | **A price's source is the file that last gave it** (F-332-R1-01): a republished file at a new address is recorded, not counted as a revision. With it, F-332-3-D1-06: the Prices section and the royalty estimate each name the load they read by the load's own number, which the route then sends (today by its day and time, so two loads of one minute look alike). High (a loader, a migration: the owner approves it), section F | Done: pull request #44, `689a625`, 2026-11-30 (`docs/reviews/F-332-4.md`); Deploy run 44 passed, its migration applied |

## 2026-11-30 — From `docs/HANDOFF.md`, moved with F-332-4 (word for word): the oldest line of "Latest merges"

- `4b23a04` (2026-11-30), pull request #39, **F-343**: the price reader reads every file the province lists: two files for one month must both be read and give the same prices, as exact decimals, or the run is refused; a sheet's month is read from its own headings (a month alone only at the top of the first page) and a file of another month is left out and recorded; units only in their exact spellings; only the site's own answer counts as a year not published; 2019's `energy-rp` sheets read; no migration, the workflow still off. One design review, the full review and two verifications (D1-02 escalated after round 2; the owner chose a third round), which approved: round 3 of 3, Codex tokens not recorded (`docs/reviews/F-343.md`).

## 2026-11-30 — From `docs/FEATURES.md`, moved with F-332-3 (word for word): the tracker's row of F-332 as it stood (brought back to its text on `main` before pull request #43, by F-332-4: F-332-3-R3-01)

| ID | What | Status |
|---|---|---|
| F-332 | **A price load never replaces a complete set with a partial one** (`scripts/load-prices.js`; from F-329-3-D1-02). The owner, 2026-11-30: a month whose file cannot be fetched, or that is no longer listed, keeps its last price; a revised price is a new version, the old kept (as F-331); screens show the latest version only; a kept price is marked, month by month, with the load that last read it (left to Claude, as F-338's months not read). High (a loader, a migration: the owner approves it), section F. Then, in this order (split in two by the owner, 2026-11-30): **F-332-3**, the screens (high, the browser's calculations; F-332-R1-02): the Prices screen marks a kept price and when it was last read, and the well's royalty estimate says when it rests on one; the wording, and whether a kept price is used, left to Claude: it is used, and said; **F-332-4**, the source (high, a loader, likely a migration; F-332-R1-01): a price's source is the file that last gave it, a republished file at a new address recorded, not counted as a revision; **F-344**; **F-332-2**, the workflow switched on (governance; left to Claude: no loader switched on while two loads can overlap, nor before a kept price is marked) | Done: pull request #41, `a69c91e`, 2026-11-30 (`docs/reviews/F-332.md`); Deploy run 41 passed. Next: F-332-3, F-332-4, F-344, F-332-2; the workflow and schedule stay off until F-332-2 |

## 2026-11-30 — From `docs/FEATURES.md`, moved with F-332-3 (word for word): the tracker's rows of F-338 to F-343 as they stood

| ID | What | Status |
|---|---|---|
| F-338 | A line Petrinex's file cannot be read stops only its own well and month. High, section B | Done: pull requests #28 (`55ed7e3`, the data) and #30 (`6a393a0`, the screens and the royalty estimate), 2026-11-28 and 2026-11-29 (`docs/reviews/F-338.md`, `docs/reviews/F-338-2.md`). Next: F-331-2. Full row: `docs/CHANGELOG.md` |
| F-339 | The Petrinex reader takes every record it is given. High, section B | Done: pull request #32, `e78867d`, 2026-11-29 (`docs/reviews/F-339.md`). Next: F-331-2. Full row: `docs/CHANGELOG.md` |
| F-340 | Why a Petrinex line could not be read, counted by kind (the owner, 2026-11-29). High, section B | Done: pull requests #35 (`983b62d`) and #36 (`6c92a33`, F-340-2), 2026-11-29 and 2026-11-30 (`docs/reviews/F-340.md`, `docs/reviews/F-340-2.md`). Run 3 still gave only "hours not a number"; the owner then gave October 2026's file, read on 2026-11-30 by counts and shapes only: the hours are `***`. Next: F-341. Full row: `docs/CHANGELOG.md` |
| F-341 | Petrinex hours `***` read as withheld. High, section B | Done: pull request #37, `2d63229`, 2026-11-30 (`docs/reviews/F-341.md`); run 4 by hand then passed. Next: F-342. Full row: `docs/CHANGELOG.md` |
| F-342 | A Petrinex well identifier `***`. High, section B | Closed with no code (the owner, 2026-11-30). Full row: `docs/CHANGELOG.md` |
| F-343 | The price reader reads every file the province lists, and only for its own month. High, section F | Done: pull request #39, `4b23a04`, 2026-11-30 (`docs/reviews/F-343.md`). Next: F-332. Full row: `docs/CHANGELOG.md` |

## 2026-11-30 — From `docs/HANDOFF.md`, moved after pull request #41 (word for word): the oldest line of "Latest merges"

- `2d63229` (2026-11-30), pull request #37, **F-341**: Petrinex hours `***` read as withheld: the line's volumes load and the well's hours that month are stored unknown; the month's log counts the lines and wells withheld; a `***` volume still holds the month; a well's production whose well is withheld refuses the file (F-341-R1-01, a P1); the royalty leaves a month's hours unknown when a leg that reported a volume has none; no migration. One design review, the full review and two verifications, which approved: round 3 of 3, 159,639 Codex tokens (`docs/reviews/F-341.md`). Run 4 by hand then passed.

## 2026-11-30 — From `docs/HANDOFF.md`, moved after pull request #39 (word for word): the oldest two lines of "Latest merges"

- `6c92a33` (2026-11-30), pull request #36, **F-340-2**: Petrinex hours that are not a number split by shape in the month's log (negative, plus sign, a point at one end, a comma, a space, letters, anything else); counts and fixed words only; no migration. One design review and the full review, which approved: round 1 of 3, 83,812 Codex tokens (`docs/reviews/F-340-2.md`). Run 3 still gave only "hours not a number"; the owner's October file then showed `***`.
- `983b62d` (2026-11-30), pull request #35, **F-340**: why a Petrinex line could not be read, counted by kind in each month's log line, in fixed words, never a value of the file; nothing held, skipped or loaded changes; no migration. One design review, the full review and one verification, which approved: round 2 of 3, 104,848 Codex tokens (`docs/reviews/F-340.md`). Run 2 by hand: all 652 well-months "hours not a number".

## 2026-11-30 — From `docs/FEATURES.md`, moved after pull request #39 (word for word): the tracker's row of F-343 as it stood

| ID | What | Status |
|---|---|---|
| F-343 | **The price reader reads every file the province lists, and only for its own month** (F-332-D1-01, D1-02). Two files listed for one month are both read; if their prices differ, or not all can be read, the run is refused; a file that is another month's is left out, recorded (the owner, 2026-11-30). A monthly sheet's own month must be the month its file name gives; a unit must be one of the exact spellings, not anything starting with "m". A year's list answering an error counts as unread (D1-03); the loader names this platform, not the other (D1-08). Seen 2026-11-30: 2019's six sheets named `energy-rp2019MM.pdf` (July to December) are passed over today, unread and unsaid. High (the domain package, a loader), section F | To do |

## 2026-11-30 — From `docs/HANDOFF.md`, moved after pull request #38 (word for word): the oldest line of "Latest merges"

- `e008148` (2026-11-29), pull request #34, **F-331-2**: the Petrinex workflow switched on, by hand and on the 10th of every month at 16:20 UTC; only a 404 counts as a month not yet published, any other failed download stops the run; wells and formation read in one statement; a record cut short holds its well's month (F-331-2-R1-01, a P1). Governance, the owner's approval. One design review, the full review and one verification, which approved: round 2 of 3, 176,966 Codex tokens (`docs/reviews/F-331-2.md`). Run 1 by hand was refused whole: 652 well-months could not be read.

## 2026-11-30 — From `docs/FEATURES.md`, moved after pull request #38 (word for word): the tracker's row of F-342 as it stood

| ID | What | Status |
|---|---|---|
| F-342 | **A Petrinex well identifier `***`** (16,504 lines of October 2026's file): such a line cannot be matched to a well, so a well of ours masked so in a month would read as no production that month (`AGENTS.md` rule 6). To find out first, by counts only: which activities and products, and whether a well looked for can be told to be missing. Known from F-341: in October 2026's file all 16,504 are dispositions, none a well's production; since F-341 a well's production so masked refuses the file. High, section B | Closed with no code (the owner, 2026-11-30): the loader reads no disposition, and the refusal stays, loud and safe; if a run ever stops on it, it is fixed then, with that file in hand |

## 2026-11-30 — From `docs/FEATURES.md`, moved after pull request #37 (word for word): the tracker's row of F-341 as it stood

| ID | What | Status |
|---|---|---|
| F-341 | **Petrinex hours `***` read as withheld** (from the owner's file, 2026-11-30: in October 2026's file `***` stands in three columns, the well identifier 16,504 lines, the hours 2,447 and the volume 8; 481 wells have `***` hours, every line of each such well, none mixed with readable or blank hours, their volumes ordinary numbers). Such a well-month's volumes load and its hours are stored unknown, never 0 or a guess; the log counts them as hours withheld; any other unreadable field, a `***` volume included, still holds the month. Petrinex's own description of `***` not found. High (the domain package's reader, a loader), section B | Under way (`docs/reviews/F-341.md`) |

## 2026-11-30 — From `docs/HANDOFF.md`, moved after pull request #37 (word for word): the oldest four lines of "Latest merges"

- `e78867d` (2026-11-29), pull request #32, **F-339**: the Petrinex reader takes every record it is given: one reader joins a record's lines and splits its fields by the CSV rules (a quoted or padded `PROD` read; a record over two lines put together, the owner's choice on F-339-D1-01; a quote never closed, text after a closing quote, or a record over 64 KB refuses the file); no error names a field of the file; no migration. One design review (one P1, brought to the owner), the full review (one P1 the first fix made) and one verification, which approved: round 2 of 3, 149,092 Codex tokens (`docs/reviews/F-339.md`). One P3 accepted (F-339-R2-01). The Petrinex workflow stays off until F-331-2.
- `6a393a0` (2026-11-29), pull request #30, **F-338-2**: the screens and the royalty estimate show nothing for a Petrinex month not read: a notice in the well's panel, a list in the side panel never kept by the browser, the royalty leaving such months out with a note; F-331's two round-3 observations; no migration. One design review (five P2s, into the plan), the full review and one verification, which approved: round 2 of 3, 186,852 Codex tokens (`docs/reviews/F-338-2.md`). The owner merged. The Petrinex workflow stays off until F-331-2.
- `55ed7e3` (2026-11-28), pull request #28, **F-338** (the data side): a well-month Petrinex's file cannot be read is recorded as not read and the rest loads; past 20 such well-months the run is refused; the map keeps no production answer and adds legs only of one load (the owner's choice on F-338-D1-01); the migration `petro_production_not_read`. One design review (one serious finding, brought to the owner), the full review and one verification, which approved: round 2 of 3, 220,116 Codex tokens (`docs/reviews/F-338.md`). The owner approved by comment and label and merged; Deploy run 28 passed and applied its migration. Its workflow stays off until F-338-2 and F-331-2.
- `0fdc139` (2026-11-28), pull request #27: five known problems of the loaders left on or held off since the switch-over carried to the audits (`docs/reviews/CARRIED.md`, from C-09), documents only.

## 2026-11-30 — From `docs/FEATURES.md`, moved after pull request #36 (word for word): the tracker's row of F-340 as it stood

| ID | What | Status |
|---|---|---|
| F-340 | Why a Petrinex line could not be read, counted by kind (the owner, 2026-11-29). High, section B | Done: pull request #35, `983b62d`, 2026-11-29 (`docs/reviews/F-340.md`). Its run by hand (run 2, 2026-11-30) was refused as run 1 was, nothing written: all 652 well-months are **hours not a number** (no volume failed); none to 2024-03, 2 wells a month from 2024-04, then a climb from 2025-12 to 144 wells in 2026-10. **F-340-2** (the owner's choice B, 2026-11-30): that kind split by shape (a minus, a plus, a point with no digit on one side, a comma, a space inside, letters, anything else), then one more run by hand, then the owner decides what the loader does. Under way (`docs/reviews/F-340-2.md`). Full row: `docs/CHANGELOG.md` |

## 2026-11-30 — From `docs/FEATURES.md`, moved after pull request #35 (word for word): the tracker's row of F-340 as it stood

| ID | What | Status |
|---|---|---|
| F-340 | **Why a Petrinex line could not be read, counted by kind** (the owner, 2026-11-29). The first run of F-331-2 (run 1, 2026-11-29) was refused whole: 652 well-months of 58 months could not be read, against a limit of 20; two wells each month from 2022, then a climb from 2025-12 to 144 wells in 2026-10. The log says only "could not be read". Each month's log line is to give the lines that could not be read as counts by kind (a volume blank, negative, with more than three decimals, too large or otherwise not a number; hours with decimals, over 744 or otherwise not a number; a record cut short), never a value of the file. Then the owner runs it once by hand, and decides what the loader does with each kind found. High (the domain package's reader, a loader), section B | Under way (`docs/reviews/F-340.md`) |

## 2026-11-29 — From `docs/FEATURES.md`, moved after pull request #34 (word for word): the tracker's row of F-331 as it stood

| ID | What | Status |
|---|---|---|
| F-331 | **The Petrinex loader keeps every production month and every version** (the owner, 2026-11-27); nothing loaded by the copied loader counts as a known history, and its figures are shown with a note (the owner, 2026-11-28). High (a loader, the database, the Worker), section B | Done: pull request #25, `44c49f4`, 2026-11-28 (`docs/reviews/F-331.md`); Deploy run 25 passed and applied its migration. **F-331-2**, its workflow switched on (governance), before the first load of 2027: under way (`docs/reviews/F-331-2.md`). **The owner's answers for F-331-2 (2026-11-29):** a monthly schedule as well as by hand; the owner starts the first run by hand right after the merge; switched on now. **F-339, which F-331-2 waited for, is done** (pull request #32). its design review (2026-11-29, round D1 at `6a393a0`; its register as it stood is commit `b473172` of the branch `claude/trusting-darwin-vinvi0`, brought back in F-331-2's own pull request) found one P1 in the reader, which the owner chose to fix first (F-339), and four P2s: D1-04 goes to F-339; D1-02 (a failed download counted as a month not yet published), D1-03 (the wells and the formation read in one snapshot) and D1-05 (the owner's first run by hand comes before the schedule's first day: the schedule goes on at the merge, the merge not on the 9th or 10th; the owner, 2026-11-29) stay in F-331-2. Full row: `docs/CHANGELOG.md` |

## 2026-11-29 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after pull request #32 (word for word): one of the handoff's "Latest merges"; the tracker's row of F-339 as it stood

- `44c49f4` (2026-11-28), pull request #25, **F-331**: Petrinex production keeps every month and every version, with the migration `petro_production_versions`; a line that cannot be read stops the load (holding only its well-month is F-338); nothing the copied loader made counts as a known history, its figures shown with a note (the owner's two choices). One design review, the full review and six verifications, the last approving: round 7, beyond three by the owner's label, 484,227 Codex tokens (`docs/reviews/F-331.md`). The owner approved and merged; Deploy run 25 passed. Its workflow stays off (F-331-2).

| ID | What | Status |
|---|---|---|
| F-339 | **The Petrinex reader takes every line it is given** (F-331-2-D1-01, a P1, and F-331-2-D1-04; the owner, 2026-11-29: fixed first, in its own pull request). A line whose activity is quoted (`"PROD"`, valid in a CSV file) is passed over before the line is decoded, so a well's month can load with less than its production, as a revision (`packages/domain/src/petrinex.ts`); and a malformed month field is printed in the error, so a field of the file can reach the Actions log. High (the domain package's reader), section B | Under way (`docs/reviews/F-339.md`) |

## 2026-11-29 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after pull request #30 (word for word): two of the handoff's "Latest merges"; the tracker's rows of F-329, F-330 and F-338 as they stood

- `c8ff3d9` (2026-11-28), pull request #24, **F-330**: a rig archive month kept day by day; a migration noticed at the unreadable write ends the run; no migration. One design review (one serious finding, brought to the owner), the full review and one verification, which approved: round 2 of 3, 179,119 Codex tokens (`docs/reviews/F-330.md`); one finding rejected with evidence and recorded as F-335. The owner merged; Deploy run 24 passed.
- `5cb5b40` (2026-11-28), pull request #26: the handoff and the tracker after F-330 and F-331, documents only; the licence lists' daily run not started.

| ID | What | Status |
|---|---|---|
| F-329 | **The switch-over (the owner, 2026-11-27).** The loading moves here and the other repository stops writing to the database. Governance, three pull requests: (1) the loader workflows measure this database only; (2) **F-329-2**, the Worker's AER job takes the load lock; (3) **F-329-3**, switched on: the job's schedule and seven loader workflows (the licence lists daily, six by hand), with `AGENTS.md` rule 10; every loader's `psql` prints an error's code only. **Not switched on (the owner, 2026-11-27, on Codex's reviews of F-329-3):** Petrinex, prices, frac and land sales, until F-331 to F-334. Done only when, after the merge of (3), the deploy has passed and one scheduled AER run is seen to have reached the database (F-329-3-D1-05) | Done except one watch: the three pull requests #19 (`adb7815`), #20 (`e0446fe`), #22 (`fd3e890`); Deploy runs 22 to 25 passed; scheduled AER runs seen in the database (2026-11-27 22:00 and 2026-11-28 14:00 UTC); the licence lists' run by hand passed (2026-11-28). **Still to see:** the licence lists' schedule starting (13:30 UTC; none on 2026-11-28). The earlier rows: `docs/CHANGELOG.md` |
| F-330 | A monthly rig archive kept day by day, and a migration noticed at the unreadable write ends the AER job's run. High (the Worker), section E | Done: pull request #24, `c8ff3d9`, 2026-11-28 (`docs/reviews/F-330.md`); Deploy run 24 passed. Its rejected finding is F-335. Full row: `docs/CHANGELOG.md` |
| F-338 | **A line Petrinex's file cannot be read stops only its own well and month** (from F-331, cut from it after two review rounds: F-331-R1-04, F-331-R2-01, F-331-R2-03). That well-month recorded as not known, the rest loaded, and every reader (a well's chart, its legs added up, a play's total, the royalty estimate) showing nothing for it; a later file that omits it closes it. High (the loader, the database, the Worker, the screens). **The owner's answers (2026-11-28):** past a limit Claude sets (20 well-months), the whole load is refused; the months not read are noted on the load and listed on the map; a month not known shows nothing. On F-338-D1-01: the map keeps no production answer, and a legs total or royalty estimate uses answers of one load only. Two pull requests: **F-338** the data (database, loader, its workflow still off, the Worker), **F-338-2** the screens and the royalty estimate, with F-331's two round-3 observations (a play's totals outside its known history; a royalty estimate adding legs past one leg's history); the workflow stays off until both are merged. **The owner's answers for F-338-2 (2026-11-29):** a notice in the well's production panel and a list in the side panel's production section; the royalty estimate leaves months not read out, with a note saying how many | F-338 done: pull request #28, `55ed7e3`, 2026-11-28 (`docs/reviews/F-338.md`); Deploy run 28 passed and applied its migration. **F-338-2 under way**, then F-331-2 |

## 2026-11-28 — From `docs/HANDOFF.md`, moved after pull request #28 (word for word): two of its "Latest merges"

- `069b22f` (2026-11-27), pull request #23: the handoff and the tracker after F-329-3, documents only.
- `fd3e890` (2026-11-27), pull request #22, **F-329-3**: the AER job's schedule and seven loader workflows switched on; Petrinex, prices, frac and land sales held off (the owner's decision on Codex's findings); every loader's `psql` prints an error's code only. One design review (three serious findings, brought to the owner), the full review (one serious and one security finding, fixed) and one verification, which approved: round 2 of 3, 252,835 Codex tokens (`docs/reviews/F-329-3.md`). The owner approved by comment and label and merged; Deploy run 22 passed. A second pull request for the same task, #21, from another session, was closed unmerged by the owner.

## 2026-11-28 — From `docs/HANDOFF.md`, moved after pull requests #26 and #27 (word for word): one of its "Latest merges"

- `e0446fe` (2026-11-27), pull request #20, **F-329-2**: the Worker's AER job takes the load lock, with the migration `petro.migrations_applied()`. One design review, the full review and one verification, all approving: round 2 of 3, nothing serious, 161,843 Codex tokens (`docs/reviews/F-329-2.md`); one finding to F-330, one to F-328. The owner approved by comment and label on the switch-over day, after `PETROLEUM_LOADS` was `locked`, and merged; Deploy run 21 passed, the migration applied.

## 2026-11-28 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-331 (word for word): two of the handoff's "Latest merges"; the tracker's rows of F-330 and F-331 as they stood

- `adb7815` (2026-11-27), pull request #19, **F-329** (1 of 3): the eleven loader workflows, still off, measure this database only and name one secret; the owner's steps on the switch-over day written down. One design review, the full review (two findings, one a security finding about the old Worker keeping its way into the database, both about the owner's steps) and one verification, which approved: round 2 of 3, 189,865 Codex tokens (`docs/reviews/F-329.md`). The owner approved by comment and label and merged by hand (the label had to be removed and added again: a comment does not start the `Merge policy`, so the comment comes first); Deploy run 20 passed.
- `1270729` (2026-11-27), pull request #17, **F-323-2**: the eleven loaders here open their writes under the load lock and compare a fingerprint of the applied migrations; their workflows, kept off, hand it on. One design review, the full review and one verification: round 2 of 3, nothing serious, 263,778 Codex tokens (`docs/reviews/F-323-2.md`); two small findings left for F-328. The owner approved by comment and label and merged by hand; Deploy run 18 passed.

| F-330 | A monthly rig archive counts as kept once one of its day files is stored (`aerArchiveMonthsKept`), so a run that stops part-way through an archive (a database error, or, since F-329-2, a migration landing in the middle) never fetches the rest of that month. The month should count only when every day file was kept, or the rest be fetched again. From F-329-2-D1-01. With it, an observation of F-329-2's round 2: the write that marks a reading unreadable ignores every refusal (`aer-lists.ts`, `.catch(() => undefined)`), so a migration first noticed there ends the run only at the job's next transaction. High (the Worker), section E | Under way: pull request on `claude/f-330-archive-months` (`docs/reviews/F-330.md`); no migration. **Before the next migration** now that the job's schedule is on (F-329-3-R1-03) |
| F-331 | **The Petrinex loader keeps the production months already loaded.** Each run deletes `petro.well_production` and reloads only the current year and the four before it, so the first run after a year turns drops a year for good (`scripts/load-petrinex.js`; `AGENTS.md` rule 8). From F-329-3-D1-01. **The owner's answer (2026-11-27): keep every version.** A run adds a version only for a month that changed, is new, or has left the file; nothing is updated or deleted, the database refusing both; screens show each month's latest version. Needs a migration, so after F-330. High (a loader, the database, the Worker), section B; then its workflow switched on (governance, F-331-2) | Under way: design review, full review and one verification done; the last verification next (`docs/reviews/F-331.md`). Before the first load of 2027; its workflow stays off until then (F-331-2) |

## 2026-11-28 — From `docs/FEATURES.md`, the rows of F-314, F-319, F-324, F-327, F-323, F-318 and F-316, moved with F-331 (word for word)

| F-314 | Supabase's default access to new objects in the `public` schema closed for its API roles; the browser tests brought up to the map home page | Done: pull request #2, `d344123`, 2026-11-26 (`docs/reviews/F-314.md`). The full row is in `docs/CHANGELOG.md` |
| F-319 | The rules brought in line with 2026-11-26 (the deploy on, `main` protected, where the work is done). Governance | Done as **F-319-2**: pull request #11, `8075c71` (`docs/reviews/F-319-2.md`). The full row: `docs/CHANGELOG.md` |
| F-327 | CI made faster without dropping a check: two jobs side by side (`code`, `database`) and `check` after them. Governance | Done: pull request #14, `0c8a81d`, 2026-11-27 (`docs/reviews/F-327.md`). Not built: skipping the database and browser steps for documents only (its own item if the owner wants it). The full row is in `docs/CHANGELOG.md` |
| F-324 | A review loop that ends: one full review, then at most two verifications; only serious findings block. Governance | Done: pull request #12, `fcc2e0a` (`docs/reviews/F-324.md`). Deferred: F-325, F-326. The full row: `docs/CHANGELOG.md` |
| F-323 | A migration and a load never overlap: one lock in the database (`docs/AI_WORKFLOW.md` §11.6). Governance | Done: pull requests #16 (`41f2470`) and #17 (`1270729`, F-323-2), 2026-11-27. The full rows: `docs/CHANGELOG.md` |
| F-318 | The Claude and Codex review loop made reliable (the owner, 2026-11-26). Governance. Two pull requests: the rules first, then F-318-2 (the prompt's lessons, the two small findings owed from #5, the runner's first real run) | Under way: the rules are done, pull request #5, `7db3a39`, 2026-11-26 (`docs/reviews/F-318.md`). F-318-2: to do. The full row is in `docs/CHANGELOG.md` |
| F-316 | The `Merge policy` check made to run here (its fetch of `main` without credentials fixed). Governance | The fix is done: pull request #4, `062a071`, 2026-11-26 (`docs/reviews/F-316.md`). Still to do: the test its one open finding asks for, F-316-R7-01 (the lookup given a ref that is not a commit); the check seen refusing on test pull requests (step 1.4). The full row is in `docs/CHANGELOG.md` |

## 2026-11-28 — From `docs/FEATURES.md`, "Next", items 1 and 2, moved with F-331 (word for word)

1. **F-314: done** (the table above).
2. **The merge procedure, recorded: done** as F-319-2 (the table above); how the question stood is in `docs/CHANGELOG.md`.

## 2026-11-27 — From `docs/FEATURES.md`, "Waiting for the owner", item 5, moved with F-331 (word for word)

5. **The switch-over day (F-329): the owner's steps, in this order.**
   - (a) and (b): **done by the owner on 2026-11-27** (the other repository's loader workflows disabled, its Worker's AER job removed and deployed; then `PETROLEUM_LOADS` set to `locked`). Claude cannot see either; nothing is started by hand in the other repository afterwards. The steps as written: `docs/CHANGELOG.md`.
   - (c) and (d): **done by the owner on 2026-11-27** (the address pointed at this Worker; the old Worker's oil and gas routes and connection removed, the passwords of `petro_api` and `postgres` changed and put into the Cloudflare connection and the secret `PETROLEUM_STAGING_DB_URL`). Claude cannot see them; the next deploy and the next load show whether the secret is right. The steps as written: `docs/CHANGELOG.md`.
   - **Answered (the owner, 2026-11-27; F-329-D1-03):** `petroleum-staging` is in its own Supabase organization, `petroleum`, which the owner moved it to, so its size limit is its own and the loaders' 450 MB cap on this database alone stands. Claude cannot see the organization.

## 2026-11-27 — From `docs/HANDOFF.md` and `docs/FEATURES.md`, moved after F-329-3 (word for word): the handoff's switch-over line, two of its "Latest merges" and its next task; the tracker's row of F-329 and steps (c) and (d) of the day

- **The switch-over (2026-11-27, F-329):** the owner reports the other repository's loader workflows disabled and its Worker's AER job removed and deployed (step (a)); Claude cannot see either. F-329-3 switches on here the AER job's schedule and seven loaders; Petrinex, prices, frac and land sales stay off until fixed (F-331 to F-334). Still the owner's: the address (c) and the old platform's way into the database with the two passwords (d).

- `ebf1428` (2026-11-27), pull request #18: the tracker and the handoff, documents only: the switch-over (F-329) next, with the owner's answers; F-323 done; pull request #17 recorded.
- `41f2470` (2026-11-27), pull request #16, **F-323**: a migration and a load kept apart by a lock in the database. One design review (two serious findings, which changed the design), the full review (one serious finding: no value for a pause) and one verification, which approved: round 2 of 3, 186,133 Codex tokens (`docs/reviews/F-323.md`). The owner approved by comment and label and GitHub merged; Deploy run 16 passed, its new migration step with nothing pending.

**F-329-3** (`docs/reviews/F-329-3.md`), the last pull request of the switch-over: after its merge, the deploy seen to pass and the first AER run here (14:15 or 22:15 UTC) seen to have reached the database; if either fails, the owner is told at once and the fix is its own pull request. Then the owner's steps (c) and (d) (the tracker, "Waiting for the owner", item 5). Then the four loaders held off, each fixed and switched on by its own pull request: **F-332** (prices; its schedule's next day would have been 1 December), **F-333** (frac), **F-334** (land sales), **F-331** (Petrinex, before the first load of 2027). **F-330** before the next migration.

| ID | What | Status |
|---|---|---|
| F-329 | **The switch-over (the owner, 2026-11-27).** The loading moves here and the other repository stops writing to the database. Governance, three pull requests: (1) the loader workflows measure this database only; (2) **F-329-2**, the Worker's AER job takes the load lock; (3) **F-329-3**, switched on: the job's schedule and seven loader workflows (the licence lists daily, six by hand), with `AGENTS.md` rule 10; every loader's `psql` prints an error's code only. **Not switched on (the owner, 2026-11-27, on Codex's reviews of F-329-3):** Petrinex, prices, frac and land sales, until F-331 to F-334. Done only when, after the merge of (3), the deploy has passed and one scheduled AER run is seen to have reached the database (F-329-3-D1-05) | Under way. (1) done: pull request #19, `adb7815`. (2) done: pull request #20, `e0446fe`, 2026-11-27, after the owner's steps (a) and (b); Deploy run 21 applied the migration. (3) is this pull request (`docs/reviews/F-329-3.md`). The earlier rows: `docs/CHANGELOG.md` |

   - (c) `map.torvenco.com` pointed at this Worker.
   - (d) **The old platform loses its way into this database, and the passwords change** (F-329-D1-02, F-329-R1-02). Two logins are involved. The old Worker reads this database as `petro_api`, through the same Cloudflare connection (Hyperdrive) this Worker uses, so changing only the `postgres` password would leave the old map and its routes working at the old Worker's own address, under the other platform's sign-in. So, in this order: the old Worker's oil and gas routes and its connection to this database are removed in the other repository and that Worker is deployed (the database half of step 8, done this day); the password of `petro_api` is changed and put into that Cloudflare connection, which only this Worker now uses; the password of `postgres` is changed and at once put into this repository's secret `PETROLEUM_STAGING_DB_URL` (environment `staging`; `docs/SETUP.md`), which the deploy and every loader sign in with. Then checked: the old Worker's own address no longer shows the map or its data, this site still does, and the next deploy passes.

## 2026-11-27 — From `docs/FEATURES.md`, "Changes (strict review)", the rows of F-320 and F-321 as they stood, moved with F-329-3 (word for word)

| ID | What | Status |
|---|---|---|
| F-320 | How Claude asks for a merge, made one operation that can only switch automatic merging on and never merges at once, in a terminal and in a cloud session alike; the merge guard (`.claude/hooks/guard-merge.js`) taught to refuse anything else and to cover the request a cloud session makes, with its two safeguards. From F-319's four final reviews (F-319-D1-01, F-319-D1-03, F-319-R1-02, F-319-R2-01, F-319-R3-01): `gh pr merge --auto` merges at once when the checks have already passed, or pass while the guard is still asking GitHub its questions; a cloud session's GitHub tool is not seen by the guard. Governance (a rules file), with tests | To do, after F-319 |
| F-321 | `/start` begins from GitHub (the owner, 2026-11-26: "I just want to make sure we fix this potential error"): a script that `/start` runs first, with a test for each case F-319-2's reviews found in the written step. It fetches GitHub's branches into `refs/remotes/origin/*` only, whatever the clone's fetch mappings (`--refmap=`), touching no tag (`--no-tags --no-prune-tags`) and dropping branches deleted on GitHub; pins the commit of `refs/remotes/origin/main` by its full name and uses that one commit for every read, for the unlock check and for the new branch; stops if the fetch fails or gives no commit; and stops and asks, changing nothing, when there are uncommitted or untracked files (`git status --porcelain=v1 --untracked-files=all`) or the checked-out commit, on a branch or detached, is on no branch of GitHub. From F-319-2-D1-01, -R1-01, -R2-01, -R2-02, -R3-01, -R3-02. Governance (`.claude/`) | To do, after F-319-2; until then a session on the owner's computer is told to fetch first |

## 2026-11-27 — From `docs/FEATURES.md`, "Changes (strict review)", the rows of F-319, F-323, F-324 and F-329 as they stood, moved with F-329-3 (word for word)

| ID | What | Status |
|---|---|---|
| F-319 | The rules brought in line with 2026-11-26: the deploy is on; `main` protected and automatic merging allowed; where the work is done. Governance | Done as **F-319-2**: pull request #11, `8075c71`, 2026-11-26 (`docs/reviews/F-319-2.md`); its one open finding, F-319-2-R6-01, is F-323's. The full row is in `docs/CHANGELOG.md` |
| F-323 | A migration and a load never overlap: one lock in the database that every new migration and every loader here takes; the deploy refuses a pending migration unless `PETROLEUM_LOADS` is `locked`; a pull request with a migration waits for the owner (`docs/AI_WORKFLOW.md` §11.6). Governance | Done: pull requests #16 (`41f2470`) and #17 (`1270729`, F-323-2), 2026-11-27; `docs/reviews/F-323.md`, `docs/reviews/F-323-2.md`. The other repository's loaders were not changed: F-329 replaces that step. Full rows: `docs/CHANGELOG.md` |
| F-324 | A review loop that ends: one full review per pull request, then checks of the fixes only; only serious findings block; a hard stop at three rounds (`docs/REVIEW_LOOP_FIX_PLAN.md`). Governance | Done: pull request #12, `fcc2e0a`, 2026-11-26 (`docs/reviews/F-324.md`). Deferred: F-325, F-326. The full row is in `docs/CHANGELOG.md` |
| F-329 | **The switch-over (the owner, 2026-11-27: now).** The loading moves here and the other repository stops writing to the database. The owner's answers: the loaders run before their review sections, as the decision of 2026-11-26 says (each loader stays unreviewed until its audit); owner-only mode waits; the old repository's own changes are made by the owner in a session of that repository; the secret `PETROLEUM_STAGING_DB_URL` is in this repository's environment `staging`. Governance, three pull requests: (1) the loader workflows, still off, measure this database only; (2) **F-329-2**, the Worker's twice-daily AER job takes the load lock: its login `petro_api` cannot read the migration history, so a migration adds `petro.migrations_applied()`, which answers the fingerprint, granted to it; (3) **F-329-3**, everything switched on in one pull request: the job's schedule, the eleven loader workflows (three scheduled: licences, prices, frac), and `AGENTS.md` rule 10 changed to say so (F-329-D1-04). The owner's steps on the day: "Waiting for the owner", item 5 | Under way. (1) done: pull request #19, `adb7815`, 2026-11-27 (`docs/reviews/F-329.md`). (2) is this pull request (`docs/reviews/F-329-2.md`): it has a migration, so it is approved only after steps (a) and (b) of the day. **`PETROLEUM_LOADS` is not set** (the owner removed it on 2026-11-27): the deploy refuses any pending migration |

## 2026-11-27 — From `docs/FEATURES.md`, "Waiting for the owner", item 5, steps (a) and (b), moved with F-329-3 (word for word)

   - (a) **The other repository stops writing** (F-329-D1-01): every loader workflow there disabled (a schedule switched off still leaves "Run workflow"), and the old Worker's twice-daily AER job taken out and that Worker deployed (Cloudflare → the old Worker → Settings: no schedule listed). **Then wait:** that job starts at 14:15 and 22:15 UTC and nothing in GitHub shows whether a run of it is still going, so step (b) comes no sooner than one hour after its last start, and only when the other repository's Actions tab shows no load running or queued. Nothing there is started by hand afterwards.
   - (b) **Only after (a):** in this repository, the variable `PETROLEUM_LOADS` set to `locked` (Settings → Secrets and variables → Actions → Variables → New repository variable). It is not set today (the owner removed it on 2026-11-27).

## 2026-11-27 — From `docs/HANDOFF.md`, moved with F-329-3 (word for word): two lines of "Status", four of "Latest merges", and "Next exact task"

- **The other repository** keeps the old map, its loaders and the AER fetch, into the same database, until the owner switches over. This Worker has no schedule.
- **A migration and a load (F-323, done 2026-11-27):** every new migration and every loader here takes one lock in the database; the deploy refuses a pending migration unless the repository variable `PETROLEUM_LOADS` is `locked`; a pull request with a migration waits for the owner's approval (`docs/AI_WORKFLOW.md` §11.6). **The variable is not set:** the owner set it to `locked` on 2026-11-27 and removed it the same day, because the other repository's loaders still run and do not take the lock. Until it is set the deploy refuses any pending migration, so no pull request with a migration is merged. Setting it again is one of the owner's steps on the switch-over day, after the other repository's schedules are off (the tracker, F-329).

- `95bb84e` (2026-11-27), pull request #15: the handoff and the tracker, documents only: F-327 (pull request #14) recorded.
- `0c8a81d` (2026-11-27), pull request #14, **F-327**: CI as two jobs side by side (`code`, `database`) and `check` after them, which passes only when both ended in success; the required check keeps its name. On the pull request's head `47ee1f6` CI took 5 min 13 s (about 9 minutes before); on `main` 4 min 12 s (CI run 59). One design review, the full review and two verifications, the last approving: round 3 of 3, three small findings, all fixed, 131,581 Codex tokens (`docs/reviews/F-327.md`). **The first governance approval by comment and label:** the owner posted the line and added the label, `Merge policy` turned green, and the owner pressed the merge button, because the cloud session's GitHub tool switches automatic merging on only while a check is pending and none is red (F-320). Deploy run 15 passed.
- `6d0c170` (2026-11-26), pull request #13: the tracker and the handoff, documents only: F-327 added (CI made faster); F-324 (pull request #12) recorded.
- `fcc2e0a` (2026-11-26), pull request #12, **F-324**: a review loop that ends. One design review (seven findings, two serious, which the owner decided), the full review (three findings, fixed) and one verification, which approved: round 2 of 3, 239,806 Codex tokens (`docs/reviews/F-324.md`). `check` passed on its head `ba1d1d6`; `Merge policy`, still the old rules, was red, and the owner merged it with the ruleset off, once. Codex's automatic review found nothing.

**F-329, the switch-over** (the owner, 2026-11-27: now): the tracker's row gives the order, the owner's answers and the owner's steps on the day ("Waiting for the owner", item 5). **F-329-2** (the Worker's AER job under the load lock, `docs/reviews/F-329-2.md`) is open: it has a migration, so the owner approves it only after the other repository has stopped writing and `PETROLEUM_LOADS` is `locked`. Next, **F-329-3**: everything switched on in one governance pull request (the job's schedule in `apps/api/wrangler.jsonc`, the eleven loader workflows moved to `.github/workflows/`, `AGENTS.md` rule 10), prepared and reviewed before the day. Also owed to the owner before the day: what to ask for in the other repository's session (its loader workflows disabled, the old Worker's AER job, oil and gas routes and database connection removed).

## 2026-11-27 — From `docs/FEATURES.md`, "Changes (strict review)", the rows of F-314, F-316, F-327 and F-329 as they stood, moved with F-329-2 (word for word)

| ID | What | Status |
|---|---|---|
| F-314 | Close Supabase's default access to new objects in the `public` schema for its API roles (anon, authenticated, service_role); CI's one failing database test, `petro_schema` test 14. Also the browser tests brought up to the map home page (`C-08`) | Done: pull request #2, `d344123`, 2026-11-26; `docs/reviews/F-314.md` (Codex's final review round 4 approved). After the deploy the owner's read-only hosted check passed and the owner signed in and opened Team |
| F-316 | The `Merge policy` check on GitHub has never run here: its workflow stops at a `git fetch` of `main` made without credentials, which a private repository refuses (`.github/workflows/merge-policy.yml`), so it is red on every pull request whatever the review record says. Fix the fetch, then show the check passing and refusing on test pull requests (step 1.4). Governance. Its own pull request shows red too: the check runs `main`'s copy | The fix is done: pull request #4, `062a071`, 2026-11-26; `docs/reviews/F-316.md` (seven final reviews, none approving; the owner accepted the one finding left, F-316-R7-01, and merged by hand). Still to do: the test that finding asks for (the lookup given a ref that is not a commit); the check seen refusing on test pull requests (step 1.4). It was seen passing on pull requests #6 to #9 |
| F-327 | CI made faster without dropping a check (the owner, 2026-11-26): two jobs at the same time, `code` (format, lint, typecheck, the unit and gate tests) and `database` (the database, API database and browser tests), and the job `check` after them, so the required check keeps its name. Governance (the CI workflow) | Done: pull request #14, `0c8a81d`, 2026-11-27; `docs/reviews/F-327.md` (three rounds, the last approving). About 5 minutes instead of 9. Not built, settled in its plan: skipping the database and browser steps for documents only (it changes what is checked; its own item if the owner wants it), and fewer Supabase services |
| F-329 | **The switch-over (the owner, 2026-11-27: now).** The loading moves here and the other repository stops writing to the database. The owner's answers: the loaders run before their review sections, as the decision of 2026-11-26 says (each loader stays unreviewed until its audit; `AGENTS.md` rule 10 is changed to say so by the pull request that switches them on, F-329-D1-04); owner-only mode waits. Governance, several pull requests, in order: (1) the loader workflows, still off, no longer sign in to the other platform's database to measure it (`SUPABASE_STAGING_DB_URL`): the size guard measures this database only; (2) the Worker's twice-daily AER job takes the load lock: its login `petro_api` can take the lock but cannot read the migration history (checked locally, 2026-11-27), so a migration adds a function that answers the fingerprint, granted to it; then its schedule goes on; (3) the loader workflows are switched on (the three scheduled: licences, prices, frac). The owner's steps on the day: "Waiting for the owner", item 5. The first version of this row is in `docs/CHANGELOG.md` | Under way: (1) is this pull request (`docs/reviews/F-329.md`). **`PETROLEUM_LOADS` is not set (the owner removed it on 2026-11-27):** the deploy refuses any pending migration, the safe state while the other repository still writes without the lock. So (2), which has a migration, is approved only after steps (a) and (b) of the day |

## 2026-11-27 — From `docs/FEATURES.md`, "Changes (strict review)", the rows of F-318 and F-329 as they stood, moved with F-329 (word for word)

| ID | What | Status |
|---|---|---|
| F-318 | The Claude and Codex review loop made reliable (the owner, 2026-11-26: top priority, before item 2). F-316 took a design review and seven final reviews for a twelve-line change; rounds 2 to 7 each raised one or two small (P3) findings, most about the wording of the review's own record. "Next", item 3 lists the lessons. Governance. The owner's answers, 2026-11-26: a final review of a high-risk or governance change may pass with only small (P3) findings left, as a normal one already does; the review's own record and the plan are kept out of what Codex reviews. Two pull requests: the rules first (F-318), then F-318-2. The owner, 2026-11-26, later: the work is done on the owner's computer, driven from the phone too (Remote Control), where the runner calls Codex itself, as it did in the other repository; so F-318-2 is the prompt's lessons, the two small findings owed from #5 and the runner's first real run, and no longer a prompt for a round run by hand | Under way: the rules are done, pull request #5, `7db3a39`, 2026-11-26 (`docs/reviews/F-318.md`; Codex's final review approved, two small findings accepted and owed in F-318-2). F-318-2: to do |
| F-329 | **The switch-over (the owner, 2026-11-27: now).** The loading moves here and the other repository stops writing to the database. The owner's answers: the loaders run before their review sections, as the decision of 2026-11-26 says (`AGENTS.md` rule 10 changed to say so; each loader stays unreviewed until its audit); owner-only mode waits. In order: (1) the loader workflows lose their check of the other platform's database size (`SUPABASE_STAGING_DB_URL`), measuring this project only; (2) the Worker's twice-daily AER job takes the load lock: its login `petro_api` can take the lock but cannot read the migration history (checked locally, 2026-11-27), so a migration adds a function that answers the fingerprint, granted to it; then its schedule goes on; (3) the loader workflows are switched on (the three scheduled: licences, prices, frac). The owner, the same day: the schedules off in the other repository, `map.torvenco.com` pointed here, the database password changed. Governance, several pull requests | To do, next. **`PETROLEUM_LOADS` is already `locked` (the owner, 2026-11-27) while the other repository's loaders still run without the lock:** no pull request with a migration is approved before those schedules are off |

## 2026-11-27 — From `docs/FEATURES.md`, "Next", item 3, moved with F-329 (word for word)

3. **F-318, the Claude Code and Codex loop made reliable** (governance; **first, before item 2**, the owner, 2026-11-26). Lessons of 2026-11-26:
   - The review prompt the runner builds (`.claude/skills/codex-review/run-review.js`, `prompt-template.md`) gains what versions 3 to 5 of F-314's prompt added by hand: it says it is a review of the pull request, not of the brief; Codex fetches the branch and checks out the exact head; it verifies the head, a clean tree, the merge base and `origin/main`; evidence is read from the pinned commit (`git show`, `git grep`), not the working tree; earlier findings not verified fixed block approval; a `blocked` answer when the snapshot is wrong.
   - No longer needed, since the runner calls Codex itself, on the owner's computer or in a cloud session after the owner's one-time sign-in code (`docs/HANDOFF.md`, Status): the owner's written steps for a round run by hand. Codex's saved cloud environment, set up on 2026-11-26, is not used by the loop; the owner may delete it.
   - Claude's own environment able to run the browser tests and the local Supabase before pushing, so CI is not the first place they run. **Done on 2026-11-26:** with the two download addresses of the images allowed in the environment and the Supabase command installed, a cloud session started the local database and passed the database tests (558), the API's database tests (64) and the browser tests (16). Earlier that day: Docker starts there by hand, but the local Supabase's images could not be fetched (Docker Hub's limit on anonymous downloads; the two other registries' download hosts are not allowed by the environment's network settings).
   - More lessons, from F-314's rounds 2 to 4: the prompt first finds the repository's folder (Codex may start one folder above it); the round number comes from the register, not from the machine's own state; the answer's format is written into the prompt; every document in the pull request is checked for stale lines before a round (since F-318 a small finding left by a final review no longer blocks it); the gate never passes a high-risk change with an accepted P2, so an unfixed gap passes only on Codex's own ruling that it is pre-existing, and is otherwise escalated to the owner by the rules (`codex-review` skill, section 6), never merged around; marking a draft pull request ready starts a review by Codex's GitHub connection, outside the rounds.

## 2026-11-27 — From `docs/HANDOFF.md`, "Latest merges", moved with F-329 (word for word)

- `8075c71` (2026-11-26), pull request #11, **F-319-2**: the deploy, the protected `main` and where the work is done, recorded in the rules; with it the plan for F-324 (`docs/REVIEW_LOOP_FIX_PLAN.md`) and the items F-320 to F-324. Two design and six final reviews, none approving (`docs/reviews/F-319-2.md`); the owner merged it with the ruleset off and switched it on again (`docs/DECISIONS.md`, the entry "F-319-2 merged by the owner with the ruleset off"). One finding left open, F-319-2-R6-01, for F-323.
- `6c62e7d` (2026-11-26), pull request #9: the handoff and the tracker, documents only: Codex reviews in a cloud session after a one-time sign-in code. Merged by GitHub by itself; Codex's automatic review found nothing.
- `3efe4b1` (2026-11-26), pull request #8: the tracker and the handoff, documents only: `/start` to fetch from GitHub first (item 2); #7 recorded. Merged by GitHub by itself; Codex's automatic review found nothing.
- `5651b87` (2026-11-26), pull request #7: the handoff and the tracker, documents only: `main` protected and automatic merging allowed. **The first pull request GitHub merged by itself,** three seconds after `check` passed on its head `7ea5191`, `Merge policy` already green; Codex's automatic review found nothing.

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

## F-475-3 and F-475-4 records (moved word for word from `docs/items/F-475.md`)

- Build it: "F-475-3 built it" (the owner, 2026-12-05; scope: Show as, Planned lines and the lit leg, in apps/console)
- **F-475-3 built:** Show as, Planned lines, legs, the lit leg.
- Build it: "F-475-4 built it" (the owner, 2026-12-06; scope: the shading)
- **F-475-4 built, whole:** "Shading when zoomed out", per workspace, on by default, with Dots and Legs: a heatmap of the loaded wells' surface holes, full to zoom 7.3, gone at 7.8; marks give way, except licensed, drilling and the picked well; a faded mark is no hit. Not checked: the real map's look, Satellite, phone width.
- Build it: "F-475-5 build it" (the owner, 2026-12-06; scope: 5a, the Formations layer on made-up records, apps/console)
- **F-475-5a built, whole:** the Formations layer on made-up records: a row, a legend group, an editor (22 formations, Zones), outlines and soft zones. Add a layer stays not built; counts and ticks are 5b. Not checked: the real map, Satellite, phone.
- Build it: "F-475-5b build it" (the owner, 2026-12-06; scope: 5b, pool and zone ticks limit the wells, apps/console, made-up records)
- **F-475-5b built:** under a formation that is on, "Zones" and "Pools" ticked lists with "Show all"; the ticks limit the wells of the map, the legend's counts, the table and the filters' counts through one more filter (`limit`), after the person's own; a zone or pool not held fails closed; ticks are kept per workspace and mark it not saved; the made-up wells carry `formation` (the first outline holding the surface hole), zone counts are of the wells in view. Not checked: the real map's look, Satellite, phone width.
- Build it: "F-475-5c build it" (the owner, 2026-12-06; scope: 5c, the files)
- **F-475-5c built:** the console's Formations layer reads the 22 outline files from the app's own public folder (`formations/files.ts`; a known key only, same origin, checked whole before it is kept, a refusal or a file not outlines fails that formation alone); zones are "not available" from a file until the wells route supplies them (G8); the date line says the load date is not recorded, and each group's note carries its release or version and the Survey's caveat; the dev server serves the files. The other layers stay on made-up records, so the ticks limit made-up wells by the real outlines' keys. Not built: the wells route itself (no real wells source in the console yet). Not checked: the real map's look.
