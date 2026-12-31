# Design references (F-412)

The products the design draws on, and how. Read the part needed before a screen or a component is drawn or built: find the piece in "Which reference for which piece", then read that reference's entry. `docs/SPECIFICATION.md` says what the product is for; this file says where the design of each piece comes from; `docs/DESIGN_SYSTEM.md` records `apps/web`'s tokens and components, which are not reused (F-455).

**The list is the owner's (confirmed 2026-12-03).** Ten references (Macro since 2026-12-29); none leads every screen: each screen follows its own anchor picture ("The look"; the owner, 2026-12-04, F-419-3). Three are names of the specification's section 10 (Enverus, Stripe, Figma); five were added for pieces that had no owner (Felt, Linear, TradingView, GitHub, Carbon); Novi Labs took geoLOGIC's place on 2026-12-03 (the owner, F-418: its pictures are easier to come by). Bloomberg Terminal, the fourth name of section 10, was dropped on 2026-12-03 (the owner, F-419: TradingView is its newer form) and TradingView took its piece. "Considered and left out" says where geoLOGIC and Bloomberg went.

## How this file is used

1. **Each reference has one job.** The products disagree with one another. So each one is the authority for one part of the product and has no say in the others. Nobody averages them.
2. **A screen looks like its anchor picture** (the owner, 2026-12-04, F-419-3: the screens drawn from a brief in words "look nothing like Linear… Stripe… Felt"; two drawings made with the pictures open beside them were "much closer"; "write in a strict rule always to build from that agreed upon reference"). Words lose a look, so no description decides one, this file's included. Each screen has an anchor picture from the library, agreed with the owner before anything is drawn, and is drawn and built beside it ("The look"; "A screen, from the mock-up to the build", step 1). No one product leads every screen: the map's anchor is Felt's, a list's is Linear's, a record's or a table's is Stripe's. Each reference still decides how its own piece works.
3. **The order when things disagree** (the owner, 2026-12-04, F-438: the references lead the redesign, not the screens that were there before them): `AGENTS.md` and the specification; then what the redesign keeps (specification, section 10: which thing a click picks first, what each colour means, each layer's date; the data's warnings, rule 4) and "The palette"; then the industry's convention, wherever the question is what something *means* (a symbol, a unit, a term, a chart's axes); then the screen's anchor picture and the reference that owns the piece ("The look"). **Nothing of the existing screens is reused** (the owner, 2026-12-04, F-455; `AGENTS.md`, "The front end"): the screens that came with the copy, the home page and map frame built on them (F-426, F-427), their components, style sheets and tokens, and the design records and drawings made for them decide nothing about a screen's look, layout, grouping or order, or about what it offers. What the product can do is read from the backend's routes and the specification; what must be kept, from the specification's section 10.
4. **A screen follows its anchor picture closely, and takes nothing that is the other product's own** (the owner, 2026-12-04, F-419-3; before it, "ideas are taken, nothing else" kept every screen at a distance from the pictures). Followed, as closely as our own content allows: how the screen is arranged, the proportions of its parts, spacing, the sizes and weight of text, row heights, how dense it is, where colour is used and where it is not, how a panel sits on the page. Never taken: a name, a logo, artwork or an illustration, an icon of theirs, wording, a typeface they license, a colour value that is their brand's; and nothing is traced, cut out of a picture or copied as pixels. What a screen holds, its data and what it can do are ours (the specification; rule 6). **The finished screen stays plainly our own:** following a picture is not remaking the other product. Each record lists what is ours on the screen (its content, its data's dates and warnings, its colours' meanings, its own marks and words, whatever was arranged differently and why), and a screen that could be taken for the reference's product with our labels on it is sent back, by the owner or by the review. This file describes patterns in our own words and points at public pages. A picture of a reference's screen is for looking at, and is kept or shown only as "Pictures" below allows (F-417).
   **Macro is a leading reference** (the owner, 2026-12-29, F-546: "make it a higher priority reference"): for the sidebar, tabs and things open side by side it decides, and for any other part of the frame, a list or a side panel its pictures are opened first, beside those of the reference that owns the piece. Where they differ, the owner is shown both.
5. **A pattern is decided once, in an approved mock-up.** A screen is drawn first as a live mock-up on a canvas, with made-up records, and the owner approves it; it is built only on the owner's "build it", in a new app ("A screen, from the mock-up to the build"). `apps/web`'s components, and `docs/DESIGN_SYSTEM.md` which records them, are the answer for nothing in the new app.
6. **The pull request says which.** A pull request for a screen or component of the new app names its item, the approved mock-up, the anchor picture and the reference and pattern it followed, or says why it followed none.
7. **Nothing here is a fact about the data.** What a publisher's field means comes from the publisher's file (rule 6), never from how another product shows it.

## Each reference's sources

A reference is a company; under "Look at" it has **several sources**, each a public address with the one thing it is good for. Four kinds, in the order of how much they are worth:

- **Its own design writing or public design system:** the reasons behind its choices, written to be read by others. The best source where one exists.
- **Its help pages:** every screen and control shown and named, and they change slowly.
- **The product itself,** where a public page or a free look exists.
- **Its changelog, gallery or videos:** how a pattern looks in use, and what it changed its mind about.

A session may open a listed address to study a pattern while it designs. It keeps no copied text and no file, and no image but a picture kept as "Pictures" below allows. An address marked **by a person** refuses automated reading: a session takes no picture of it; the owner looks, and tells the session what was seen or supplies a picture. The addresses were checked on 2026-12-03; one that has moved is corrected in the pull request that finds it. A source is added to an entry by any pull request that used it; a reference is added only by the rule under "Changing this file".

## Pictures

Pictures of the references' screens may be shown to a session and kept in Git (the owner, 2026-12-03, F-417). This is the one exception to rule 2 of `AGENTS.md`, and it is narrow.

**Where.** In Git only under `docs/design/references/<reference>/`, each picture with its row in `docs/design/references/README.md`, which holds the form and the limits. In the chat, when a screen is being designed. Never under `apps/web/public/` or anywhere served or bundled with the app, and never in a pull request's description, a comment, a register, a plan or a log.

**What a picture may show.** What the other product's screen shows: public or demonstration content, the wells, companies and land on a map or in a table of an oil and gas tool among it.

**What it may not show,** whatever the product:
- Anything from this platform's own database, or a screen of ours with loaded data. Our own screens are pictured with made-up records (rule 2, as before).
- Private content of anyone's workspace or account: a private repository, issue, message, customer, payment, design file or saved work. A signed-in screen that the owner captures is pictured on public or demonstration content, or not at all, but as the paragraph on the owner's own captures below allows. What a company has itself published of its own product on the web is public content, whatever screen it shows.
- Any key or token, in any picture.
- In a picture that was not published by the product's company (one the owner captured behind a sign-in, above all): a person's name, e-mail address, picture or account, and any address of an internal system, but the owner's own name, picture and account as the paragraph on the owner's own captures allows.

**A picture a company published of its own product** (on its site, in its help pages, in its own writing) is kept whole, as published, when it is taken from the company's public page or the owner says it was published (the owner, 2026-12-03, F-417-3: "the authentic experience of the platform"). Nothing in it is cropped, covered or redrawn: a person's name or account picture in the product's frame, or the browser around it, stays as the publisher showed it. Keys, tokens and this platform's own data are refused in it as in any picture.

**A picture the owner captured of the owner's own account** (the owner, 2026-12-03, F-423) is kept whole, as captured, when the owner says so for that picture: a word for each picture, never a standing permission. The word covers, and the session asks for it in these terms when it is not plain: that the picture is kept in this repository; that everyone and everything given the repository can see it (its collaborators, GitHub, and the AI tools that work in it); that removing it later leaves it in Git's history for good; and that the owner may show whatever of a team's or another company's work is visible in it (a workbook's name and its small picture can reveal a confidential project even when the owner made it). What may then stay: the owner's own name, account picture and account, and the owner's own work in the product, saved or shared, with its names, small pictures and dates. Still refused in it, as in any picture: a key, token, password, sign-in, reset or share link, or session; anything from this platform's own database; another person's e-mail address or message; another person's private content that is not work the owner shows by that word; an address of an internal system. The row records it (`docs/design/references/README.md`, "Source"). Where the owner's word does not cover something in the picture, that part is cropped before the picture is first put in the chat or committed, or the picture is left out.

**Who takes it.** A session captures only public pages that allow it. A picture from behind a sign-in comes only from the owner, who holds the subscription and answers for its terms, and who gives a picture the owner captured there already cleaned, but what the owner keeps by the paragraph above: what may not be shown is cropped out **before** the picture is first put in the chat or committed, because a picture once committed stays in Git's history even after it is replaced. A session that sees any of it in such a capture, or a key or token in any picture, says so and does not commit it.

## The look

The look of a screen is its anchor picture's (the owner, 2026-12-04, F-419-3). The brief in words that stood here (F-419-2: docked panels, thin borders, compact rows, colour held back) is withdrawn: drawn from, it gave cramped grey screens that looked like none of the references.

**The anchors agreed so far.** A screen's record names its own (part 1); these are the starting points:

| Screen or piece | Anchor picture | What is followed |
|---|---|---|
| The map screen | `felt/whole-map-screen-with-legend-panel-and-table.jpg`; `felt/draw-menu-with-keys-and-legend-with-counts-and-histogram.jpg` | The map fills the window, on a base map in natural colours. One bar across the top with the tools in its middle. The legend floats at the left with counts and bars, what is selected floats at the right, the table opens under the map. The data carries the colour |
| The home page (F-541) | `stripe/dashboard-at-three-widths.jpg`; `stripe/accounts-table-with-status-count-cards-and-filter-tags.jpg` | Stripe's dashboard: a plain white page, a quiet menu at the left, a search over it, filters as dashed pills, a table with thin lines. "The home page's sizes", below |
| Any other list | `linear/issues-in-three-groups-with-side-tree.jpg`; `linear/projects-list-with-lead-date-and-status.jpg` | A labelled menu at the left with the person's own things as coloured items. One list in groups, a hairline between rows and no boxes, the main words in medium weight, tags at the right. Colour in small icons and tags |
| A record, a table of money or figures | `stripe/invoices-table-with-status-tabs-and-row-menu.jpg`; `stripe/customer-record-page-in-sections.jpg` | Tabs over a table, a status as a tinted tag, generous rows, one main action |

**The earlier drawings are withdrawn** (the owner, 2026-12-04, F-455): `docs/design/screens/look/` and the design records in `docs/design/screens/` (the map's direction A, the frame) are history, and nothing in them is reused.

**What holds whatever the anchor shows:** light is the standard theme, night one switch away (specification, section 10). The floor every screen meets (`.claude/skills/frontend/SKILL.md`, section 7). Each layer's date and the data's warnings stay (rule 4). Nothing a person can do is hidden only so that a screen looks like its picture. What each colour means is kept.

**The directions chosen before F-455 no longer stand** (the frame, F-444 and F-450; the map's direction A and its piece-by-piece redrawing, F-440). Each screen is drawn again, from its anchor, as a mock-up of the new app. What the owner answered about the map's arrangement is put again as a question with its mock-up, not taken as decided: the left menu folded into the top bar, and the pages, the saved areas and search reachable from the map.

**If the library has no picture that fits a screen,** the session says so and asks the owner for one, or proposes a public page to capture. It does not draw from words.

## The palette

**"1. Neutral", with glass panels over the map** (the owner, 2026-12-04, F-455), until the owner changes it. The source is the owner's canvas, https://claude.ai/artifact/VBN4RQgHGZ2ysQmV5mwEGw, board "Neutral as tokens"; its values as of that day are below. If the board and this section ever differ, the owner says which holds. The tokens of `apps/web` (`docs/DESIGN_SYSTEM.md`) are not this palette and are not reused.

**Three layers.** A screen uses only layer 3, built from layer 2, which points at layer 1; changing the palette changes layer 1 or 2, never a screen.

1. **Raw values.** One grey scale with no blue in it: 0 `#FFFFFF`, 25 `#FAFAFA` (F-539; under the pointer since F-541), 50 `#F7F7F7`, 100 `#F4F4F4`, 200 `#E5E5E5`, 300 `#D2D2D2`, 400 `#A6A6A6`, 500 `#7A7A7A`, 600 `#5E5E5E`, 800 `#2A2A2A`, 950 `#111111`. The data colours: data 1 `#E4572E`, data 2 `#2F6FDE`, data 3 `#1F9D6B`, data 4 `#8B5CF6`, data 5 `#E0A100`, data other `#7A828E`.
2. **Roles.** Ground, grey 50 (the window behind everything); panel, grey 0 (bars, tables, cards); tint, grey 100 (table headings, a chosen row, a pressed tool); line, grey 200 (hairlines between rows and around panels); text, grey 800 (F-551; it was grey 950); quiet text, grey 600 (labels, counts, dates); action, data 2 (the one main button on a screen; F-551, it was grey 950), its own shade `#2A64C8` under the pointer; selected and keyboard focus, data 2 (the tab or item in force); positive, green `#1F7A4D` (a good status, with its word); glass, liquid glass (the owner, 2026-12-05, F-469, replacing the panel at 68 % with a 22 px blur): white at 30 % over the Light map (F-474; it was 22 % in F-472 and 40 % before) and 86 % over Satellite, the map behind blurred 16 px with more colour and light, a shine from the top left, a light rim brightest at the top left and bottom right, an inner glow and a lift shadow; a row pressed or chosen on it is lit white, not darkened (everything that sits over the map). The board has no role for text on glass over a dark part of the map: quiet text in grey 600 on glass over grey 800 is about 3.4:1, under AA (F-455-R1-01). So text on glass is checked against the darkest part of every base map offered (a satellite picture included); where a role fails 4.5:1 there, the mock-up shows the fix proposed (a darker text role on glass, or a more opaque glass) and the owner chooses before it is approved. The interface is black, white and grey; colour belongs to the data.
3. **Pieces,** built only from roles: the main button, a plain button, a status tag, a two-way switch, a glass panel.

**The map's sizes** (F-551) are "The home page's sizes" below; its own are the top bar 44 px, a layer's row 32 (44 under a finger), a legend's row 28, the legend 240 px wide, the details 320, 12 px from the window's edge, corners 12 on a floating panel. They replace those measured from the Felt pictures on 2026-12-04; Felt's arrangement and the glass stay.

**The shared parts** (the owner, 2026-12-29, F-551; the board `docs/design/console/shared-components-1798585271-6d67.dc.html`). Buttons, icon buttons, links, search fields, filters, menus, tabs, switches, tags and tables are each made once, in `apps/console/src/styles/parts.css`, and used by the map, Home and every later page; over the map a part keeps its size and takes the glass. A new page is built from them; a part it lacks is drawn and agreed first.

**One colour, one meaning** (F-551): an oil well is brown and a gas well orange on the parcel page, as their pipelines are; a new licence's ring on its map is grey; pipelines drawn in one colour are grey. Green says "producing", "done" or, on a parcel's page (F-556), good for a bid. The main map's wells keep their symbols and status colours.

**The home page's sizes** (the owner, 2026-12-29, F-541; they replace F-539's page of boxes). No size is our own: the arrangement is Stripe's dashboard, the sizes are the published ones of Salesforce's Lightning Design System (`@salesforce-ux/design-system` 2.264.3, BSD-3-Clause, read from its package), and only the numbers are taken, none of its code or colours. Text 13 px on a line of 19.5; small 12 on 18; a title 18 on 22.5, semibold; no other size. Spaces 2, 4, 8, 12, 16, 24, 32 and 48 px. A button, a field and an icon's button 32 px high; a menu's row 29.5; a table's heading 24, its cells padded 4 and 8, its row 28.5, or 33 with a button in it; corners 4 px. The page is white with no boxes round its parts; its text is grey 800; what the pointer is on is grey 25. `apps/console/src/styles/scale.test.ts` holds the sizes, spaces and corners of every page (F-551). The side menu is white, or black by the person's choice. The sizes above stay the map workspace's.

**A parcel's page** (the owner, 2026-12-30, F-556; the boards `docs/design/console/parcel-colours-1798660189-4e85.dc.html` and `parcel-colours-rules-1798660189-4e85.dc.html`; Stripe's customer record and invoices, Linear's projects). Blue is only the main button, the line under the chosen tab, and a well picked on the chart; "View all" and the other small links are grey, and the parcel on its own map is black. Two more sizes and one more weight than Home: 20 for the parcel, 16 for a section's name and the one answer on Value, 500 for the name that starts a row and a tag; a table's headings are 12, grey. One figure in a row is bold. Colour is in tags and small icons, each with its word: green good for a bid, amber look twice, red can stop a bid, purple a new licence, gold a rig, grey a well drilled and waiting; a document's icon is gold for a notice, green for results, purple for slides; oil and gas as on the map. Home and the map workspace keep their own rules until they are drawn again, but share What changed's colours and the side menu.

**Its type and its Overview** (the owner, 2026-12-30, F-557; the boards `docs/design/console/parcel-overview-1798664654-05ce.dc.html`, `-findings-` and `-type-`; Stripe's customer record and home page). Figures stand close together, and are of equal width only where they line up in a column. The parcel's name, a section's name and the two figures of the Overview use Inter's own cut for large text. Near-black is for what leads: the name, the sections' names, an answer; 600 is for those names and the one leading figure, 500 for answers, tabs and links. The menu and the top bar are smoothed the same way. The Overview says what it could be worth, what could stop a bid, what you would get, and last what is not known; each line is an answer over a quiet line that explains it.

**Its Rights and geology** (the owner, 2026-12-30, F-557-2; the board `docs/design/console/parcel-rights-1798667527-f40b.dc.html`; Stripe's customer record, Novi's legend table). A row that is what the person came for is near-black with a green edge; a row that is not is grey throughout. Rows of a table are of one height, 36 there, and a unit is said once, in the heading. A small chart has its reading in words beside it. The proof, the notice's own words, comes last and is plain: no highlighter outside the panel that shows the source.

**Its Land** (the owner, 2026-12-31, F-557-4; the board `docs/design/console/parcel-land-1798675845-a888.dc.html`; Stripe's payment methods, TradingView's order lines, Novi's legend table). A row that names a thing and says one more thing of it has two lines and is 48 high: a mark, the name with its tag beside it, a quiet line under it. A company stands behind the colour it has on the map beside it, and has none while that is not known. Prices paid are dots by their day, the middle one a dashed line with its tag on the scale; a price over four times the middle stands at the top as a triangle, written out below, so one sale never flattens the rest.

**Its Access** (the owner, 2026-12-31, F-557-6; the board `docs/design/console/parcel-access-1798678164-b6e7.dc.html`; Stripe's customer record and figures, Felt's satellite map). On a picture, white is what is on record and pink what only the picture shows; a yellow edge is a First Nations reserve; red stripes are land with no surface access. Each mark stands in the key and in the tables as the map draws it, on the picture's own dark green. The picture's day stands in the key and beside the table. Land that could not be read says so; it never says "None".

**Its Value** (the owner, 2026-12-31, F-557-7; the boards `docs/design/console/parcel-value-1798688328-e476.dc.html` and `parcel-value-edit-1798689695-5e91.dc.html`; Stripe's home and form, Novi's ranked bars and bar cut into parts, Macro's task beside its document). A figure that has a standard value is shown to be read, never as a field to fill in; Edit slides the fields in from the right, as a source, and the page follows only once they are saved. A field has its name over it, its unit in it and where its standard figure comes from under it; a black edge marks one changed. Bars stand in the order of how much they move the answer, with the amount at their end and today's answer as a tag. Units are said once, in the row's name.

**Its Documents** (the owner, 2026-12-31, F-557-8; the board `docs/design/console/parcel-documents-1798690223-faa1.dc.html`; Stripe's customer record and invoices, Macro's grouped tasks). A document is a mark, its name and, under it, what is used of it; the one the decision rests on has the only solid mark. Rows stand in the order of how much rests on them. The document itself opens from the end of its row, and a press on the row opens what was used. A long list of records is cut into groups by where they are used, each group's name a way there; a record's age is dark and its date quiet.

**Its Wells** (the owner, 2026-12-30, F-557-3; the board `docs/design/console/parcel-wells-1798673911-90c6.dc.html`; Linear's progress chart and TradingView's compared lines, the owner's two pictures; Novi's production chart; Stripe's figures). A chart that answers the page's question comes before the tables it is read from. Its two or three figures stand over it as the Overview's do, the first darkest, the units small and quiet; its scale stands at the right and ends at the first number over the highest value. The line that answers is in its product's colour on the map, over a fade of itself, with a dot at each figure and its last figure as a tag on the scale; what it is read from is pale grey; no lines cross the chart; bars at the foot count what each month is read from. No dark ground, no glow. A stage is one tag with a ring filled so far, never a second row of marks. A date says its year. A link to a source stands under its table.

**What comes first on a screen** (F-541; Nielsen Norman Group on visual hierarchy, on the F-shaped reading of pages, and on dashboards):

- At most three sizes of text (a parcel's page, above, has two more); rank is told by place, size and weight, in that order, before colour.
- What the person decides on stands at the top left; what explains it below or at the right.
- One blue (data 2), only on what can be clicked or is chosen, and on the parcels in view on the map. A figure or a rank is not coloured; the points' bar is grey (F-542). A kind of change is an icon of its own shape on its tint, purple (F-556; it was blue), gold or green, with its name for the pointer and a screen reader (F-545; before it, a word: the owner, 2026-12-29, F-541-2: "I also like the colouring better for the status").
- The titles of a page's sections are one size. A list row that opens something says two things and a tag, 12 px of space above and below; the rest is in the full list.

**A list opened whole** (the owner, 2026-12-29, F-547; it replaces F-543's sheets over a blurred page) grows from its place to fill the page under the search, as the map does (F-544), the menu beside it; the button at its corner puts it back. The rankings take the whole width; What changed keeps its column, down to the foot of the screen, beside the map. The 0.4 s is the Lightning Design System's; none of it moves under the reduced-motion setting. A count is said once on a page.

**What changed** (the owner's choice, 2026-12-29, F-545) is one list, the newest first: a narrow row each with a small coloured icon (`linear/projects-list-with-lead-date-and-status.jpg`), read as one sentence on one line, the company in bold (F-549), the icons joined by a line (`linear/one-issue-page-with-activity-and-assistant-panel.jpg`, `github/stacked-pull-requests-with-status-per-step.jpg`); opened, the same list with a tab for each kind (`stripe/customer-record-page-in-sections.jpg`), and the same icons on the map (F-547).

**The sales' boxes** (the owner's pictures, 2026-12-29, F-545): a name with its mark, a quiet line, and at the right a chart of a few grey bars over the one figure it leads to (`stripe/home-with-today-figures-and-overview-cards.jpg`). The bars that figure is of are darker; the pointer reads each. The marks are the one blue.

**Every screen names what it follows** (the owner, 2026-12-29: "it should be firmly rooted in examples ... and ALWAYS FOLLOWING SOME SORT OF CSS design example"). Before a screen is drawn its item names the example its arrangement follows and the published design system its sizes come from; a size neither gives is asked of the owner, not chosen.

**What no palette changes:** what each colour means (the status roles; a well's colour, which stays the industry's; a data colour and its legend from one definition); that a status colour is never a data colour, and a status is never told by colour alone; that pieces use roles, never a raw value; text contrast WCAG AA, glass panels included over any part of the map; that neighbouring data colours can be told apart with and without colour blindness; and point 4, no colour value of a reference's. A colour the board lacks (a well's status, a warning, a range of land sales) is drawn in the mock-up, checked against these rules and agreed with the owner there.

**The checks a colour change passes** (F-443; F-455-D1-03). In `apps/web`, a fix that changes a colour passes the tokens' tests there (`apps/web/src/styles/tokens.test.ts`: text contrast, neighbouring data colours apart with and without colour blindness, the map's land, water and borders apart, in both themes) and compares the map's pictures before and after (`pnpm look:map`). In the new app, the tokens' first pull request, and every later change of a colour, passes equivalent tests of its own, written with it: text contrast of every role, glass panels' text and keyboard focus over light and dark parts of the map, neighbouring data colours apart with and without colour blindness, and the base map's land, water and borders apart; and it compares the rendered screens before and after, saying in its description what changed.

## A screen, from the mock-up to the build

Each screen of the new app is made in this order (the owner, 2026-12-04, F-438 and F-455; the procedure is `.claude/skills/frontend/SKILL.md`). The screen's item holds each step's outcome with its date.

1. **The anchor picture, then the study.** One picture from the library for the screen ("The look"), and at most one more for each large piece of it, agreed with the owner before anything is drawn. From it are read the sizes and weight of text, row heights, spacing, the width of panels and where colour is used. Then each piece: its reference from the table below, that reference's entry, and the pictures found by the piece's tags; written down, how the reference organizes the piece and what is taken and left.
2. **Scope,** from the references, the specification and the owner's recorded decisions: what is drawn now, drawn now and built later, or left out with its reason. What the backend serves is read from its routes; the old screens are not read for it.
3. **Questions for the owner,** asked together, once, in plain words, each with a recommendation.
4. **The mock-up,** live on a canvas, with made-up records only, in "The palette", drawn beside its anchor. The session looks at the two side by side and puts right what plainly differs, then shows the owner and waits. The owner approves it, or asks for changes until it is approved. The item records the canvas's link, the version approved and the date; a later change is approved again.
5. **The build,** only on the owner's "build it", recorded in the item in the owner's words with its date and scope, in the new app, matching the approved mock-up.
6. **Compared:** the built screen beside the approved mock-up and its anchor. It is not done until the owner says it matches.
7. **Where each component came from:** every component of the built screen, its reference, the picture, what was taken, and what is our own or differs and why, in the screen's item and in the chat.

**The evidence check** (F-439) holds a pull request that changes `apps/web`'s screens or components to a named design record or to the declaration of a fix; since F-455 only fixes are made there. **In the new app, `apps/console`** (F-455-2), every file of `apps/console/src/` and its `index.html` is a screen path (tests apart), and the record is the screen's item: the register says `- Design record: docs/items/F-<n>.md (in part)` or `(finishes the screen)`, and the item's part `## Design record` holds, each dated:

- `- Mock-up: https://claude.ai/artifact/<id>, version <version> (approved by the owner, YYYY-MM-DD)`;
- `- Build it: "<the owner's words>" (the owner, YYYY-MM-DD; scope: <what it covers>)`, not older than the latest approval;
- for the pull request that finishes the screen, one `- Matches the mock-up: <the 40-character commit the owner compared> (the owner, YYYY-MM-DD)`, not older than the "build it": every screen path the pull request changes, every file of `apps/console/` but its tests (a change brought in from `main` included), and the two lines above, are the same at that commit as at the head, so a change after the owner compared needs the owner to compare again.

The approved boards are frozen in `docs/design/console/`, byte for byte with their version in the file's name, and the build reads them there (F-456-2); a file there is only ever added. A fix there names its item too; a screen's item does not stand for `apps/web`'s screens. A change of the Mock-up or Build it lines after a review needs a verification, which reads the pull request's screen code against the new record; the rest of the item changes freely. Codex judges the scope; the owner judges the look. The new app's sign-in, its calls to the Worker (`src/auth/`, `src/api/`), its map requests (`src/map/`) and its `public/` are high risk by path.

## Which reference for which piece

| Piece | Reference | Second look |
|---|---|---|
| What an analyst expects to find, and what it is called | Enverus | Novi Labs |
| Western Canadian convention: the survey grid, a well's identifier, Alberta's terms | No reference: the publisher's own files and wording (`AGENTS.md`, rules 4 and 6) | |
| Well symbols, units, how production is read | Enverus | Novi Labs |
| The same oil and gas content on an uncrowded screen: a well's page, a group of wells, an operator | Novi Labs | Enverus (what it means) |
| The map itself: layer list, legend, drawing an area, a selection | Felt | Enverus |
| The sidebar: its parts, folding, closing; tabs; two things side by side | Macro | Linear |
| The rest of the frame: search, keyboard | Linear | Macro |
| How fast it feels: loading, moving between things | Linear | |
| The side panels: opening, folding, resizing, several things selected | Figma | Macro, Felt |
| What a record's panel or page says, and in what order | Stripe | |
| Tables: filters, sorting, columns | Stripe | TradingView (a dense one) |
| Empty, loading, error and "no value" states | Stripe | |
| Explaining a term to someone outside the field | Stripe | |
| Numbers, prices, dense comparison, small charts inside rows | TradingView | |
| The look of a screen | Its anchor picture ("The look"; "A screen, from the mock-up to the build", step 1) | |
| Full charts: production curves, price history, comparing series | TradingView | Enverus (what the axes mean) |
| The home page, alerts and their email | GitHub | Linear |
| A component's parts, sizes and states; spacing and type steps in the style sheet | Carbon | Stripe |
| The phone version | Felt (map), Linear (lists) | |
| Data dates | None: rule 4 of `AGENTS.md` | |

**This table says whose piece decides how a thing works and what it holds. How a screen looks is its anchor picture's** ("The look"), whichever reference owns its pieces: the home page holds what GitHub's entry gives it and looks like Linear's list. Where a large piece has an anchor of its own, that anchor decides the look inside the piece, and the screen's anchor decides how the pieces are arranged around it.

## 1. Enverus (Prism): the industry's own conventions

**Its job:** a person who has used an oil and gas tool finds what they expect, under the name they expect. It is the check on content and meaning, not on looks.

**Take:**
- One workspace where the map, a table and charts show the same set of wells, and a filter or a selection in one changes the others.
- Filtering by the fields an analyst thinks in: operator, formation, dates, depth, lateral length, status.
- A well's page built from every source about it: header, production, completion, geology.
- Production read the way the industry reads it: rate against time, a logarithmic scale offered, oil, gas and water told apart the same way everywhere, cumulative beside rate.
- Wells compared as a group against a group.

**Leave:** the crowded toolbars and the learning curve; a screen that assumes a geologist (specification, section 2); any score or forecast shown as an answer (specification, section 3, point 4).

**Look at:**
- `enverus.com`, the product pages for Prism: what the workspace holds (by a person).
- Its public demonstration videos: the map, table and charts working together (by a person).

## 2. Novi Labs: the industry's content on an uncrowded screen

**Its job:** how the content of an oil and gas tool is laid out when the screen is not crowded: a newer tool for the same analyst, to look at beside Enverus. Enverus says what belongs on the screen and what it is called; this one is a second example of it, and of how much can be left off. (It took geoLOGIC's place on 2026-12-03: the owner, F-418.)

**Take:**
- A well's page, a group of wells and an operator each set out plainly: a few figures first, then the chart, then the table.
- A map, a chart and a table of the same wells with few controls in sight, and the rest one step away.
- Wells and operators compared side by side on the same measures.

**Leave:** every forecast, model, score or ranking shown as an answer (specification, section 3, point 4): its strength, and not ours to show. United States terms, units and identifiers where Alberta's differ: for those the publisher's own files and wording hold (`AGENTS.md`, rules 4 and 6).

**Look at:**
- `novilabs.com`: its product pages and the pictures of its screens on them.
- `novilabs.com/blog`: its own writing, with charts and screens in use.

## 3. Felt: the map

**Its job:** every decision about the map as something a person handles and shapes: layers, legend, drawing, selecting, the data in view, the phone. The owner (2026-12-04): Felt is the best there is at how a map is customized and how data sits in it. Its whole map screen is the map screen's anchor picture ("The look", F-419-3).

**Take:**
- The map fills the screen; everything else sits beside it or over it and can be closed. Where a panel sits on the map screen is decided in the map's record, beside its anchor picture (F-419-3).
- One layer list that is also the legend: each layer's name, its symbol, a switch, and what its colours mean, in one place. Ours adds to each its data's date and warnings, and no publisher's credit (rule 4, F-424).
- Layers grouped by subject and folded, so thirty layers do not make a wall.
- Drawing an area as a first-class act: a shape, a line with a distance around it, a named place. The specification makes the area the starting point (section 3, point 1).
- A click opens a small card at once; the full details open from it. The map never waits for a panel.
- A link holds the view: place, zoom, layers, selection.
- The phone: the map with a sheet that slides up from the bottom.
- Each thing shown with the map is one thing: a legend, one large figure, a small chart that also filters; placed as the anchor picture has it. Ours gives each its data's date and warnings, and no publisher's credit (rule 4, F-424).
- The legend as a working panel, not a key: beside each category how many there are, as a figure and a small bar; under a field of numbers a small chart of its spread that also filters; a second tab that lists the layers alone, to order them and switch them on and off.
- The map's tools gathered in one bar, each a short menu whose items carry their key: draw, add, measure and work on layers, add a figure or chart, settings.
- The base map chosen from small pictures of each, with its labels switched on or off.
- The table as a drawer under the map, for the chosen layer: all its rows or only those in view, with search and download in its own bar.

**Leave:** comments and anything between people, until the specification asks for it; styling tools and editing of the data (ours is read only); anything that sends a layer to the browser from another company's service (the Worker fetches, never the browser).

**Look at:**
- `felt.com/explore`: public maps, to handle the layer list, the legend and a selection.
- `help.felt.com`: each control named and shown, the legend and layer groups among them.
- `felt.com/blog`: its own account of why the map tools work as they do.

## 4. Linear: the frame, the keyboard and the speed

**Its job:** everything around the content but the sidebar, which Macro took (the owner, 2026-12-29, F-546): search, shortcuts, and how fast it all feels. The specification makes speed a goal of its own (section 6). Its list is the anchor picture of the home page and of any list ("The look").

**Take:**
- One search-and-command box, opened with one key from anywhere: a well, an operator, a township, a land sale, a saved area, a page, an action.
- Every frequent act has a key, and the key is shown beside the act where it is offered.
- A quiet frame: few colours, thin lines, one weight of emphasis per screen, so the data carries the colour.
- A list on the left and the chosen thing on the right, with the arrow keys moving through the list.
- Nothing blocks: the frame draws first, each part fills as it arrives, and a part that is late says so in its own place.
- Movement is short and only where it explains a change (and none under the reduced-motion setting, as today).
- A filter is a row of small tags that read as a sentence and are removed one at a time.

**Leave:** showing a change before the server has confirmed it, for anything that is saved or computed (a wrong number shown for a moment is still a wrong number); the dark theme as the default (the owner: light).

**Look at:**
- `linear.app/method`: its principles, in its own words.
- `linear.app/docs`: the command box, the shortcuts, filters and views, each shown.
- `linear.app/changelog`: each change with a picture, so a pattern is seen in use.

## 5. Figma: the side panels

**Its job:** the panels beside the map as objects: how they open, fold, resize and behave when one thing, several things or nothing is selected. What a panel *says* about a record is Stripe's.

**Take:**
- The middle belongs to the work; a list on the left (ours: layers and saved areas), the chosen thing on the right (ours: its details).
- The right panel always answers "what is selected": nothing selected shows the area's own summary, one thing shows its details, several show what they share and a count.
- Sections that fold, each remembering whether it was open.
- Panels that can be narrowed, widened or hidden with one key, giving the whole screen to the map.
- A value that differs across the things selected says "mixed"; it never shows one of them as if it stood for all.

**Leave:** editing (ours is read only); floating tool palettes; many people's cursors.

**Look at:**
- `help.figma.com`: the panels, each part named and shown.
- `figma.com/blog`: its own account of how and why the panels were redesigned.

## 6. Stripe (the Dashboard and the documentation): tables, records and plain words

**Its job:** every table, what every record's page says, every state a screen can be in, and every explanation. The users include executives and bankers who do not know every field (specification, section 2).

**Take:**
- A table with filters above it, a count of what matched, sortable columns, columns a person can choose, and a row that opens the record.
- A record's page in a fixed order: what it is and its status at the top, the key facts in a short list, then sections, then its history as a dated list. Ours ends each section with its data's date.
- Identifiers shown whole, in a fixed-width face, with a copy button. Never shortened (rule 6).
- A status is a word in a tag, with colour as the second signal.
- Each state designed, not left over: empty ("nothing here yet, and here is how to start"), loading (the shape of what is coming), an error (what happened, what to do), and for us a fourth, **no value**: a missing value is a dash with its reason, never a zero (rule 6). The reason is the one the platform knows, and they are kept apart: the feed is not loaded yet, the load holds nothing for this record, or the publisher's own file says the value is withheld or not reported. "Not published" is said only when the source itself establishes it.
- A term is explained where it stands: a short note on hover or focus, and a link to a longer page.
- An export comes from the table as filtered, and says so.

**Leave:** its gradients and marketing pages; anything about payments.

**Look at:**
- `docs.stripe.com/stripe-apps/design` and `docs.stripe.com/stripe-apps/components`: its own guidance for screens inside the Dashboard, and each component's parts and states.
- `docs.stripe.com/dashboard/basics`: the Dashboard's tables, filters and record pages, shown.
- `stripe.com/blog/accessible-color-systems`: how it built colours that keep their contrast, the method our tokens' tests already follow.

## 7. TradingView: charts, numbers and prices

**Its job:** every chart a person works with (production against time, a price's history, one well or product against another), and how numbers, prices and dense comparisons are set around it. The second part was Bloomberg Terminal's until 2026-12-03 (the owner, F-419). What the axes and the series *mean* is the industry's (Enverus).

**Take:**
- A crosshair that reads every series at the date under it, the values in a fixed place, not in a box that covers the line.
- Zoom and pan by dragging and scrolling, a row of ranges (one year, five, all), and one act that returns to the whole.
- Linear or logarithmic as one visible switch.
- A second series laid over the first for comparing, each named in the chart with its unit, each switched off from its name.
- The chart never redraws from nothing: more history arrives at the edge as a person pans.
- A gap in the data is a gap in the line, never a line drawn through it or down to zero (rule 6).
- Numbers right-aligned in tabular figures, the same decimals down a column, the unit in the heading, the date of the figure always in sight.
- Density as a courtesy to the expert, where the expert works: many rows, little padding, no decoration, and everything aligned so the eye runs down a column.
- A change shown with a sign and a word or an arrow as well as a colour.
- Small charts inside rows for the trend, with the full chart one click away.
- Several panels side by side for comparing, each with its own title and date.

**Leave:** drawing tools, indicators and anything that forecasts; the crowded toolbars; its social feed; trading from the chart; the dark background as the default (the owner: light); density on the phone.

**Look at:**
- `tradingview.com/chart`: the chart itself, to handle.
- `tradingview.com/support`: each control named and shown.
- `tradingview.github.io/lightweight-charts`: its open chart library's documentation, where each behaviour is described exactly. (Using the library would be a dependency, a decision of its own; this is for reading.)
- Second look for a chart that must explain itself in a report or an export, with its title, unit and date: `academy.datawrapper.de`.

## 8. GitHub (notifications): the home page and alerts

**Its job:** "what changed since I was last here" for the things a person follows, on the home page, in alerts and in their email (specification, sections 5 and 7). A saved area is to us what a watched repository is there.

**Take:**
- One list of what is new, grouped by the thing followed (ours: by saved area), newest first, each line opening the thing itself (ours: on the map).
- Each line says why it is there: a new licence, a transfer, a land sale parcel.
- Read and unread are told apart; a line or a whole group is cleared with one act, and "done" can be undone.
- Following is chosen per thing and per kind of event, in the place where the thing is saved.
- The email says the same as the list and no more, each line linking to the same place; one setting turns it off.
- The count beside the menu's entry is of unread things only.

**Leave:** discussion, mentions and anything between people; a feed of what strangers did.

**Look at:**
- `docs.github.com/en/subscriptions-and-notifications`: the inbox, its filters, following and the email, each shown.
- `primer.style`: its public design system, for the parts of a list, a count and an empty inbox.

## 9. Carbon (IBM's design system): components and the style sheet

**Its job:** how a component is put together before it is styled: its parts, its sizes, every state it can be in, and the steps of spacing and type behind the style sheet. It is published to be drawn from, and the interface's typeface (IBM Plex) is from the same house. What the tokens are called and what the colours are stays ours (`docs/DESIGN_SYSTEM.md`).

**Take:**
- Each component described the same way before it is built: its parts named, its sizes, and its states (resting, hover, focus, pressed, disabled, read only, invalid, loading), so none is forgotten.
- Three heights for controls and rows (compact, regular, roomy) from one scale, so a dense table and a form use the same pieces.
- Spacing and type as a short ladder of steps, with a stated use for each step.
- For each component, its keyboard keys and what a screen reader hears, written down with it.
- When to use a component and when not, in a line each.

**Leave:** its colours, themes and icons (ours are in the tokens); its code packages (a dependency is a decision of its own); the look of an IBM product.

**Look at:**
- `carbondesignsystem.com/components/overview/components`: every component, each with its usage, style and accessibility pages.
- `carbondesignsystem.com/components/data-table/usage`: the table's parts, row heights and states.
- `carbondesignsystem.com/elements/spacing/overview`: the spacing ladder and its uses.
- `carbondesignsystem.com/guidelines/accessibility/overview`: its accessibility guidance.
- `carbondesignsystem.com/patterns/overview`: patterns built from several components (filtering, empty states, loading).

## 10. Macro: the sidebar and working side by side

**Its job** (the owner, 2026-12-29, F-546): how a person moves between the parts of the platform and keeps several things open: the sidebar, tabs, and two things side by side. A leading reference ("How this file is used", point 4).

**Take:**
- Two levels: a thin strip of icons for the areas, always there, and beside it one sidebar that belongs to the area one is in.
- The sidebar closes to give its room to the work; the strip stays, with the place one is in marked.
- In the sidebar: the area's name with search and the close button; one New button; the everyday rows; then quiet headings (saved views, favorites), each with its own plus; what is seldom used held at the foot.
- A blue count or dot where something is new, and nowhere else.
- An empty section says in a line what will stand there, and offers the act.
- A link can open beside the page it is on; each side has its own bar, its own way back and its own close button.

**Leave:** the dark theme as the default (the owner: light); conversation, mail, calls, tasks and agents (ours is not a workplace for a team); its code, though it is public (a dependency or a copy is a decision of its own).

**Look at:**
- `macro.com`: each area shown whole.
- `macro.com/docs/product/home`: how things open side by side, and the keys for it.
- `macro.com/drive`: the sidebar as a tree of folders.

## Considered and left out

- **geoLOGIC (geoSCOUT):** a reference until 2026-12-03, for Western Canadian convention: the survey grid as a layer, search by a legal land description, land and wells on one map, the basin's own words. Dropped at the owner's word (F-418) because pictures of its screens are hard to come by; Novi Labs took its place with another job. Western Canadian convention now has no reference and is checked against the publisher's own files and wording. To look at again if its pictures can be had.
- **Bloomberg Terminal:** a reference until 2026-12-03, for numbers, prices and density. Dropped at the owner's word (F-419): it is dated, and TradingView is a newer form of the same thing with a better-made screen. TradingView took its piece, and its patterns that still hold (numbers aligned, a change with its sign, small charts in rows, panels side by side) moved to TradingView's entry. Its pictures were removed with it.

## Changing this file

A reference is added, dropped or given another job by a pull request of its own with the owner's word in its item. There is no fixed number (the owner, 2026-12-03). The rule is **one job per reference:** a new one comes in only with a piece no other reference holds, or by taking a piece over from the one that held it, and the table above is changed in the same pull request.
