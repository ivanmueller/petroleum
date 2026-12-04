---
name: frontend
description: Follow before drawing, designing or building any screen, component, style sheet or design token of the web app (apps/web), or a frame or mock-up of the product. Starts from the design references and the screen's design record, not from the screen that is there; keeps to the tokens, and avoids generic defaults.
---

# Drawing and building the front end (F-420, F-438)

Every screen, component, style sheet, token, frame or mock-up of the product goes through the steps below, in this order. This file adds no rule of its own about what the product is or how it looks: it says where those are decided and in what order they are read. It points to sections by name and copies none of them, so it cannot drift from them.

## 1. What decides

The order when two sources disagree is `docs/DESIGN_REFERENCES.md`, "How this file is used", point 3: `AGENTS.md` and `docs/SPECIFICATION.md` first, then what the redesign keeps and the tokens' scales, then the industry's convention for what a thing means, then the reference that owns the piece, then the look brief. **The screen that is there today decides nothing about layout, grouping, order or what a screen offers** (the same point; the owner, 2026-12-04): a redesign is drawn from the references, not polished from the old screen. Nothing in a reference or a picture is a fact about the data (point 7): what a publisher's field means comes from the publisher's file.

## 2. Before a screen is drawn or built

The order is `docs/DESIGN_REFERENCES.md`, "A screen's design record"; the record's form is `docs/design/screens/README.md`. Steps 1 to 6 are done in the thread before any code.

1. **Does the screen have its design record** (`docs/design/screens/<screen>.md`)? If it does, with the owner's choice in it, build from it; a new component adds its rows to it by steps 2 to 4, and where it adds something the record's scope did not decide, or its place or behaviour was left open in the chosen direction, by steps 5 and 6 too: the owner's answer is in the record before the component is coded. If not, start one, and do not open the old screen's code yet.
2. **Study each piece.** Find the piece in `docs/DESIGN_REFERENCES.md`, "Which reference for which piece": its reference and its second look. Read that reference's entry: its job, Take, Leave; the second look's when the table names one. Search `docs/design/references/README.md` for the piece's tags (the list is under "Finding a picture"; for example `side-panel`, `filters`, `legend`, `table`) and open the matching pictures, those of the owning reference first. Each row's Take and Leave say what to follow in that picture. Write down how the reference organizes the piece. The Enverus pictures the owner gave are examples of what such tools show, not a look to follow (the note under "Finding a picture"). If no picture carries the tag, say which tag has none, and carry on from the reference's entry and its listed addresses; do not ask the owner for pictures.
3. **Set the scope from the references and the specification:** what the references offer a person for this screen's job, and what the specification and the owner's recorded decisions say the screen holds, each drawn and built now, drawn now and built by a tracker item, or left out with a reason. "Not built" is not a reason.
4. **Then read the old screen, once,** for what must be kept: what it can do, which thing a click picks first, what each colour means, each layer's date, the data's warnings. Not its layout.
5. **Ask the owner** what the references do not settle, together, once, in plain words, each question with a recommendation. Do not guess, and do not fill a gap from the old screen.
6. **Draw two or three directions** from the study, at least one that does not start from today's layout; the owner chooses, and the chosen direction and the scope as decided are written into the record before any code.
7. **A component that is built already** is the answer only where `docs/DESIGN_SYSTEM.md` names the reference it followed and its design record (point 5 of `docs/DESIGN_REFERENCES.md`). Otherwise it is redrawn from its reference with its screen. The tokens' type, spacing, heights and motion are used as they are; their colour, rounding and elevation values too, until a chosen direction changes them (section 4).

## 3. The direction

`docs/DESIGN_REFERENCES.md`, "The look", is the owner's decision and is read there, not here. In short: no one reference leads; the finish is Linear's kind (crisp, tight, restrained); panels docked with a thin border, and only what really floats drawn floating; compact where the work is done, regular on ordinary pages; dense where analysts work; corners slightly rounded and no shadow on what is attached; colour held back for the data; simple, never sparse or short on capabilities. Light theme by default. Each reference decides how its own piece works, drawn in that look; Felt keeps the map and not the look. Ideas are taken, nothing else: no name, logo, layout, artwork, icon, colour value or wording of another product (point 4).

## 4. Tokens and components

- **Interface styling uses the tokens only,** as `docs/DESIGN_SYSTEM.md`, "Rules for new screens", says: colour roles, type, spacing, radius, shadow and layers from `apps/web/src/styles/tokens/` through the Tailwind bridge. Never a palette step, a raw colour value, an arbitrary Tailwind value or an inline colour for interface styling.
- **The colour values can be reopened, the roles cannot** (`docs/DESIGN_REFERENCES.md`, "The tokens' colours"; the owner, 2026-12-04): a direction may be drawn in a palette of its own from the study, beside the current one, and with the firmer corners and shadows "The look" asks for. A drawing may explore them; what is built uses the tokens as they stand until the owner has chosen and a pull request of its own has changed them. If the owner chooses it, it becomes token values in a pull request of its own, never a colour written into a screen; what each colour means and the rule above stay. A pull request that changes colour values waits for the checks of F-443, as that section says. One that changes only rounding or elevation values does not wait: it is reviewed as every style sheet is, compares the look pictures of the screens as they stand before and after, and keeps keyboard focus visible.
- **Data encodings are kept together.** A colour or symbol that encodes a value on the map or in a chart (bands, ranges, statuses, categories) and its legend come from one shared definition, with the same colours and the same thresholds, so the legend can never disagree with what it explains. Where such colours live today outside the tokens, a change to one changes both in the same pull request; moving them into the tokens moves both together. What each colour means is kept through the redesign (`docs/SPECIFICATION.md`, section 10).
- **Components before new styles:** `apps/web/src/components/ui` first; a new component when a pattern repeats.
- **A new token or component** is added to the tokens and to `docs/DESIGN_SYSTEM.md` in the same pull request, so the design system stays the record of what is built.

## 5. Generic defaults to avoid

These are what a generated interface reaches for whatever the subject (after Anthropic's frontend-design guidance, fitted to this product). Each is a default, not a choice; use one only where the reference for the piece calls for it, and say so.

- Small all-capital labels (eyebrows) above headings and sections; a label above content that needs none.
- One word of a heading picked out in another colour, weight or italic.
- Numbered markers (01, 02, 03) on content that is not a sequence.
- Everything cut into identical cards, one radius and one soft shadow on all of them; cards inside cards.
- Gradient washes, glows and decorative backgrounds.
- A warm cream ground with a terracotta or clay accent; near-black with one acid-bright accent; a newspaper layout of hairlines and square corners.
- Metadata strung together with middle dots; labels built as "Word — fragment".
- Arrows appended to link and button text.
- A monospace face for small labels. Identifiers stay monospace, whole, as the Stripe entry says; nothing else does by habit.
- Emoji as icons.
- Motion nobody asked for: fade-and-slide on every section, hover motion on every card. Motion answers an act and shows what changed, and none under the reduced-motion setting.
- Colour as the only sign of a status, a change or a category: a word, a sign or a symbol as well.
- A big figure with a small label and a gradient as the default top of a page.
- Copy that sells or fills: "Unlock insights", "Powerful analytics", lorem ipsum.

## 6. Writing on screen

Plain words from the user's side, not the system's. Sentence case. An action keeps its name through a flow ("Save to a list" leads to "Saved to the list"). An error says what happened and what to do, without apology. An empty state says how to start. A missing value is a dash with its reason, never a zero (`AGENTS.md`, rule 6; the Stripe entry's "no value" state). A term an outsider would not know is explained where it stands (the Stripe entry).

## 7. The floor every screen meets

- Keyboard focus visible everywhere; every control reachable by keyboard; real buttons, links and labelled inputs.
- Text contrast WCAG AA in the light and night themes (the tokens' tests check the roles).
- Works at phone width; nothing scrolls sideways but a wide table in its own box.
- Numbers that line up use tabular figures, with their unit shown.
- Each layer shows its data's date (a carried value, its own file's or load's date); the data's warnings stay beside it; no licence, terms or credit wording on any screen; the base map's own credit stays (`AGENTS.md`, rule 4).
- Drawings, tests and screenshots of our own screens use made-up records only (`AGENTS.md`, rule 2).

## 8. Pictures

A picture of a reference is looked at, never copied: not into `apps/web/public/` or anything served or bundled with the app, not into a pull request's description, a comment, a register, a plan or a log (`docs/DESIGN_REFERENCES.md`, "Pictures"). Pictures are added to the library only under that section's rules and the form in `docs/design/references/README.md`, never changed in place, cropped or covered.

## 9. Look and compare (F-421)

A screen is not called done until it has been drawn and looked at beside its references.

1. Add the screen to the list in `tests/e2e/specs/look.spec.ts`, with what shows it has loaded (never a fixed wait).
2. Run `pnpm look`. It builds the current checkout, starts its own server (it refuses one already running) and saves a picture of each screen, desktop and phone, in `tests/e2e/look/`. It needs the local database of the browser tests (`README.md`, "Browser tests"); the pictures show only that database's made-up records and are never committed. Without a Mapbox token the home page shows its "not set up" notice in place of the map, and the picture's name ends `-no-map`: a map screen is compared only on a build with the token.
3. Open each picture, and beside it the reference pictures found by the piece's tags (section 2, step 2).
4. Write down what matches the reference's Take, what differs, and what in the Leave column was avoided. A difference from the Take is fixed, or said why it stays. Compare the screen with the chosen direction in its record too: a departure is put right, or agreed with the owner and recorded.
5. Fill the record's last part, "Where each component came from": every component of the screen, its reference, the picture, what was taken, what is our own. Give the owner the same in the chat, in plain words, when the screen is done.
6. The pull request names the pictures compared with and gives that account (section 10).

## 10. The pull request

A pull request for a screen or a component says, as `docs/DESIGN_REFERENCES.md`, point 6, requires: the screen's design record; the piece; the reference and the pattern it followed, or why it followed none; and the picture files it was compared with, by name, with what matched and what differed (section 9). A tag with no picture is named there too.
