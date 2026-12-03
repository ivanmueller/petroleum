# Pictures of the design references (F-417)

Pictures of the screens of the products in `docs/DESIGN_REFERENCES.md`, to look at while a screen or a component is designed. That file's section "Pictures" says what a picture may and may not show, who may take one and where one may go; read it before adding any. That file's rules hold here too: a picture is for looking at, nothing in it is copied into the product, and nothing in it is a fact about the data.

## The form

- **One folder per reference,** named as below: `enverus`, `geologic`, `felt`, `linear`, `figma`, `stripe`, `bloomberg`, `tradingview`, `github`, `carbon`. A folder is made with its first picture.
- **One row per picture** in that reference's table below, in the same pull request as the picture. A picture without its row, or a row without its picture, is removed.
- **The file:** PNG, JPEG or WebP; at most 1600 pixels wide and 500 KB; named in lower-case words joined by hyphens for what it shows (`layer-list-with-legend.png`).
- **A product that has changed:** the new picture is a new file with a new row, and the old file and its row are removed in the same pull request. A file is never edited in place.
- **The row says:**
  - **File:** its name.
  - **Source:** the public address it was taken from, or "the owner, behind sign-in".
  - **Captured:** the date.
  - **Shows:** the screen and the piece, in a few words.
  - **Take:** the pattern to look at, which is one that the reference's entry in `docs/DESIGN_REFERENCES.md` names.
  - **Leave:** what in the picture is not to be followed.

## Enverus

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|

## geoLOGIC

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|

## Felt

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|
| `felt/map-legend-panel-and-table.jpg` | `https://help.felt.com/getting-started/tour-the-interface` | 2026-12-03 | A whole map screen: legend on the left, the chosen layer's panel on the right, its table below | The map fills the screen and everything else floats over it or sits beside it and can be closed; the legend carries counts and totals for the layer | The styling controls in the right panel (ours is read only); the toolbar's editing tools. One account picture in the toolbar is covered |
| `felt/legend-over-the-map.jpg` | `https://help.felt.com/layers/legend` | 2026-12-03 | A legend floating over a map with two layers: points by category, areas by a five-step range | One layer list that is also the legend: each layer's name, its symbols and what its colours mean, in one place | No source or date on a layer (ours adds both, rule 4) |
| `felt/map-controls-and-line-legend.jpg` | `https://help.felt.com/maps/navigate-the-map` | 2026-12-03 | A map of lines by category, its legend, and the zoom, locate and help controls bottom right; scale and attribution bottom left | Map controls small and in one corner; the attribution always in sight | — |
| `felt/detail-panel-beside-the-map.jpg` | `https://help.felt.com/getting-started/tour-the-interface` | 2026-12-03 | Many points by status, the legend, and the chosen layer's panel in sections | A panel that sits over the map's edge and closes, with tabs and folded sections; status shown by colour and an icon, named in the legend | The styling controls themselves; status told apart by colour alone at this zoom |
| `felt/table-with-column-summary.jpg` | `https://help.felt.com/tools/table` | 2026-12-03 | A layer's table under the map, one column chosen, its minimum, maximum, mean and sum beside it | The table sits beside the map and can be closed, and a chosen column is outlined on both | The column's raw field names as headings |

## Linear

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|
| `linear/list-with-filter-tags.jpg` | `https://linear.app/docs/filters` | 2026-12-03 | A grouped list with its filters as a row of tags above it | A filter is a row of small tags that read as a sentence and are removed one at a time; a quiet frame where only status carries colour | The dark theme as the default (the owner: light) |
| `linear/filter-builder.jpg` | `https://linear.app/docs/filters` | 2026-12-03 | A filter built from several conditions joined by "and" and "or" | Each condition reads as a sentence (field, "is", value) and has its own remove button | Nested groups, until a screen needs them |
| `linear/display-options.jpg` | `https://linear.app/docs/display-options` | 2026-12-03 | The popover that sets a list's grouping, ordering and which properties show | A quiet frame: few colours, thin lines; the choice of columns as small toggles in one place | The dark theme as the default |
| `linear/search-recent-items.jpg` | `https://linear.app/docs/search` | 2026-12-03 | The search box open on recent items, each with its identifier and status | One search box reached from anywhere; identifiers in a fixed-width face before the title; a list on the left and the chosen thing on the right | — |

## Figma

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|

## Stripe

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|
| `stripe/dashboard-with-side-drawer.jpg` | `https://docs.stripe.com/stripe-apps/design` | 2026-12-03 | The Dashboard's home with a drawer open on its right, the parts labelled | A record's panel opens beside the page without replacing it; the key figure with its date and time under it | The drawer's brand colour bar; anything about payments |
| `stripe/drawer-anatomy.jpg` | `https://docs.stripe.com/stripe-apps/design` | 2026-12-03 | The parts of a drawer, labelled: what it is, title, secondary line, a link out, an action, the content | A record's page in a fixed order: what it is at the top, the key facts, then sections | The app dock and marketplace entry |

## Bloomberg Terminal

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|

## TradingView

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|
| `tradingview/chart-with-crosshair-and-watchlist.jpg` | `https://www.tradingview.com/chart/` | 2026-12-03 | A price chart with the crosshair on one day, a watchlist and the chosen symbol's figures on the right | The crosshair's values in a fixed place above the chart, and its date and value on the axes; a row of ranges under the chart; the last figure with the time it was updated | The drawing tools on the left, the trading buttons, the promotion, the news summary; red and green as the only sign of a change |

## GitHub

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|
| `github/empty-state-anatomy.jpg` | `https://primer.style/product/ui-patterns/empty-states/` | 2026-12-03 | The parts of an empty state, labelled: picture, main line, second line, one action, one link | The parts of an empty inbox: what is not here yet, one line of why, and the one way to start | — |
| `github/empty-state-example.jpg` | `https://primer.style/product/ui-patterns/empty-states/` | 2026-12-03 | An empty list with its line of explanation and its action | An empty list says what belongs here and offers the first step | Its illustration |

## Carbon

| File | Source | Captured | Shows | Take | Leave |
|---|---|---|---|---|---|
| `carbon/table-anatomy.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines` | 2026-12-03 | A table's parts, numbered: title and description, toolbar, column headers, rows, pagination | Each component's parts named before it is built | Its colours and the filled blue button (ours are in the tokens) |
| `carbon/table-row-heights.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines` | 2026-12-03 | The same table at five row heights, header, row and pagination each | Heights for controls and rows from one scale, so a dense table and a form use the same pieces | Five heights: ours is three |
| `carbon/skeleton-table.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/loading` | 2026-12-03 | A table while it loads: the header and rows as grey bars | A loading state that has the shape of what is coming | — |
| `carbon/empty-state-anatomy.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states` | 2026-12-03 | An empty page, its parts numbered: picture, title, body, action, link | Every state of a component written down, the empty one among them | Its illustration |
| `carbon/status-indicator-anatomy.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators` | 2026-12-03 | Four kinds of status mark, each with its symbol and its label | A status has a shape and a word as well as a colour | — |
| `carbon/status-icon-and-word-in-a-table.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators` | 2026-12-03 | A table whose status column shows an icon of its own shape and a word for each state | A status in a table: icon, shape and word together, the same in every row | Its colours |
| `carbon/filter-categories-beside-results.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/filtering` | 2026-12-03 | Filters by category down the left of a list of results, with a count of those chosen and a reset | When to use a pattern and when not: several categories of filter beside the results, changing them at once | — |
| `carbon/filter-batch-apply.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/patterns/filtering` | 2026-12-03 | A filter panel opened from a table's toolbar, with Reset and Apply | The other way: choices gathered and applied in one step, for a slow list | — |
| `carbon/spacing-in-a-form.jpg` | `https://www.carbondesignsystem.com/building-blocks/core/foundations/spacing/overview` | 2026-12-03 | A form with the spacing step between each field marked | Spacing as a short ladder of steps, with a stated use for each | Its step names (ours are the 4 px grid of the design system) |
