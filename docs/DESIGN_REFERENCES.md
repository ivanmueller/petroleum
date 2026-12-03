# Design references (F-412)

The five products the design draws on, and how. Read the part needed before a screen or a component is drawn or built: find the piece in "Which reference for which piece", then read that reference's entry. `docs/SPECIFICATION.md` says what the product is for; `docs/DESIGN_SYSTEM.md` says what is already built; this file says where to look when neither has decided yet.

**Status: drafted, the five not yet confirmed by the owner.** They narrow the six names of the specification's section 10 (Enverus, GeoLogic, Novi Labs, Bloomberg Terminal, Stripe, Figma) and add two the owner did not name (Felt and Linear); "Considered and left out" says why.

## How this file is used

1. **Each reference has one job.** Five products disagree with one another. So each one is the authority for one part of the product and has no say in the others. Nobody averages them.
2. **The order when things disagree:** `AGENTS.md` and the specification; then `docs/DESIGN_SYSTEM.md` (what is built wins over what is admired); then the industry's convention, wherever the question is what something *means* (a symbol, a unit, a term, a chart's axes); then the reference that owns the piece.
3. **Ideas are taken, nothing else.** No name, logo, layout, artwork, icon, colour value or wording of theirs is copied (specification, section 10). No screenshot of another product goes into Git, a prompt or a pull request. This file describes patterns in our own words and points at public pages.
4. **A pattern is decided once.** When a pattern from here is built, it becomes a component or a rule in `docs/DESIGN_SYSTEM.md`, and from then on that file is the answer. This file is for decisions not yet made.
5. **The pull request says which.** A pull request for a new screen or component names the reference and the pattern it followed, or says why it followed none.
6. **Nothing here is a fact about the data.** What a publisher's field means comes from the publisher's file (rule 6), never from how another product shows it.

## Which reference for which piece

| Piece | Reference | Second look |
|---|---|---|
| What an analyst expects to find, and what it is called | Enverus | |
| Well symbols, production charts, units, the survey grid | Enverus | |
| The map itself: layer list, legend, drawing an area, a selection | Felt | Enverus |
| The frame: menu, search, keyboard, panels opening and closing | Linear | |
| How fast it feels: loading, moving between things | Linear | |
| Tables: filters, sorting, columns, a row's page | Stripe | Bloomberg |
| A record's details beside the map | Stripe | Felt |
| Empty, loading, error and "no data" states | Stripe | |
| Explaining a term to someone outside the field | Stripe | |
| Numbers, prices, dense comparison, small charts | Bloomberg | |
| The home page: what changed since the last visit | Bloomberg | Linear |
| The phone version | Felt (map), Linear (lists) | |
| Source lines and dates | None: rule 4 of `AGENTS.md` | |

## 1. Enverus (Prism): the industry's own conventions

**Its job:** a person who has used an oil and gas tool finds what they expect, under the name they expect. It is the check on content and meaning, not on looks. Where the question is Western Canadian (the Dominion Land Survey, a well identifier's form, Alberta's terms), geoLOGIC's geoSCOUT is the second check.

**Take:**
- One workspace where the map, a table and charts show the same set of wells, and a filter or a selection in one changes the others.
- Filtering by the fields an analyst thinks in: operator, formation, dates, depth, lateral length, status.
- A well's page built from every source about it: header, production, completion, geology.
- Production drawn the way the industry reads it: rate against time, a logarithmic scale offered, oil, gas and water told apart the same way everywhere, cumulative beside rate.
- Wells compared as a group against a group.

**Leave:** the crowded toolbars and the learning curve; a screen that assumes a geologist (specification, section 2); any score or forecast shown as an answer (specification, section 3, point 4).

**Look at:** `enverus.com`, `geologic.com`: public product pages and demonstration videos only.

## 2. Felt: the map

**Its job:** every decision about the map as something a person handles: layers, legend, drawing, selecting, the phone.

**Take:**
- The map fills the screen; everything else floats over it or sits beside it and can be closed.
- One layer list that is also the legend: each layer's name, its symbol, a switch, and what its colours mean, in one place. Ours adds the source and date to each (rule 4).
- Layers grouped by subject and folded, so thirty layers do not make a wall.
- Drawing an area as a first-class act: a shape, a line with a distance around it, a named place. The specification makes the area the starting point (section 3, point 1).
- A click opens a small card at once; the full details open from it. The map never waits for a panel.
- A link holds the view: place, zoom, layers, selection.
- The phone: the map with a sheet that slides up from the bottom.

**Leave:** styling tools and editing of the data (ours is read only); anything that sends a layer to the browser from another company's service (the Worker fetches, never the browser).

**Look at:** `felt.com`, its public maps and its help pages.

## 3. Linear: the frame, the keyboard and the speed

**Its job:** everything around the content: the menu, search, shortcuts, how panels open, and how fast it all feels. The specification makes speed a goal of its own (section 6).

**Take:**
- One search-and-command box, opened with one key from anywhere: a well, an operator, a township, a land sale, a saved area, a page, an action.
- Every frequent act has a key, and the key is shown beside the act where it is offered.
- A quiet frame: few colours, thin lines, one weight of emphasis per screen, so the data carries the colour.
- A list on the left and the chosen thing on the right, with the arrow keys moving through the list.
- Nothing blocks: the frame draws first, each part fills as it arrives, and a part that is late says so in its own place.
- Movement is short and only where it explains a change (and none under the reduced-motion setting, as today).
- A filter is a row of small tags that read as a sentence and are removed one at a time.

**Leave:** showing a change before the server has confirmed it, for anything that is saved or computed (a wrong number shown for a moment is still a wrong number); the dark theme as the default (the owner: light).

**Look at:** `linear.app`, its public method and changelog pages.

## 4. Stripe (the Dashboard and the documentation): tables, records and plain words

**Its job:** every table, every record's page, every state a screen can be in, and every explanation. The users include executives and bankers who do not know every field (specification, section 2).

**Take:**
- A table with filters above it, a count of what matched, sortable columns, columns a person can choose, and a row that opens the record.
- A record's page in a fixed order: what it is and its status at the top, the key facts in a short list, then sections, then its history as a dated list. Ours ends each section with its source line.
- Identifiers shown whole, in a fixed-width face, with a copy button. Never shortened (rule 6).
- A status is a word in a tag, with colour as the second signal.
- Each state designed, not left over: empty ("nothing here yet, and here is how to start"), loading (the shape of what is coming), an error (what happened, what to do), and for us a fourth, **not published**: a missing value is a dash with its reason, never a zero (rule 6).
- A term is explained where it stands: a short note on hover or focus, and a link to a longer page.
- An export comes from the table as filtered, and says so.

**Leave:** its gradients and marketing pages; anything about payments.

**Look at:** `stripe.com`, `docs.stripe.com`, and its public writing on accessible colour.

## 5. Bloomberg Terminal: numbers and density

**Its job:** how numbers, prices and dense comparisons are set, and how much a professional screen may hold.

**Take:**
- Numbers right-aligned in tabular figures, the same decimals down a column, the unit in the heading, the date of the figure always in sight.
- Density as a courtesy to the expert: many rows, little padding, no decoration, and everything aligned so the eye runs down a column.
- A change shown with a sign and a word or an arrow as well as a colour.
- Small charts inside rows for the trend, with the full chart one click away.
- Several panels side by side for comparing, each with its own title and date.
- A short code typed to jump straight to a thing (ours lives in the search-and-command box).

**Leave:** the black screen and the bright colours; the codes a person must learn before anything works; density on the phone.

**Look at:** `bloomberg.com/professional`, and its public writing on the terminal's design and colour accessibility.

## Considered and left out

- **geoLOGIC (geoSCOUT):** kept as Enverus's second check for Western Canadian conventions, not as a sixth voice.
- **Novi Labs:** its strength is forecasts and models, which the specification does not show as answers. To look at again if a reviewed calculation is ever designed.
- **Figma:** its idea (a canvas in the middle, a list on the left, the chosen thing's properties on the right) is here already, through Felt and Linear. It is a tool for making things, and this platform is for reading.

## Changing this file

A reference is added, dropped or given another job by a pull request of its own with the owner's word in its item. Five is the limit: one comes in only when one goes out.
