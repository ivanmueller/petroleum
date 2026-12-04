# Design records of the screens (F-438)

**Withdrawn for new screens** (the owner, 2026-12-04, F-455): a screen of the new app is drawn as a live mock-up on a canvas and recorded in its item (`docs/DESIGN_REFERENCES.md`, "A screen, from the mock-up to the build"). This form and the records beside it (`map.md`, `frame.md`, `look/`) are history of `apps/web` and nothing in them is reused.

One file for each screen that is redesigned, `docs/design/screens/<screen>.md` (`map.md`, `home.md`): what was studied in the design references before the screen was drawn, what it was decided to offer, what the owner chose, and, once it is built, where each of its components came from. `docs/DESIGN_REFERENCES.md`, "A screen's design record", says when each part is written and why; this file is the form.

A pull request that builds a screen names its record in its register: `- Design record: docs/design/screens/<screen>.md (finishes the screen)` or `(in part)` (the `codex-review` skill, section 0).

The rules of `docs/DESIGN_REFERENCES.md` hold in a record too. A picture is named by its file (`felt/layer-list-with-legend.png`) and never put into the record. A screen follows its anchor picture closely and takes nothing that is the other product's own (point 4): a record describes a pattern in our own words. Nothing in a reference is a fact about the data. A record holds no real record (a well, a company, a person, a price): examples are made up.

A component used by several screens (a table, a side panel) is studied in the record of the first screen that needs it, and later records point there.

## The form

```markdown
# Design record: <the screen>

- Item: F-<n>
- Job: <what a person comes to this screen to do, from the specification, with its section>

## 1. Anchor picture and study

Written from the references' entries and pictures, before the old screen's code is read.

| Anchor picture (file) | For | What is followed | Read from it: text sizes and weight, row heights, spacing, panel widths, where colour is used | The owner's agreement, with its date |
|---|---|---|---|---|

One for the screen, at most one more for each large piece. Agreed before anything is drawn.

| Piece | Reference (second look) | Pictures looked at | How the reference organizes it | Taken | Left |
|---|---|---|---|---|---|

A tag with no picture is named here.

## 2. Scope

What the references offer a person for this job, and what the specification and the owner's recorded decisions say the screen holds, whether or not the old screen had it.

| What a person can do | Seen in, or asked for by | Today | Decision | Reason |
|---|---|---|---|---|

Today: works, partly, or not built. Decision: drawn and built now; drawn now and built by F-<n>; or left out. "Not built" is not a reason.

## 3. Kept from the old screen

Read from the old screen once, after 1 and 2.

| Kept | Where it is today |
|---|---|

What it can do; which thing a click picks first; what each colour means; each layer's date; the data's warnings.

## 4. Questions for the owner

| Question | Recommendation | The owner's answer, with its date |
|---|---|---|

## 5. Directions

Each direction in a few lines: what leads the screen, where each piece sits, what opens from where, what it took from which reference, and the palette and type it is drawn in (the tokens' as they are, or read from the anchor: `docs/DESIGN_REFERENCES.md`, "The tokens' colours"). Each was shown to the owner beside its anchor picture, in one picture. Then, before any code: the direction the owner chose, on a line of its own that the evidence check reads (F-439), `- Chosen: <the direction, in a few words> (the owner, YYYY-MM-DD)`, and the scope as decided.

Departures from the chosen direction found when the build is compared with it: each put right, or agreed with the owner, with its date.

The built screen beside its anchor picture and the chosen drawing, shown to the owner: `- Close enough to its anchor, and plainly our own: <the owner's words> (the owner, YYYY-MM-DD)`. The screen is not done before this line is filled; part 6's last column says what makes it our own.

## 6. Where each component came from

Written when the screen is built, and given to the owner in the chat in plain words.

| Component | File | Reference | Picture | What was taken | What is our own, or differs, and why |
|---|---|---|---|---|---|
```
