# Design record: the map

- Item: F-440
- Job: find what is in an area and read the sources together around it: who holds and buys land, what was drilled and how it produced, what runs through it (`docs/SPECIFICATION.md`, section 3; a visit, section 4, steps 2 to 6).

**Redrawn on 2026-12-04, inside the chosen frame** (F-444, `docs/design/screens/frame.md`). The first three directions were drawn when Felt led the look: the map edge to edge with cards floating over it. The look brief now holds (`docs/DESIGN_REFERENCES.md`, "The look"), and the frame has decided where the map's panels attach (frame.md, part 5): the legend docked left, what is selected docked right, the table docked under the map, a toolbar as the panel's first row holding Copy link and Save area, and only the pop-up card on the map, menus, dialogs and the phone's sheet floating. The study below stands for how each reference organizes its piece; its Felt row stands for the map, no longer for the look. The directions in part 5 are drawn again inside that frame; the first drawings stay on the canvas's second page, marked as before the frame.

## 1. Study

Written from the references' entries and pictures, before the old map's code was read again (2026-12-04).

| Piece | Reference (second look) | Pictures looked at | How the reference organizes it | Taken | Left |
|---|---|---|---|---|---|
| The map itself and the look of the whole | Felt | `felt/whole-map-screen-with-legend-panel-and-table.jpg`, `felt/legend-over-the-map.jpg`, `felt/map-controls-and-line-legend.jpg`, `felt/parcels-by-land-use-with-comparison-panel.jpg` | The map fills the window edge to edge. Everything else is a white card floating over it with a soft shadow and a close button: the legend at top left, the chosen thing at top right, the table as a drawer along the bottom. Map controls are small, together in the bottom right; the scale and credit bottom left. One thing is emphasised at a time | The map edge to edge; cards that float and close; controls together in one corner; few lines, soft edges | Felt's own styling and editing controls; its colours |
| Layer list and legend | Felt (Enverus) | `felt/legend-over-the-map.jpg`, `felt/embedded-dashboard-with-layer-switches-and-figures-card.jpg`, `felt/legend-panel-with-count-histogram-and-ranked-bars.jpg`, `novi/wells-coloured-by-range-with-legend-table-and-tabs.jpg` | The legend is the layer list: each layer a heading, a line saying what it is coloured by ("Coloured by school type"), then each colour with its words. A layer can carry a count and a small chart under its legend. Novi puts a count beside every range and a total at the foot | One list that is the legend; "coloured by" in words under each layer; a count beside each colour where we have it; layers grouped by subject and folded | Legend and List as two tabs (one list for us); a layer without its date (ours adds it, rule 4) |
| Filters | Linear (Felt, Enverus) | `linear/list-with-filter-tags.jpg`, `linear/filter-builder.jpg`, `enverus/wells-workspace-with-filters-map-bars-and-table.jpg`, `felt/dark-dashboard-cards-over-the-map.jpg` | Linear: the filters in force are a row of tags above the content, each reading as a sentence ("Operator is any of 3") with its own remove. Enverus: filters grouped by subject in a left column (Wells, Permits, Rigs), each value shown under its name. Felt: a small chart that also filters (a range dragged on a histogram) | Filters in force as a row of sentence tags over the map, removed one at a time; a layer's own filters under its name in the list; a histogram that filters, later | A permanent left column of filters (crowded); nested filter groups |
| Search | Linear | `linear/search-recent-items.jpg`, `felt/description-panel-sized-circle-legend-and-pop-up.jpg` | One box opened with one key from anywhere, recent items first, identifiers in a fixed-width face before the name; results of every kind in one list | One search box, one key ("/"), every kind (a well, a licence, an operator, a township, a land sale, a place), recent first | Linear's dark theme |
| Drawing an area | Felt (Enverus) | `felt/satellite-map-with-rings-lines-and-icons.jpg`, `felt/dark-parcels-with-distances-and-comment-thread.jpg`, `enverus/filters-map-with-buffers-table-and-bubbles.jpg` | A shape, rings at a distance around a point, a corridor along a line; the area then filters the layers and the table ("Areas of interest" as the first filter in Enverus) | The area as the first filter: a shape, a distance around a point or line, a township or a named place; it becomes a tag in the filter row | Editing features on the map (ours is read only) |
| A click, and the chosen thing | Felt (Figma, Stripe) | `felt/areas-by-range-with-a-detail-card.jpg`, `felt/detail-panel-beside-the-map.jpg`, `stripe/drawer-anatomy.jpg`, `stripe/customer-record-page-in-sections.jpg` | Felt: a click opens a small card at once at the top right, with the thing's name, a few figures and folded sections. Stripe's record: name and status at the top, a few key figures side by side, key facts as a short list of label and value, sections, then history as a dated list; identifiers whole in a fixed-width face with a copy button | A card at once on a click, its details opening from it; the record's fixed order; identifiers whole with copy; a status as a word in a tag | Scores shown as answers; the drawer's brand bar |
| The side panels | Figma (Felt) | `figma/whole-editor-with-layers-left-and-properties-right.jpg`, `figma/pieces-of-the-editor-set-side-by-side.jpg`, `figma/layers-panel-with-right-click-menu.jpg` | The middle is the work; a list on the left, the chosen thing on the right; the right panel always answers "what is selected"; sections fold and remember; a key hides both panels | Left list (layers, saved areas), right "what is selected" (nothing: the area's summary; one: its details; several: what they share and a count); one key hides both | Editing; floating tool palettes |
| The table | Stripe (Felt, TradingView) | `felt/table-with-column-summary.jpg`, `felt/whole-map-screen-with-legend-panel-and-table.jpg`, `stripe/accounts-table-with-status-count-cards-and-filter-tags.jpg`, `enverus/wells-workspace-with-filters-map-bars-and-table.jpg` | Felt: the table is a drawer along the bottom of the map, "All" or "Visible", a chosen column summarised beside it, closed with one button. Stripe: filters above, a count of what matched, sortable columns, columns chosen, a row opens the record | A drawer under the map; "In this area" or "In view"; count, sort, columns chosen; a row opens the record and shows it on the map | Raw field names as headings |
| Charts in the panels | TradingView (Enverus, Novi) | `tradingview/chart-with-crosshair-and-watchlist.jpg`, `novi/well-sticks-by-operator-with-decline-and-total-charts.jpg`, `novi/continent-of-wells-by-operator-with-two-charts.jpg` | TradingView: the crosshair's values in a fixed place above the chart, ranges (1Y, 5Y, All) under it, one switch for log. Novi/Enverus: rate against time, log offered, oil, gas and water told apart the same way everywhere | Ranges, log as one switch, values in a fixed place; each product its own chart with its own unit (one axis, one unit) | Indicators, forecasts, decline curves as an answer |
| The frame around the map | Linear | `linear/issues-in-three-groups-with-side-tree.jpg`, `linear/search-recent-items.jpg` | A quiet frame: a narrow menu, search at the top, few colours, so the content carries the colour | The slim menu; search in the frame | Its dark theme |
| The phone | Felt (Linear for lists) | `felt/phone-and-tablet-with-form-over-the-map.jpg`, `stripe/dashboard-at-three-widths.jpg` | The map on top, a sheet that slides up from the bottom holding the chosen thing | The map with one sheet from the bottom: layers, or the chosen thing | Collecting data in the field |
| Cards of figures over the map | Felt | `felt/legend-panel-with-count-histogram-and-ranked-bars.jpg`, `felt/dark-dashboard-cards-over-the-map.jpg`, `felt/story-panel-with-figures-filters-and-sized-points.jpg` | A card holds one thing: a large figure with its name, a histogram that filters by a range, ranked bars in rows with the figure right-aligned | The area's summary as such cards: counts, a spud-year histogram, operators ranked in rows | Totals with no date (ours carry the data's date) |

No picture carries the tags `date-picker` for a map or `time-slider` in Felt; the time slider is seen only in Enverus pictures, which are examples, not a look.

## 2. Scope

| What a person can do | Seen in, or asked for by | Today | Decision | Reason |
|---|---|---|---|---|
| See the map edge to edge with every layer of Alberta | Felt; specification 9 | works | drawn and built now | |
| Switch layers from one list that is also the legend, grouped by subject, each with its date and warnings | Felt; specification 4.3, rule 4 | works (F-427) | drawn and built now | |
| Filter each layer (operator, status, dates, kinds) and see the filters in force as tags | Linear, Enverus; specification 3.3 | partly (filters inside each section, no tags) | drawn and built now | |
| Search for a well, licence, operator, township, land sale or place, with one key | Linear; specification 4.2 | partly (operator box only) | drawn now, built by a tracker item | Needs a search route over several tables (backend lane) |
| Draw an area (a shape, a distance around a point or line, a township) that filters the layers and the table | Felt, Enverus; specification 3.1 | not built | drawn now, built by a tracker item | Needs the server to filter by area (backend lane) |
| A click opens a small card at once; the full details from it | Felt; specification 6 (never block the map) | partly (the full panel opens at once) | drawn and built now | |
| The chosen thing's details in the record's order, with each source about it and its date | Stripe, Novi, Enverus; specification 3.2, 4.4 | works, in the old order (well, land, facility, pipeline, rig, square) | drawn and built now | Was F-428 |
| Several things chosen: what they share and a count | Figma | not built | drawn now, built by a tracker item | Needs selecting several (shift-click or an area) |
| Nothing chosen: the area's summary (counts, operators ranked, spud years) | Figma, Felt | not built | drawn now, built by a tracker item | Needs the area's counts from the server |
| A table of what is in the area or in view, filtered, sorted, rows tied to the map | Felt, Stripe; specification 3.3, 4.5 | not built | drawn now, built by a tracker item | Was F-429; needs a table route per layer |
| Production charts with ranges and log | TradingView, Enverus | partly (no ranges, no log) | drawn and built now | |
| A link that holds the view | Felt | not built | drawn and built now | Needs no server: the address holds place, zoom, layers and the selection |
| Save an area, a list or a note; alerts | Specification 7 | not built | drawn now, built by tracker items | Needs new tables (backend lane) |
| Export the table, the map image, a selection's PDF | Specification 8 | not built | left out of this drawing | "Early on but not right away" (owner); placed later with the table |
| Map or satellite | Felt | works | drawn and built now | |
| Ask the map | Specification 11 | built, switched off until section H | drawn now as a mode of search, built when switched on | Rule 10 |
| Colour by operator | the owner (F-302) | works | drawn and built now | |
| Jump to the next or last land sale | the owner (F-242) | works | drawn and built now, as a search suggestion and in Land sales' legend | |
| Prices (charts, nothing on the map) | the owner (F-285) | works, as a layer section | question 5 | |
| The phone: the map with a sheet from the bottom | Felt; specification 6 | partly | drawn now, built by a tracker item | Was F-430 |
| The logo | the owner, 2026-12-04 | none | a placeholder drawn, at its place and size | No logo is designed in this item |

## 3. Kept from the old map

Read from the old map once, after 1 and 2 (`apps/web/src/components/FullPageMap.tsx` and the layers' files).

| Kept | Where it is today |
|---|---|
| Every layer and its filters: wells and licences (operator, spud years, statuses), formations' outlines (each by itself, the Duvernay on at first), land sales (year or dates, rights, buyer, states), Crown land today (kinds, holder, rights), facilities (kinds, operator), pipelines (substance, status, licensee), rigs (on a well now, or every move in 90 days), geology maps (depth or thickness of a formation), the township grid, the other services' layers (switched off by policy) | `St37Wells.tsx`, `Formations.tsx`, `LandSales.tsx`, `Land.tsx`, `Facilities.tsx`, `Pipelines.tsx`, `Rigs.tsx`, `GeologyMaps.tsx`, `TownshipGrid.tsx`, `MapLayers.tsx` |
| What is on when the map opens: wells and the Duvernay outline; the township grid | the hooks' defaults (F-284) |
| Which thing a click picks first: rigs, then wells, then facilities, then pipelines, then land sales and land; a click on nothing names the grid square | `FacilityMap.tsx` key order; `FullPageMap.tsx` `pickLand` |
| What each colour means: a well's status colours (the industry's), land sale price bands, land kinds, facility kinds, pipeline substances, rig states, formation outlines, geology ramps; every legend from the same definition as the map | `lib/st37Map.ts` and each layer's legend |
| Each layer's date, and a carried value's own date | each layer's legend and "About the data" |
| The data's warnings: preliminary (AER daily lists), not an official version, the Alberta Geological Survey's caveats, production months not yet confirmed by a full Petrinex load, months not read | each layer's `about()`, `Production.tsx` |
| One operator box filling every layer's operator; colour by operator, the ten in view | `FullPageMap.tsx` (F-302) |
| A starting point from the home page (`?start=`), read once | `FullPageMap.tsx` (F-426) |
| The well's details: status, licence, field and pool, depths, the plan, the legs, 3D, geology, production by leg, frac, royalty estimate | `St37Panel.tsx` |
| The base map's own credit; no publisher's credit (F-424) | `FacilityMap.tsx` |
| The map is drawn light only for now | `App.tsx`, `useLightOnly` |

## 4. Questions for the owner

| Question | Recommendation | The owner's answer, with its date |
|---|---|---|
| 1. Which direction (A, B or C), and in which palette? | A's three docked panels, with B's area summary as what the right panel shows when nothing is selected (question 4); the current palette, since the study palette waits for F-443 | A (the owner, 2026-12-04, choosing A over A with B's area summary) |
| 2. A click: a small card on the map at once and the details in the right panel, or the details only? | Both: the card at once beside the thing (Felt; the map never waits), the details in the right panel as they load | |
| 3. The table: docked under the map (A, B), or a tab of the right column (C)? | Under the map, closed until asked for, so the details stay beside it | |
| 4. With nothing chosen, should the right side show the area's summary (counts, operators ranked, spud years), or stay empty for the map? | The summary, drawn as B's left panel: the four figures with their dates, wells by spud year, operators ranked | Nothing: "I don't think there should be anything when nothing's clicked" (the owner, 2026-12-04). Read as: the right panel is closed until something is clicked, and the map takes its room |
| 5. Prices draw nothing on the map. Keep them in the layer list, or move them to their own card reached from the frame (and the home page)? | Their own card, out of the layer list | |
| 6. Ask the map, once it is switched on: its own button, or a mode of the search box? | A mode of the search box | |

## 5. Directions

Drawn on the design canvas "Map directions" (the owner's private link, given in the thread), page "In the new frame", each inside the chosen frame (the top bar with search, the left menu with the saved areas, the page as one bordered panel), with placeholders in brackets instead of records. The logo is the frame's placeholder, 24 by 24, at the top left. In every direction: the panel's first row is the toolbar (Draw area, Measure, Base map; the filters in force as sentence tags with "+ Filter", the area first among them; the keys that fold each panel; Copy link and Save area); a click marks the thing on the map and opens a small card beside it at once (Felt), while its details fill the right panel; a thin line along the foot of the map gives the township under the pointer, the scale and the base map's credit (TradingView's status line); each layer shows its date and its warnings in the legend.

- **A. Three docked panels (Figma's arrangement; current palette).** The legend on the left, 272 pixels, with tabs "Legend / All layers" (Felt's second tab): the layers on, grouped by subject, each with "coloured by" in words, its colours with a count beside each (Novi), its date and its warnings. What is selected on the right, 320 pixels, in the record's order (Stripe): the kind, the name with its status as a word in a tag, the identifier whole with Copy, three key figures side by side, the key facts as label and value, then folded sections (production, plan and legs, geology, frac, royalty estimate, land around it), each with its date. The table docked under the map, open here (Felt's drawer, Stripe's table): "In this area / In view", a count, sortable columns, Columns, the chosen row marked.
- **B. Area first (the specification's starting point; Felt's figure cards; study palette).** The left panel answers "what is in this area" before any layer: the area's name and size, four figures each with its date (wells, licences in the last 30 days, land sale parcels, pipelines), wells by spud year as a small histogram, operators ranked by wells (Felt's ranked bars); the layers and legend folded under it, naming what is on. What is selected on the right as in A. The table closed to one line under the map, with its count and key. In the study palette: a warm stone neutral and a deep teal accent, the data colours unchanged.
- **C. Workspace (Enverus and Novi: map, chart and table of the same wells; current palette).** A narrower legend on the left; the map in the middle; one wide column on the right, 470 pixels, with three tabs, Selected, Table and Charts, so the table and the charts take the place of the details rather than the map's height. Charts shown: oil and gas by month for the wells in the area, one unit per chart, ranges 1Y, 5Y and All, a Log scale switch, the value under the pointer in a fixed place above the chart (TradingView), the months not yet confirmed named under it, and the source's date.
- **On a phone (all three).** The frame's phone header (the logo, the area as a menu, search, the person) and bottom tabs; a row of map tools (Legend, Filters with their count, Draw area, Table); the chosen thing in a sheet from the bottom with its name, status, identifier and two figures, dragged up for the full details (Felt).

**The study palette (direction B):** as first drawn, a warm stone neutral for the frame and panels and a deep teal accent for selection and focus, the status ramps and data colours as they are. Sketch values only; worked out and checked for contrast only if chosen, and made tokens only after F-443.

- Chosen: A, three docked panels, in the current palette; with nothing selected the right panel is closed and the map takes its room (the owner, 2026-12-04). Questions 2, 3, 5 and 6 are still open.

## 6. Where each component came from

_Written when the map is built._
