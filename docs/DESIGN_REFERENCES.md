# Design references (F-412)

The products the design draws on, and how. Read the part needed before a screen or a component is drawn or built: find the piece in "Which reference for which piece", then read that reference's entry. `docs/SPECIFICATION.md` says what the product is for; this file says where the design of each piece comes from; `docs/DESIGN_SYSTEM.md` records the tokens and what has been built from here.

**The list is the owner's (confirmed 2026-12-03).** Nine references; none leads every screen: each screen follows its own anchor picture ("The look"; the owner, 2026-12-04, F-419-3). Three are names of the specification's section 10 (Enverus, Stripe, Figma); five were added for pieces that had no owner (Felt, Linear, TradingView, GitHub, Carbon); Novi Labs took geoLOGIC's place on 2026-12-03 (the owner, F-418: its pictures are easier to come by). Bloomberg Terminal, the fourth name of section 10, was dropped on 2026-12-03 (the owner, F-419: TradingView is its newer form) and TradingView took its piece. "Considered and left out" says where geoLOGIC and Bloomberg went.

## How this file is used

1. **Each reference has one job.** The products disagree with one another. So each one is the authority for one part of the product and has no say in the others. Nobody averages them.
2. **A screen looks like its anchor picture** (the owner, 2026-12-04, F-419-3: the screens drawn from a brief in words "look nothing like Linear… Stripe… Felt"; two drawings made with the pictures open beside them were "much closer"; "write in a strict rule always to build from that agreed upon reference"). Words lose a look, so no description decides one, this file's included. Each screen has an anchor picture from the library, agreed with the owner before anything is drawn, and is drawn and built beside it ("The look"; "A screen's design record", part 1). No one product leads every screen: the map's anchor is Felt's, a list's is Linear's, a record's or a table's is Stripe's. Each reference still decides how its own piece works.
3. **The order when things disagree** (the owner, 2026-12-04, F-438: the references lead the redesign, not the screens that were there before them): `AGENTS.md` and the specification; then what the redesign keeps (specification, section 10: which thing a click picks first, what each colour means, each layer's date; the data's warnings, rule 4) and the tokens' scales that are decided (spacing, heights, motion: `docs/DESIGN_SYSTEM.md`, F-436; the type face and sizes, like the colours, are not: "The tokens' colours"); then the industry's convention, wherever the question is what something *means* (a symbol, a unit, a term, a chart's axes); then the screen's anchor picture and the reference that owns the piece ("The look"). **The screens that came with the copy, and the home page and map frame built on them (F-426, F-427), decide nothing** about a screen's layout, grouping or order, or about what it offers: they are the list of what the product can do today and of what must be kept ("A screen's design record", part 3).
4. **A screen follows its anchor picture closely, and takes nothing that is the other product's own** (the owner, 2026-12-04, F-419-3; before it, "ideas are taken, nothing else" kept every screen at a distance from the pictures). Followed, as closely as our own content allows: how the screen is arranged, the proportions of its parts, spacing, the sizes and weight of text, row heights, how dense it is, where colour is used and where it is not, how a panel sits on the page. Never taken: a name, a logo, artwork or an illustration, an icon of theirs, wording, a typeface they license, a colour value that is their brand's; and nothing is traced, cut out of a picture or copied as pixels. What a screen holds, its data and what it can do are ours (the specification; rule 6). **The finished screen stays plainly our own:** following a picture is not remaking the other product. Each record lists what is ours on the screen (its content, its data's dates and warnings, its colours' meanings, its own marks and words, whatever was arranged differently and why), and a screen that could be taken for the reference's product with our labels on it is sent back, by the owner or by the review. This file describes patterns in our own words and points at public pages. A picture of a reference's screen is for looking at, and is kept or shown only as "Pictures" below allows (F-417).
5. **A pattern is decided once, when it is built from a design record.** A component or a rule in `docs/DESIGN_SYSTEM.md` is the answer for its piece from then on only where that file names the reference it followed and the screen's design record that studied it. A component without both is used as it is until its screen is redone, and is then redrawn from its reference or replaced: being built is no reason to keep it.
6. **The pull request says which.** A pull request for a new screen or component names the screen's design record, the reference and the pattern it followed, or says why it followed none.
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
| The home page, and any list | `linear/issues-in-three-groups-with-side-tree.jpg`; `linear/projects-list-with-lead-date-and-status.jpg` | A labelled menu at the left with the person's own things as coloured items. One list in groups, a hairline between rows and no boxes, the main words in medium weight, tags at the right. Colour in small icons and tags |
| A record, a table of money or figures | `stripe/invoices-table-with-status-tabs-and-row-menu.jpg`; `stripe/customer-record-page-in-sections.jpg` | Tabs over a table, a status as a tinted tag, generous rows, one main action |

**The agreed starting point.** Two drawings made beside those pictures, which the owner called "much closer" (2026-12-04): `docs/design/screens/look/map-2026-12-04.jpg` and `home-2026-12-04.jpg`, with the sizes read from the anchors in that folder's `README.md`. They are a starting point for the map's and the home page's records, not a finished design, and decide nothing about what those screens hold.

**What holds whatever the anchor shows:** light is the standard theme, night one switch away (specification, section 10). The floor every screen meets (`.claude/skills/frontend/SKILL.md`, section 7). Each layer's date and the data's warnings stay (rule 4). Nothing a person can do is hidden only so that a screen looks like its picture. What each colour means is kept.

**Directions the owner chose before this rule stand as built until the owner decides otherwise.** The frame (F-444, its record's chosen direction, and F-450): its approval stands on every page. The map (F-440, `docs/design/screens/map.md`): direction A, three docked panels, chosen on 2026-12-04 from drawings made under the withdrawn brief. The map's starting drawing differs from both: its legend and details float over the map as in the anchor, and the frame's left menu is folded into the top bar, since the anchor has none. Whether the map keeps direction A, or is drawn again beside its anchor, and what the left menu does on the map, are questions for the owner, put in the map's record with the starting drawing beside what is built; however they are answered, the pages, the saved areas and search stay reachable from the map. Until they are answered the map is built on as its record says, and compared with its anchor for everything the record leaves open: the sizes and weight of text, rows, spacing, colour and the base map.

**If the library has no picture that fits a screen,** the session says so and asks the owner for one, or proposes a public page to capture. It does not draw from words.

## The tokens' colours

The spacing, heights and motion scales were built from the references' published guides and are decided. **The colour values are not,** nor the rounding and elevation values, nor the type face and the sizes of text (the last two paragraphs of this section). The colour values first (the owner, 2026-12-04, F-442): the neutral, the accent, the status ramps and the data colours were tested for contrast and colour blindness, and never judged as a look beside the references. They are used as they are until a screen's chosen direction changes them: a direction may carry its own palette, worked out from the study and drawn beside the current one, and the owner chooses ("A screen's design record", part 5).

No direction changes: what each colour means (the status roles; a well's colour, which stays the industry's; a data colour and its legend from one definition); that a status colour is never a data colour, and a status is never told by colour alone; that components use roles, never a colour value; text contrast WCAG AA in the light and night themes, as the tokens' tests hold it; that neighbouring data colours can be told apart with and without colour blindness; and point 4, no colour value of a reference's.

A chosen palette is made in the tokens by a pull request of its own, reviewed as every style sheet is, with the reason for each choice written in `docs/DESIGN_SYSTEM.md`. New values reach every deployed screen at once, so that pull request: passes the tokens' tests (`apps/web/src/styles/tokens.test.ts`), which hold text contrast, neighbouring data colours apart with and without colour blindness, and the map's land, water and borders apart, in both themes and in the oil and gas map's own light colours (`PAPER_MAP`, `apps/web/src/lib/mapbox.ts`, which a palette changes too if it changes the map) (F-443), and records their new figures in `docs/DESIGN_SYSTEM.md`; and looks at the pictures of `pnpm look:map` in both themes, before and after the change (each run keeps its pictures in `tests/e2e/look/<commit>/`, so main's and the branch's stand side by side; the drawn map, which is light only for now, so its pictures are light: the command is `pnpm look` refused on a build without a Mapbox token, whose map is only its notice, and when Mapbox's style or tiles did not arrive; a status, a selection and keyboard focus, in the `states` pictures), and says in its description what it looked at and what changed.

**Corners and shadows are open in the same way** (the owner, 2026-12-04, F-419-2): the tokens' rounding and elevation values were chosen under the softer look, so a direction may be drawn with the firmer ones "The look" asks for, and the owner chooses. They become token values in a pull request of its own, reviewed as every style sheet is, with the look pictures of the screens as they stand compared before and after. Keyboard focus stays visible throughout. This does not wait for F-443, which is about colours.

**The type face and the sizes of text are open in the same way** (the owner, 2026-12-04, F-419-3: "the font… looks terrible"): they were chosen from a published guide and never judged beside the references. A direction may be drawn in another face and other sizes, read from its anchor picture, and the owner chooses. They become token values in a pull request of its own, reviewed as every style sheet is, with the look pictures of the screens as they stand compared before and after. The face is one that may be served with the app (an open licence), never one a reference licenses. Figures that line up stay tabular, and text contrast stays WCAG AA.

## A screen's design record

Each screen is redesigned in this order (the owner, 2026-12-04, F-438), and its record, `docs/design/screens/<screen>.md`, holds each part; the form is `docs/design/screens/README.md`. Parts 1 to 5 are done in the thread, and answered by the owner, before any code; the record is committed with the screen's first pull request. A single component added to a screen that has its record adds its rows to that record; where it adds something the scope did not decide, or changes or fills in the chosen direction, parts 4 and 5 are done for it and the owner's answer is recorded before it is coded.

1. **The anchor picture, then the study, before the old screen's code is read.** First the screen's anchor: one picture from the library for the screen, and at most one more for each large piece of it (a table, a chart), named by file, with what is followed from it. The owner agrees to it before anything is drawn; "The look" lists the anchors agreed so far. From the anchor are read, and written in the record: the sizes and weight of text, row heights, spacing, the width of panels, where colour is used. Then, for each piece of the screen: its reference from the table below, that reference's entry, and the pictures found by the piece's tags. Written down: how the reference organizes the piece (what is grouped with what, what shows first, what opens from where), what is taken and what is left.
2. **Scope, from the references and the specification.** What the references offer a person for this screen's job, and what the specification's sections for the screen and the owner's recorded decisions (the items' files, `docs/DECISIONS.md`) say it holds, whether or not the old screen or a reference had it. Each is drawn and built now, drawn now and built by a tracker item, or left out with its reason. That something is not built yet is never the reason: the drawing shows where it will go.
3. **What is kept.** Only now is the old screen read, once, for what must not be lost: what it can do, which thing a click picks first, what each colour means, each layer's date, the data's warnings. Its layout is not on that list.
4. **Questions for the owner,** asked together, once, in plain words, each with a recommendation: whatever the references do not settle; a thing the references offer that is proposed to be left out; two references that disagree where the order above does not decide. A session does not guess these and does not fill them from the old screen.
5. **Directions.** Two or three, each drawn with the anchor picture open beside it and to the sizes read from it, at least one of which does not start from today's layout. The owner is shown each drawing and its anchor side by side, in one picture, and a session looks at that picture itself first and puts right what plainly differs. Each says which palette it is drawn in; for the first screen redone (the map, F-440), at least one is drawn in a palette from the study, beside the current one ("The tokens' colours"). The owner chooses. Before any code, the record holds the chosen direction, described so that a build can be checked against it (what leads the screen, where each piece sits, what opens from where), the owner's answers and the scope as decided, each with its date.
6. **Build,** on the tokens and the floor every screen meets (`.claude/skills/frontend/SKILL.md`).
7. **Look and compare** with the same pictures, and with the chosen direction (`.claude/skills/frontend/SKILL.md`, "Look and compare"). A departure from the chosen direction is put right, or agreed with the owner and recorded with its date. The built screen is then shown to the owner beside its anchor picture and the chosen drawing, and it is not called done until the owner has said it is close enough and still plainly our own (point 4); the record holds that word with its date.
8. **Where each component came from.** Every component of the finished screen: its reference, the picture, what was taken, and what is our own or differs and why. It is committed in the record with the pull request that finishes the screen, and given to the owner in the chat in plain words.

The evidence check holds what it can (F-439): a pull request that changes a screen or a component (`apps/web/src/pages/`, `apps/web/src/components/`, `apps/web/src/App.tsx`, tests apart) names in its register the record it builds and whether it finishes the screen, or declares itself a fix, which adds, removes and moves nothing; a named record holds the owner's choice with its date, and the one that finishes the screen lists where each component came from (part 6 of the form); the line is the one Codex's last review read. Codex is given the record and judges the rest: whether what was built follows the chosen direction and the scope, whether every screen touched is covered, whether a completion holds, and whether a fix is one.

## Which reference for which piece

| Piece | Reference | Second look |
|---|---|---|
| What an analyst expects to find, and what it is called | Enverus | Novi Labs |
| Western Canadian convention: the survey grid, a well's identifier, Alberta's terms | No reference: the publisher's own files and wording (`AGENTS.md`, rules 4 and 6) | |
| Well symbols, units, how production is read | Enverus | Novi Labs |
| The same oil and gas content on an uncrowded screen: a well's page, a group of wells, an operator | Novi Labs | Enverus (what it means) |
| The map itself: layer list, legend, drawing an area, a selection | Felt | Enverus |
| The frame: menu, search, keyboard | Linear | |
| How fast it feels: loading, moving between things | Linear | |
| The side panels: opening, folding, resizing, several things selected | Figma | Felt |
| What a record's panel or page says, and in what order | Stripe | |
| Tables: filters, sorting, columns | Stripe | TradingView (a dense one) |
| Empty, loading, error and "no value" states | Stripe | |
| Explaining a term to someone outside the field | Stripe | |
| Numbers, prices, dense comparison, small charts inside rows | TradingView | |
| The look of a screen | Its anchor picture ("The look"; "A screen's design record", part 1) | |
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

**Its job:** everything around the content: the menu, search, shortcuts, and how fast it all feels. The specification makes speed a goal of its own (section 6). Its list is the anchor picture of the home page and of any list ("The look").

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

## Considered and left out

- **geoLOGIC (geoSCOUT):** a reference until 2026-12-03, for Western Canadian convention: the survey grid as a layer, search by a legal land description, land and wells on one map, the basin's own words. Dropped at the owner's word (F-418) because pictures of its screens are hard to come by; Novi Labs took its place with another job. Western Canadian convention now has no reference and is checked against the publisher's own files and wording. To look at again if its pictures can be had.
- **Bloomberg Terminal:** a reference until 2026-12-03, for numbers, prices and density. Dropped at the owner's word (F-419): it is dated, and TradingView is a newer form of the same thing with a better-made screen. TradingView took its piece, and its patterns that still hold (numbers aligned, a change with its sign, small charts in rows, panels side by side) moved to TradingView's entry. Its pictures were removed with it.

## Changing this file

A reference is added, dropped or given another job by a pull request of its own with the owner's word in its item. There is no fixed number (the owner, 2026-12-03). The rule is **one job per reference:** a new one comes in only with a piece no other reference holds, or by taking a piece over from the one that held it, and the table above is changed in the same pull request.
