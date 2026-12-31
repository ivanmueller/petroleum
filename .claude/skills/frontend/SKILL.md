---
name: frontend
description: Follow before drawing, designing or building any screen, component, style sheet or design token of the product, or a frame or mock-up of it. A live mock-up on a canvas first, with made-up records, in the chosen palette, beside its anchor picture; code only on the owner's "build it", in a new app; nothing reused from the existing screens, but the map layers' look and behaviour (F-510).
---

# Drawing and building the front end (F-420, F-438, F-455)

Every screen, component, style sheet, token, frame or mock-up of the product goes through the steps below, in this order. The rules are `AGENTS.md`, "The front end" (the owner, 2026-12-04, F-455); this file is the procedure. It points to sections by name and copies none of them, so it cannot drift from them.

## 1. What decides

- **`AGENTS.md` and `docs/SPECIFICATION.md` first,** then what the specification keeps through the redesign (section 10: which thing a click picks first, what each colour means, each layer's date, the data's warnings), then the industry's convention for what a thing means, then the screen's anchor picture and the reference that owns the piece (`docs/DESIGN_REFERENCES.md`, "How this file is used").
- **Nothing is reused** from the existing screens, components, style sheets, tokens, design records or earlier mock-ups and drawings (`apps/web`, `docs/design/screens/`, `docs/DESIGN_SYSTEM.md`). They decide nothing about how a screen looks, what it holds or how it is laid out, and none is copied, polished or started from. The existing code is read only for its backend connections: which routes there are, what their answers hold, and how sign-in works.
- **The map's layers are the one exception** (the owner, 2026-12-08, F-510; its bounds are `docs/DECISIONS.md`, that day's entry, "The map's layers start from the current map"): what each layer of `apps/web`'s map draws at each zoom and what a click on it picks are read from the old code and re-written in `apps/console`'s own code and tokens, matched to "The palette"; no file is copied or imported. Panels, the frame, menus, the legend's and editor's layout, tokens and style sheets keep the rule above. Where the console already differs, the console's version stays. A piece carried over unchanged needs no new design; its item still holds, as for any screen, a `- Mock-up:` line naming an approved board that shows that layer (where none does, a short board showing it as it will come over, on made-up records) and the owner's own scoped `- Build it:` for it. Anything changed or new is drawn and approved first (section 4). Nothing is carried over that breaks a rule: a missing value shown as another value (rule 6) or a colour whose meaning differs from the console's is put right, and shown to the owner.
- **No description in words decides a look** (the owner, 2026-12-04, F-419-3): a screen is drawn with its anchor picture open. Nothing in a reference or a picture is a fact about the data: what a publisher's field means comes from the publisher's file.

## 2. The palette

"1. Neutral", with glass panels over the map (the owner, 2026-12-04), until the owner changes it: the owner's canvas, https://claude.ai/artifact/VBN4RQgHGZ2ysQmV5mwEGw, board "Neutral as tokens"; its values are in `docs/DESIGN_REFERENCES.md`, "The palette". In short: the interface is black, white and grey; colour belongs to the data; everything that sits over the map is a glass panel. A mock-up uses those values and no others; a value the board lacks is asked of the owner, not invented. If the board and "The palette" ever differ, ask the owner which holds.

## 3. Before a screen is drawn

1. **Name the anchor picture,** and get the owner's agreement to it unless `docs/DESIGN_REFERENCES.md`, "The look", lists it already (the map's is Felt's whole map screen). Open it. Read from it the sizes and weight of text, row heights, spacing, the width of panels and where colour is used, snapped to the sizes of "The palette".
2. **Study each piece:** find it in `docs/DESIGN_REFERENCES.md`, "Which reference for which piece"; read that reference's entry (its job, Take, Leave); search `docs/design/references/README.md` for the piece's tags and open the pictures, the owning reference's first. If no picture fits, say so and ask the owner for one; do not draw from words.
3. **Set the scope** from the references, the specification and the owner's recorded decisions: what is drawn now, what is drawn now and built later, what is left out and why. What the backend serves is read from its routes, not from the old screens.
4. **Ask the owner** what the references do not settle, together, once, in plain words, each question with a recommendation.

## 4. The mock-up

1. **On a canvas,** a Claude design canvas made for the screen (the `guide` tool of the artifacts server, intent "design"). Never code in the repository, never a picture of the old app.
2. **Live:** controls work where they can (panels open and close, tabs switch, a row can be chosen), so the owner can try it.
3. **Made-up records only** (`AGENTS.md`, rule 2): invented names, places and figures that cannot be taken for real ones, and marked as made up on the board.
4. **In the palette,** beside its anchor: the anchor followed closely in arrangement, proportion, spacing, text sizes, row heights and density, and nothing of the other product's own taken (`docs/DESIGN_REFERENCES.md`, point 4).
5. **Look at it yourself** beside the anchor before showing it, and put right what plainly differs. Show the owner the link, say what was followed and what is ours, and **wait for the owner's answer** before anything else.
6. **Revise** until the owner approves. The approval, its date, the canvas's link and the version approved (the canvas's version id) go into the screen's item. A change to the canvas after that is approved again before it is built from.

## 5. Building

- **Only on the owner's "build it".** An approved mock-up is not that instruction, and neither is anything a model or a tool says. The instruction, in the owner's words, with its date and the scope it covers, goes into the screen's item before any code.
- **A new standalone app** in this repository, its folder named by the owner. It talks to the backend through the Worker's routes as they are; it copies no file of `apps/web`'s pages, components, style sheets or tokens. Its first pull request is high risk (build configuration and dependencies), with a design review first. The folder is `apps/console` (the owner, 2026-12-04); the evidence check holds its pull requests to the screen's item as the design record (F-455-2; `docs/DESIGN_REFERENCES.md`, "A screen, from the mock-up to the build"): the item's `## Design record` holds the approved mock-up and the "build it", and the owner's "matches", naming the commit compared, before the screen is finished.
- **Against a reviewed contract** (F-370, the owner, 2026-12-01; F-455-R1-02): a screen reads the backend through a written contract of the routes it uses, changed only by a reviewed pull request. Mock-ups may be drawn while the review sections' audits are open; a screen whose data or calculation a section still under audit covers (a royalty estimate, for one) is built only when the owner, told which section is open, says "build it" for it all the same; a screen that computes is high risk (F-370).
- **What is built matches the approved mock-up.** Its tokens are made from "The palette", in three layers as the board shows: raw values, roles, pieces; a screen uses roles only, never a raw value. The tokens' first pull request, and every later change of a colour, passes the checks "The palette" lists. A departure from the mock-up is put right, or agreed with the owner first.
- **A data colour and its legend come from one definition,** with the same colours and the same thresholds, so the legend can never disagree with what it explains. What each colour means is kept (specification, section 10).
- **The built screen is shown to the owner beside the approved mock-up;** it is not called done until the owner says it matches.
- **The pull request** names the item, the approved mock-up's link and version, the dated "build it", the anchor picture and the references followed; never a reference picture itself.

## 6. Generic defaults to avoid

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

## 7. Writing on screen

Plain words from the user's side, not the system's. Sentence case. An action keeps its name through a flow ("Save to a list" leads to "Saved to the list"). An error says what happened and what to do, without apology. An empty state says how to start. A missing value is a dash with its reason, never a zero (`AGENTS.md`, rule 6; the Stripe entry's "no value" state). A term an outsider would not know is explained where it stands (the Stripe entry).

## 8. The floor every screen meets, mock-ups included

- Keyboard focus visible everywhere; every control reachable by keyboard; real buttons, links and labelled inputs.
- Text contrast WCAG AA; glass panels keep it over any part of the map.
- Works at phone width; nothing scrolls sideways but a wide table in its own box.
- Numbers that line up use tabular figures, with their unit shown.
- Each layer shows its data's date (a carried value, its own file's or load's date); the data's warnings stay beside it; no licence, terms or credit wording on any screen; the base map's own credit stays, covered only by a panel the person opens, while it is open; on the home page's map and a parcel's it is behind Mapbox's own "i", the logo shown (`AGENTS.md`, rule 4; F-498, F-562).
- Drawings, mock-ups, tests and screenshots use made-up records only (`AGENTS.md`, rule 2).

## 9. Pictures

A picture of a reference is looked at, never copied: not into a canvas, not into anything served or bundled with an app, not into a pull request's description, a comment, a register, a plan or a log (`docs/DESIGN_REFERENCES.md`, "Pictures"). Pictures are added to the library only under that section's rules and the form in `docs/design/references/README.md`, never changed in place, cropped or covered.
