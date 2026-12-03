# Pictures of the design references (F-417)

Pictures of the screens of the products in `docs/DESIGN_REFERENCES.md`, to look at while a screen or a component is designed. That file's section "Pictures" says what a picture may and may not show, who may take one and where one may go; read it before adding any. That file's rules hold here too: a picture is for looking at, nothing in it is copied into the product, and nothing in it is a fact about the data.

## The form

- **One folder per reference,** named as below: `enverus`, `geologic`, `felt`, `linear`, `figma`, `stripe`, `bloomberg`, `tradingview`, `github`, `carbon`. A folder is made with its first picture.
- **One row per picture** in that reference's table below, in the same pull request as the picture. A picture without its row, or a row without its picture, is removed.
- **The file:** PNG, JPEG or WebP; at most 1600 pixels wide and 500 KB; named in lower-case words joined by hyphens for what it shows (`layer-list-with-legend.png`).
- **Kept whole:** a picture a company published of its own product is kept as published: nothing in it is cropped, covered or redrawn (the owner, 2026-12-03). Making it smaller to fit the limits is all that is done to it. A picture the owner captured behind a sign-in is cleaned first, as `docs/DESIGN_REFERENCES.md`, "Pictures", says.
- **A product that has changed:** the new picture is a new file with a new row, and the old file and its row are removed in the same pull request. A file is never edited in place.
- **The row says:**
  - **File:** its name.
  - **Source:** the public address it was taken from; or "the owner, behind sign-in"; or, for a picture the owner gave that a company published of its own product, "the owner; the publisher's own picture of its product".
  - **Captured:** the date, or "given" and the date the owner gave it.
  - **Shows:** what is on the screen, piece by piece, in plain words: enough to tell without opening it whether it is the example wanted.
  - **Tags:** the pieces it shows, from the list under "Finding a picture".
  - **Take:** the pattern to look at, which is one that the reference's entry in `docs/DESIGN_REFERENCES.md` names; "—" when the picture shows none of them and is kept only as an example of the piece.
  - **Leave:** what in the picture is not to be followed.

## Finding a picture

Search this file for a tag (`bubble-chart`, `filter-values`) to find every picture that shows that piece, in any reference. A row's tags say what the picture shows, not whether it is good. A new tag is added to this list in the pull request that first uses it.

- **Whole screens:** `map-screen` (the map with its panels), `dashboard` (several charts on one page), `home`, `list`.
- **The map:** `map`, `legend`, `map-controls`, `icons` (things drawn as symbols), `sized-points`, `well-sticks` (horizontal wells drawn as lines), `land-grid`, `land-parcels`, `time-slider`, `count` (how many things are in view or chosen).
- **Around the content:** `side-panel`, `side-menu`, `toolbar`, `tabs`, `search`, `filters`, `filter-values` (choosing a filter's values), `display-options`, `templates`, `form`, `upload`, `data-flow`.
- **Tables and figures:** `table`, `pagination`, `dense-numbers`, `headline-figures` (a few large figures with their names), `bars-in-rows` (a small bar beside a figure in a row).
- **Charts:** `bar-chart` (ranked, lying down), `column-chart`, `stacked-columns`, `line-chart`, `bubble-chart`, `pie-chart` (rings too), `box-plot`, `radar-chart`, `crosshair`, `chart-options` (switches on a chart: logarithmic, legend, zoom).
- **States:** `status`, `empty-state`, `loading`.
- **How a thing is made:** `anatomy` (parts labelled), `spacing`.
- **Subject:** `wells`, `operators`, `prices`, `power` (electricity and renewables), `finance`.
- **Background:** `light`, `dark`.

**The pictures the owner gave of Enverus and Bloomberg** (the owner, 2026-12-03) are examples of what such tools put on a screen, to find when a like piece is built. They are not a look to follow and our design is not held to them; their rows describe and do not judge.

## Enverus

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `enverus/wells-map-with-bar-and-bubble-charts.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A workspace of wells across North America: the map coloured by play with a date slider and a count under it; four ranked bar charts (by play, sub-play, interval, year); a bubble chart of operators on two measures; workspace tabs and a toolbar of tools above | `map-screen` `dashboard` `map` `time-slider` `count` `bar-chart` `bubble-chart` `tabs` `toolbar` `wells` `operators` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/status-legend-map-with-bars-and-stacked-columns.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | Points on a map coloured by project status with the legend over the map; two ranked bar charts (by type, by status); stacked columns by year; date slider and count under the map | `dashboard` `map` `legend` `time-slider` `count` `bar-chart` `stacked-columns` `status` `power` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/rigs-map-with-stacked-columns-through-time.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A regional map with named areas outlined and rigs as icons; stacked columns of the count by month; a second chart of the same as shares of 100% | `dashboard` `map` `icons` `stacked-columns` `wells` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/sized-points-map-with-pie-and-columns.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | Points on a map sized by amount and coloured by sector; a pie chart of the count by sector with labels inside; columns ranked by amount | `dashboard` `map` `sized-points` `pie-chart` `column-chart` `tabs` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/well-sticks-map-with-status-bars-and-bubbles.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A close map of a land grid with horizontal wells drawn as sticks, coloured by interval; ranked bars by interval and by well status (proposed, producing, completed, drilled, permitted); two bubble charts of operators | `dashboard` `map` `well-sticks` `land-grid` `time-slider` `count` `bar-chart` `bubble-chart` `status` `wells` `operators` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/icon-map-with-symbol-legend-and-charts.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A map of sites drawn as icons by kind and coloured by size class, with both legends over the map; stacked columns by month; a bubble chart by state | `dashboard` `map` `icons` `legend` `stacked-columns` `bubble-chart` `power` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/pins-map-with-many-line-chart.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A map of pins coloured in five ranges with the legend over it; a line chart of many series through time, with switches for brush filter, zoom, logarithmic scale and legend, and the series named under it | `dashboard` `map` `legend` `line-chart` `chart-options` `prices` `power` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/parcels-map-with-filters-and-summary-tiles.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A filter panel on the left in groups; a map of land parcels coloured in five ranges with its legend; ten tiles each with one figure, its name and how it is worked out | `map-screen` `filters` `map` `legend` `land-parcels` `headline-figures` `count` `power` `dark` | Filtering by the fields an analyst thinks in | Its look and its crowding |
| `enverus/dashboard-of-map-bars-columns-and-bubbles.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A whole dashboard: a small map with date slider and count; four ranked bar charts (by territory, county, status, type); columns by quarter; a bubble chart of companies with labels that overlap | `dashboard` `map` `time-slider` `count` `bar-chart` `column-chart` `bubble-chart` `toolbar` `power` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/dashboard-with-two-legends-and-box-plot.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A dashboard: a map with two legends over it (one in five ranges, one by status); three ranked bar charts; a box plot with every point drawn, by county, with a logarithmic switch | `dashboard` `map` `legend` `count` `bar-chart` `box-plot` `chart-options` `status` `power` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/category-map-with-ranked-bars.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A map of points by category with its legend, date slider and count; one ranked bar chart of owners with the count in each label | `dashboard` `map` `legend` `time-slider` `count` `bar-chart` `power` `dark` | One workspace where the map and the charts show the same set | Its look and its crowding |
| `enverus/filters-map-with-buffers-table-and-bubbles.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A filter panel in groups with the chosen values under each name; a map with circles drawn around chosen sites and the parcels inside them; a table with a filter and a sort in each column heading, a selection count, a column-set picker and pages; a bubble chart | `map-screen` `filters` `map` `table` `pagination` `bubble-chart` `land-parcels` `toolbar` `power` `dark` | One workspace where the map, a table and charts show the same set | Its look and its crowding |
| `enverus/dense-parcels-map-with-table-bars-and-pie.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A map covered in parcels coloured in ranges, the count under it (5.5 million); a table with pages ("Showing 1 to 25 of ..."); ranked bars by region, a ring chart, a bubble chart; the filter panel on the left | `dashboard` `filters` `map` `table` `pagination` `bar-chart` `pie-chart` `bubble-chart` `land-parcels` `dark` | One workspace where the map, a table and charts show the same set | Its look and its crowding |
| `enverus/home-with-ask-box-templates-and-recent-work.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | The home page: a left menu (welcome, templates, saved, teams, resources); a box to ask a question; a row of templates by subject, each a small picture of a dashboard with a title and a line of words; under it, recent work as cards, each a small picture of the workbook with its name, a search box and a switch between cards and a list. The whole browser window, as published | `home` `search` `templates` `tabs` `side-menu` `dark` | — | Its look |
| `enverus/wells-workspace-with-filters-map-bars-and-table.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A wells workspace in one basin: the filter panel in groups (areas, wells, permits, rigs) with the chosen values under each name; the map with well sticks, rig icons and named areas, a legend switch, date slider and count; three ranked bar charts (by operator, by interval); the wells table with identifiers as links, column filters and pages. The whole browser window, as published | `map-screen` `filters` `map` `well-sticks` `icons` `time-slider` `count` `bar-chart` `table` `pagination` `toolbar` `tabs` `wells` `operators` `dark` | One workspace where the map, a table and charts show the same set | Its look and its crowding |
| `enverus/filter-value-picker-open-over-the-map.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | The same workspace with one filter open over the map: the list of well statuses, each with its count and a tick box, a search box with "contains", sort, select and copy, an "exclude" switch; each filter in the panel has its own on and off switch; the charts already narrowed. The whole browser window, as published | `filters` `filter-values` `status` `count` `map` `bar-chart` `table` `wells` `dark` | Filtering by the fields an analyst thinks in | Its look and its crowding |
| `enverus/data-source-flow-under-charts.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | Above: a radar chart, columns by month and ranked bars. Below: a data source being made as a flow of boxes joined by lines (upload a file, filter, join, publish), each box with its rows and columns, and a panel for the uploaded file with a type for each column | `data-flow` `upload` `radar-chart` `column-chart` `bar-chart` `form` `dark` | — | Its look |
| `enverus/light-dashboard-map-bars-and-box-plots.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A dashboard on a light background: a map of wells; four ranked bar charts; three box plots with every point drawn, by operator; a bubble chart of operators | `dashboard` `map` `bar-chart` `box-plot` `bubble-chart` `wells` `operators` `light` | Wells compared as a group against a group | Its look and its crowding |

## geoLOGIC

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|

## Felt

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `felt/whole-map-screen-with-legend-panel-and-table.jpg` | `https://help.felt.com/getting-started/tour-the-interface` | 2026-12-03 | A whole map screen: legend on the left, the chosen layer's panel on the right, its table below | `map-screen` `map` `legend` `side-panel` `table` `light` | The map fills the screen and everything else floats over it or sits beside it and can be closed; the legend carries counts and totals for the layer | The styling controls in the right panel (ours is read only); the toolbar's editing tools |
| `felt/legend-over-the-map.jpg` | `https://help.felt.com/layers/legend` | 2026-12-03 | A legend floating over a map with two layers: points by category, areas by a five-step range | `map` `legend` `light` | One layer list that is also the legend: each layer's name, its symbols and what its colours mean, in one place | No source or date on a layer (ours adds both, rule 4) |
| `felt/map-controls-and-line-legend.jpg` | `https://help.felt.com/maps/navigate-the-map` | 2026-12-03 | A map of lines by category, its legend, and the zoom, locate and help controls bottom right; scale and attribution bottom left | `map` `map-controls` `legend` `light` | Map controls small and in one corner; the attribution always in sight | — |
| `felt/detail-panel-beside-the-map.jpg` | `https://help.felt.com/getting-started/tour-the-interface` | 2026-12-03 | Many points by status, the legend, and the chosen layer's panel in sections | `map` `legend` `side-panel` `tabs` `status` `light` | A panel that sits over the map's edge and closes, with tabs and folded sections; status shown by colour and an icon, named in the legend | The styling controls themselves; status told apart by colour alone at this zoom |
| `felt/table-with-column-summary.jpg` | `https://help.felt.com/tools/table` | 2026-12-03 | A layer's table under the map, one column chosen, its minimum, maximum, mean and sum beside it | `map` `table` `light` | The table sits beside the map and can be closed, and a chosen column is outlined on both | The column's raw field names as headings |

## Linear

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `linear/list-with-filter-tags.jpg` | `https://linear.app/docs/filters` | 2026-12-03 | A grouped list with its filters as a row of tags above it | `list` `filters` `status` `dark` | A filter is a row of small tags that read as a sentence and are removed one at a time; a quiet frame where only status carries colour | The dark theme as the default (the owner: light) |
| `linear/filter-builder.jpg` | `https://linear.app/docs/filters` | 2026-12-03 | A filter built from several conditions joined by "and" and "or" | `filters` `filter-values` `dark` | Each condition reads as a sentence (field, "is", value) and has its own remove button | Nested groups, until a screen needs them |
| `linear/display-options.jpg` | `https://linear.app/docs/display-options` | 2026-12-03 | The popover that sets a list's grouping, ordering and which properties show | `list` `display-options` `dark` | A quiet frame: few colours, thin lines; the choice of columns as small toggles in one place | The dark theme as the default |
| `linear/search-recent-items.jpg` | `https://linear.app/docs/search` | 2026-12-03 | The search box open on recent items, each with its identifier and status | `search` `list` `status` `dark` | One search box reached from anywhere; identifiers in a fixed-width face before the title; a list on the left and the chosen thing on the right | — |

## Figma

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|

## Stripe

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `stripe/dashboard-with-side-drawer.jpg` | `https://docs.stripe.com/stripe-apps/design` | 2026-12-03 | The Dashboard's home with a drawer open on its right, the parts labelled | `home` `side-panel` `headline-figures` `anatomy` `light` | A record's panel opens beside the page without replacing it; the key figure with its date and time under it | The drawer's brand colour bar; anything about payments |
| `stripe/drawer-anatomy.jpg` | `https://docs.stripe.com/stripe-apps/design` | 2026-12-03 | The parts of a drawer, labelled: what it is, title, secondary line, a link out, an action, the content | `side-panel` `anatomy` `light` | A record's page in a fixed order: what it is at the top, the key facts, then sections | The app dock and marketplace entry |

## Bloomberg Terminal

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `bloomberg/scenario-table-by-sector.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A table of sectors down the side, opening to rows beneath, and scenarios across the top, each with three columns (portfolio, benchmark, difference); a row of tabs each with a tick box; a workspace picker and an "unsaved updates" warning | `table` `dense-numbers` `tabs` `toolbar` `finance` `dark` | Density: many rows, little padding, everything aligned so the eye runs down a column | The black screen and the bright colours |
| `bloomberg/report-with-headline-figures-table-and-charts.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A report page: pickers down the left (portfolio, date, benchmark, currency); five headline figures across the top; a table by sector; a ring chart with its legend; a bar chart of three effects; two ranked tables (top five, bottom five) | `dashboard` `headline-figures` `filters` `table` `pie-chart` `bar-chart` `dense-numbers` `finance` `dark` | Several panels side by side for comparing, each with its own title | The black screen and the bright colours |
| `bloomberg/form-in-numbered-sections.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A form in four numbered sections that fold (goals, universes, constraints, properties), each a small table with an Add button, cells that can be typed in shown in another colour, and a remove button at the end of each row; tabs for the steps above | `form` `table` `tabs` `toolbar` `finance` `dark` | — | The black screen and the bright colours |
| `bloomberg/summary-panels-over-ranked-tables.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | Four summary panels across the top, each a short ranked list with a bar beside each figure; tabs; below, tables side by side, one with the portfolio's facts and two ranked lists of fifteen | `dashboard` `headline-figures` `bars-in-rows` `table` `tabs` `dense-numbers` `finance` `dark` | Several panels side by side for comparing, each with its own title; numbers right-aligned | The black screen and the bright colours |
| `bloomberg/ranked-list-with-bars-in-rows.jpg` | the owner; the publisher's own picture of its product | given 2026-12-03 | A headline change with its sign and two small columns; a panel of two effects with a coloured mark each; a ranked list of contributors, each with its figure and a bar in the row; a second table of the same effects beside it | `bars-in-rows` `table` `tabs` `headline-figures` `dense-numbers` `finance` `dark` | A change shown with a sign as well as a colour; small charts inside rows | The black screen and the bright colours |

## TradingView

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `tradingview/chart-with-crosshair-and-watchlist.jpg` | `https://www.tradingview.com/chart/` | 2026-12-03 | A price chart with the crosshair on one day, a watchlist and the chosen symbol's figures on the right | `line-chart` `crosshair` `side-panel` `prices` `dense-numbers` `light` | The crosshair's values in a fixed place above the chart, and its date and value on the axes; a row of ranges under the chart; the last figure with the time it was updated | The drawing tools on the left, the trading buttons, the promotion, the news summary; red and green as the only sign of a change |

## GitHub

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `github/empty-state-anatomy.jpg` | `https://primer.style/product/ui-patterns/empty-states/` | 2026-12-03 | The parts of an empty state, labelled: picture, main line, second line, one action, one link | `empty-state` `anatomy` `light` | The parts of an empty inbox: what is not here yet, one line of why, and the one way to start | — |
| `github/empty-state-example.jpg` | `https://primer.style/product/ui-patterns/empty-states/` | 2026-12-03 | An empty list with its line of explanation and its action | `empty-state` `list` `light` | An empty list says what belongs here and offers the first step | Its illustration |

## Carbon

| File | Source | Captured | Shows | Tags | Take | Leave |
|---|---|---|---|---|---|---|
| `carbon/table-anatomy.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines` | 2026-12-03 | A table's parts, numbered: title and description, toolbar, column headers, rows, pagination | `table` `toolbar` `pagination` `anatomy` `light` | Each component's parts named before it is built | Its colours and the filled blue button (ours are in the tokens) |
| `carbon/table-row-heights.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines` | 2026-12-03 | The same table at five row heights, header, row and pagination each | `table` `pagination` `spacing` `light` | Heights for controls and rows from one scale, so a dense table and a form use the same pieces | Five heights: ours is three |
| `carbon/skeleton-table.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/loading` | 2026-12-03 | A table while it loads: the header and rows as grey bars | `table` `loading` `light` | A loading state that has the shape of what is coming | — |
| `carbon/empty-state-anatomy.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states` | 2026-12-03 | An empty page, its parts numbered: picture, title, body, action, link | `empty-state` `anatomy` `light` | Every state of a component written down, the empty one among them | Its illustration |
| `carbon/status-indicator-anatomy.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators` | 2026-12-03 | Four kinds of status mark, each with its symbol and its label | `status` `anatomy` `light` | A status has a shape and a word as well as a colour | — |
| `carbon/status-icon-and-word-in-a-table.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators` | 2026-12-03 | A table whose status column shows an icon of its own shape and a word for each state | `table` `status` `light` | A status in a table: icon, shape and word together, the same in every row | Its colours |
| `carbon/filter-categories-beside-results.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/filtering` | 2026-12-03 | Filters by category down the left of a list of results, with a count of those chosen and a reset | `filters` `filter-values` `list` `light` | When to use a pattern and when not: several categories of filter beside the results, changing them at once | — |
| `carbon/filter-batch-apply.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/filtering` | 2026-12-03 | A filter panel opened from a table's toolbar, with Reset and Apply | `filters` `filter-values` `table` `toolbar` `light` | The other way: choices gathered and applied in one step, for a slow list | — |
| `carbon/spacing-in-a-form.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/foundations/spacing/overview` | 2026-12-03 | A form with the spacing step between each field marked | `form` `spacing` `light` | Spacing as a short ladder of steps, with a stated use for each | Its step names (ours are the 4 px grid of the design system) |
