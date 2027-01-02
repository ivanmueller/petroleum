# The map workspace's contract: what it reads from the Worker

The written contract of F-370's rule for the map workspace of the new app `apps/console` (F-456, step 2 of its order; the board approved by the owner, `docs/design/console/map-workspace-1796422605-a18d.dc.html`). It says which of the Worker's routes each piece of the board reads, what in their answers it uses, and what the board shows that no route answers yet. The app is built against this file and the made-up records follow it; it changes only by a reviewed pull request, before any code that depends on the change.

Read against `main` at `cab165e`. Where this file and the Worker's code disagree, the code is what answers and this file is wrong: the pull request that finds it corrects this file first.

## 1. The order (the owner, 2026-12-04)

1. **Made-up records on the web first.** The console is deployed with every layer reading made-up records in this contract's shapes, never the Worker's data routes. The owner checks it on the deployed address.
2. **Then real data, one layer at a time.** Each layer is switched from the made-up records to its route by a pull request of its own, after the one before it is checked by the owner. Order proposed: wells, the well's panel, pipelines, land sales, the township grid. Each real layer is marked "under review" until its section's audit is signed off (F-456, "Data").

## 2. What holds for every route

- **Address.** The Worker's prefix is `/api/v1`; every route below is under `/api/v1/petroleum` unless named in full. The app calls the Worker of the address it is served from; nothing else, and never a publisher's server (`AGENTS.md`, "Intended architecture").
- **Sign-in.** Every route needs a signed-in person: the Supabase session's access token as `Authorization: Bearer <token>`. Without one, 401 `UNAUTHENTICATED`. The session must have passed the second factor (`aal2`): one that has not gets 403 `MFA_REQUIRED`, and the app asks for the second factor, never says the account has no access. A signed-in person who is not a member gets 403 `FORBIDDEN`: the app shows no data and says the account has no access. Owner-only mode (F-400, not built) will add its own refusal, named in this file when it is built; until then any other 403 is treated as `FORBIDDEN`.
- **Errors.** `{ "error": { "code": string, "message": string } }` with the status. Codes the workspace meets: `UNAUTHENTICATED` (401), `MFA_REQUIRED` (403), `VALIDATION_FAILED` (400), `NOT_FOUND` (404), `FORBIDDEN` (403), `PETROLEUM_NOT_READY` (503: the database is being updated; the layer says so and offers to try again), and `DATABASE_UNAVAILABLE` (503: the database cannot be reached). A layer that fails keeps nothing from an earlier answer on show as if current: it says it failed.
- **Kept answers.** Answers are `Cache-Control: no-store`, or `private, no-cache` with an ETag where the Worker sends `keptJson` (the browser asks again each time and may be told nothing changed). The rule for what the app keeps in memory, and drops at sign-out, is written in the app's design review (step 3 of F-456), not here.
- **Dates and warnings.** Every data answer names its load (`loadedAt`) and, where the publisher dates its file, that date. The layer's row in Layers shows the date from the answer it drew, never a date written in the app. A warning the answer carries stays beside the data it qualifies. No licence or terms wording anywhere (`AGENTS.md`, rule 4).
- **Cut answers.** Where an answer has `truncated: true`, the layer says that not every record in view is shown, and counts what it shows, not what exists.
- **Missing values.** `null` is unknown: shown as a dash, never as zero, never added.

## 3. The pieces of the board and their routes

| Piece of the board | Route | Status |
|---|---|---|
| The person, the account menu | `GET /api/v1/me` | Exists |
| Wells layer: the points, the table, the filters, the counts | `GET /st37/wells` | Exists, with gaps (section 4, G1, G2) |
| The well's panel, Overview | The wells answer's row, and `GET /st37/licence` | Exists |
| The well's panel, Production | `GET /production/well` | Exists, one gap (section 4, G3) |
| Pipelines layer | `GET /pipelines/{z}/{x}/{y}`, `GET /pipelines/segment/{id}` | Exists |
| Land sales layer | `GET /land-sales`, `GET /land-sales/dots` | Exists |
| The home page's coming sales, map and parcels (F-540) | `GET /land-sales` with all of Alberta as its box and `since` 45 days ago, so the last sale held comes with its results and shapes (F-545) | Exists |
| The home page's What changed and Rankings (F-540) | `GET /land-sales/dots` with `since` five years ago and `until` today; `GET /aer/licences` and `/aer/rigs` with `days=30` | Exists |
| Rankings' "Producing nearby" (F-542) | `GET /facilities/producing` | Exists |
| A parcel's own page (F-550): the wells nearby, their production, the producing sites and gas plants nearby | `GET /st37/wells` with a box of 10 km around the parcel's middle; `GET /production/well` for its closest 24 producing wells, six at a time; `GET /facilities/producing/near` with the same box | Exists; the last is new with F-550-3 |
| The same page's Value (F-552-6): the price of oil | `GET /prices`, once a page | Exists |
| The same page: the parcel, the sold nearby, What changed | The home page's own answers, from memory | Exists |
| The same page's Documents (F-552-9): each past sale's results | `documents` of the home page's `GET /land-sales/dots`; opening it asks once for what Wells, Rights and geology, Land and Access read, for their dates | Exists |
| Township grid | `GET /grid/{level}/{z}/{x}/{y}`, `GET /grid/at` | Exists |
| The table's oil column, "Oil, {month}" in the legend | None | Gap G1 |
| The search in the top bar | None | Gap G4 |
| Workspaces, their tabs and Save | None | Gap G5 |
| The base map and its credit | Mapbox, from the browser, the app's own public token | Not a Worker route |

Not read by the workspace: layers added from another website (`/layers`, switched off by policy), Ask (`/ask`, switched off), the AER's daily lists, facilities, operators, frac, geology and the 3D view. Each is added to this contract before a screen reads it.

### `GET /st37/wells?west=&south=&east=&north=`

The wells whose surface hole is in the box (degrees; `west < east`, `south < north`), at most 20,000.

- `source`: `name`, `loadedAt`, `sourceDate` (the date of the AER's file), `area`, `licenceSource`. `loadedAt` and `sourceDate` are those of the **newest load of all the wells loaded**, wherever it lies, not of the wells of this box: a box holding only wells of an older load still gets the newer load's date. The workspace does not show it as the date of the wells drawn; it reads `loads`. `area` is the rectangle loaded beside the plays, whatever their dates, or null when there is none; it is not where the newest load lies. `licenceSource` is named when any play is loaded.
- `loads` (F-507-1, G6): the latest load of each play and of the rectangle that still holds wells, newest first: `formation` (the play's key, or null for the rectangle), `loadedAt` (ISO, UTC) and `sourceDate` (`YYYY-MM-DD`, or null when the AER's file came undated). A well's date is the entry whose `formation` is the row's own `formation` (null with null). The answer is read as one snapshot, so the entries and the rows agree. The layer shows the dates of the entries its drawn wells match, after its own filters, each with its own date; a row with no matching entry shows its date as unknown, never the newest load's. `loads` may name plays with no well in the box.
- `formations`: each play loaded whole: `key`, `name`, `area`, `totals`, and `zones[]` (`wells`: how many drilled wells the zone holds, `ring`: its closed ring of `[lon, lat]`). The zones are read by the Formations layer (F-475, section 3a); the rest is not used by the workspace.
- `truncated`: boolean.
- `wells[]`, the fields the workspace uses: `uwi`, `licenceNumber`, `wellName`, `licensee` (the board's "Operator"), `statusClass`, `spudDate` (`YYYY-MM-DD` or null), `totalDepthM`, `surface` (`[lon, lat]`), `path`, `fieldName`, `poolName`.
- `statusFluid`, `statusType` (the AER's fluid and type of the production string the loader chose, in its words, or null) and `statusMode` (its two-digit mode, or null; not sent yet, F-511): optional, absent reads as null. With `statusClass` they give a well's symbol in the Symbol look (`apps/console/src/wells/symbol.ts`, F-510-3a): anything they do not establish is "Not classified".
- `statusClass` is one of seven: `producing`, `awaiting`, `drilling`, `inactive`, `suspended`, `abandoned`, `licensed` (`ST37_STATUS_CLASSES`, `packages/domain/src/st37.ts`). The board shows five; see G2.
- **Legs and planned lines** (F-475, section 3a) use more of each row: `licenceNumber`, `path`, `bottom`, `plannedBottom`, `poolCode`, `formation`.
- **Filters and counts** (status, operator, spud year; "Wells shown", "Wells by operator") are applied by the app to the wells of this answer. A count is of the wells in the answer, so it says "in view" and is marked when `truncated` is true.

### 3a. The wells layer's legs, shading and formations (F-475)

What the old map drew (`apps/web/src/lib/st37Map.ts`, `mapDetail.ts`, `formationsMap.ts`), written as what the console's layer reads. The answers' shapes are those of the route above; nothing here is a new route.

- **Legs.** A well is every leg loaded under one licence; its main leg is the most active (the loader's order: producing, drilling, awaiting, inactive, suspended, abandoned, licensed; then the one in a pool, then the one with a drilled path). A leg with a `path` is drawn as that line, coloured by its status. A leg with a `plannedBottom` and no `path` is drawn as a dashed straight line from `surface` to `plannedBottom`. A `plannedBottom` is only ever set for a well whose status is licensed or drilling, with no drilled path, not planned as vertical, and at least 300 m from its surface hole (`st37NeedsPlan`, `st37PlanBottoms`): most planned lines belong to "Licensed, not drilled", the rest to "Drilling". A missing `plannedBottom` is unknown, never a line to nowhere.
- **Show as.** One choice, Dots or Legs. Dots: one mark per well, its main leg's status, at its surface hole (as today). Legs: each leg's line, its bottom-hole dot, and, switched on or off beside it, the planned lines and the shading. A well whose leg has no line to draw keeps its dot, so no well vanishes when the choice changes.
- **Planned lines** are a switch under Legs. The status filter applies to a planned line as to any leg: with "Licensed, not drilled" off, its planned lines go with it; with Planned lines off and the status on, the well keeps its dot where the line would start.
- **Zoomed-out shading** (a setting that can be ticked on and off; the owner, 2026-12-05): a heatmap of the surface holes of the wells in view, faint and weak on purpose, that gives way to the wells between two zoom levels. The old numbers were 7.3 (gone) and 7.8 (full), chosen by the distance bar in 2026-11; they are the starting values and are shown to the owner on the mock-up. It is drawn from the wells of the answer, so with `truncated: true` it says it shows the wells loaded, not every well. Whether it is offered with Dots, or only with Legs, is decided on the mock-up (the owner, 2026-12-05).
- **Drawing rules** (F-475-3). A row is a leg and is drawn on its own. A `path` is used only with two or more vertices, each a point in range, and at most 5,000; otherwise the leg has no line and keeps its dot. A bottom-hole dot is drawn only at the `bottom` the answer gives, never at the end of the path. A planned line is called a planned line, not "not drilled yet": a drilling well may have one. One paint draws at most 400,000 vertices; a leg past that keeps its dot, and the legend says how many were left as dots. The picked well, the pointer's hand and the lit leg all read one rule: a well's mark before its line, among the layers drawn; pipelines and parcels give way to a leg as to a mark.
- **Hover.** Only the leg under the pointer is lit (a bolder line, a dot at its bottom hole, a square at its surface hole), from the zoom the old map used (8).
- **Formations (outlines, pools, zones).** A layer of its own, not tied to the wells: each formation is switched on and off, drawn as a faint fill and a line in its own colour, as the Survey drew it. Under a formation that is on, a pool or a zone can be isolated: a pool by the wells' `poolCode` and `poolName` (a filter on the wells, like the operator), a zone by its ring from `formations[].zones`. A zone has a well count and a ring, no name; it is listed as "Zone 1, 2 …" by place. **The limit and the ticks (F-475-5b, F-484):** each formation that is on has its own tick, "Limit the wells to {formation}", off at first: the formation is then only drawn and the wells outside it stay. With it on, a well passes when its surface hole lies inside the formation's outline as held (a hole of the outline excludes it), and, when any pool is ticked, its `poolCode` is a ticked code, and, when any zone is ticked, its surface hole lies inside a ticked zone's ring; formations are alternatives, pools and zones together are both required. The zones and pools lists show whether or not the tick is on (F-487), with their counts; ticking a pool or a zone switches the tick on, and unticking leaves it as it was; a formation switched off, or the layer off, limits nothing but keeps its settings. An outline or a zone ticked that is not held (loading, failed, not available, or no longer in the list) lets no well through, never more. The counts beside the ticks are of the wells in view that were received, by the same rules. With the Wells layer off, a source that holds every well (the made-up records) gives its wells to the lists and counts, so the pools show without switching Wells on (F-488); a source on the route gives none until the layer is on. A well's `formation` field is not read: the outline decides, so real wells, which have none, are placed too. The 22 formations and their light and dark colours are those of `FORMATION_COLOURS` (`apps/web/src/lib/formationsMap.ts`).

### `GET /st37/licence?licence=`

Every leg loaded under one licence (at most 100): `licence`, `truncated`, `legs[]` of the same row shape. The panel's Overview names each leg; its dates stay with the wells layer.

### `GET /prices`

Every royalty price loaded. A parcel's Value (F-552-6) reads one series, `oil_light_par`.

- `sources[]`: the province's address each price was read from.
- `series[]`: `key`, `name`, `unit`, `points[]`, each `[month, price, source, keptFrom?]`: `YYYY-MM`, decimal text, a place in `sources`. The page takes only the unit `$/m3`; another refuses the answer. No such series, or no point in it, is "no price is loaded".
- The newest month with a price is used, and its month is shown beside it and under Data dates. The page turns it into barrels itself (6.2898 to the cubic metre) and says so.
- `keptFrom`, when a month has one, is when an earlier load last read it: that day is shown with the price, in its source and under Data dates.
- `load` and `gaps` are not read.

### `GET /production/well?uwi=`

- `source`: `name`, `loadedAt`, `firstMonth`, `lastMonth`, `revision`.
- `units`: `{ oil: "m3", gas: "e3m3", water: "m3", condensate: "m3" }`. The panel shows the unit the answer gives, not one written in the app.
- `months[]`: `month` (`YYYY-MM`), `oil`, `gas`, `water`, `condensate`, `hours`, each a number or null.
- `notRead[]`: months whose line could not be read: not known, so never drawn, added or shown as zero.
- The chart's first and last month are the answer's; months between `firstMonth` and `lastMonth` with no row are shown as not reported, months outside them as not known.

### What a parcel's comparison with its wells reads (F-558-8)

Members only, as `GET /production/well`; never cached without asking again. The Wells part reads them (F-558-9).

- **`GET /production/wells?uwi=…&uwi=…`**: 1 to 50 wells, each once (400 otherwise, before the database). `revision`: the newest load's number, or null. `wells`: one for each asked, in the order asked: `uwi` and what `GET /production/well` gives of it, its own `firstMonth` and `lastMonth` included. A well with nothing loaded is there, with no months. All are read at one moment; the console refuses an answer with a well missing, out of order or of another `revision`.
- **`GET /production/by-month?formation=`**: a play loaded whole, by its key (400 for any other); it names no well. `source`: `name`, `loadedAt`, `revision`; `formation`; `units`: `{ oil: "m3/d", gas: "e3m3/d" }`. `oil` (the oil of its oil wells) and `gas` (the gas of its gas wells), each: `wells`, those in the sum; `left`, the play's other producing wells of the kind, whose first month is not known or that are not known to have made any; `months`, its first month on production, its second and so on, each `middle` (the middle rate of a calendar day) and `wells` (of how many), for as long as three wells are known. Above 250,000 months of wells, older versions not counted, it is an error, never a middle of part of them.
- **A well's zone** is its pool's: the pool code where a play has it (the Duvernay: 728000 to 728899), else the pool's name; never the play it was loaded for (`zoneOfWellPool`). In a play's sum, a pool name that spans several zones settles none. **A producer** has the status class `producing` and no `statusType`: a service well in use is not one (`isProducer`). Of `GET /st37/wells` the parcel's page therefore reads `poolCode` and `statusType` too, each there or null; an answer without them is refused.
- The rules of a well's first month, its rates and the middle are in `packages/domain/src/wellMonths.ts`, one set for the Worker and the page.
- **What the page asks, keeps and refuses** (`useZoneWells.ts`): nothing before the part is first opened; then the production of one zone's producing wells within 10 km (where no zone can be compared, of every producing well found within 10 km: the table lists them, F-558-10), closest first, 50 in a request and two requests at once, shown only when all have answered; and, where the zone is a play loaded whole, that play's months. A zone left is stopped; one read is kept, in the open page's memory only, for as long as the page holds the same answer of `GET /st37/wells`. A request refused, or production of two loads (the page's own 24 closest, which Overview reads, included), is "could not be loaded", with Try again. The play's months failing alone take away only its line; of another `revision` than the wells', neither is shown.
- **What the page works out** (`wellsPage.ts`): a zone is compared only when the notice offers it and a producing well of it is loaded within 10 km. Each month on production by itself: its middle from three wells on, its P10 (the high case) and P90 from ten wells on, the best and the weakest under that; a month with too few is a gap, and later months still count. A count is exact only where every well of the zone is known to be counted, "At least" where one may be missing, and "Not known" where none is found and one could be.
- **What its two tables say** (`WellTables.tsx`, F-558-10). The closest wells: of the zone compared; where none can be, the producing wells found, said to be no guide to this land, and named by a zone only when all are settled in the same one. Six, then a box with every one and how they were counted down. A well's latest rate is shown only when its month is the newest loaded for any of them; an older one is dated, one not had is said, never zero. The wells on their way, the closest first: three, then all; the days with no drilling list, and the rows with no place, are said behind the "i". Why a well has its stage is its own record's word alone: a rig is named only where one is listed.

### `GET /pipelines/{z}/{x}/{y}` and `GET /pipelines/segment/{id}`

A square (`PipelineSquareAnswer`, `PipelineTuple`, `apps/api/src/petro-pipelines.ts`): `load`, `level`, `truncated`, the lists `statuses`, `substances`, `companies`, and `lines[]`, each a tuple `[id, line, status, substance, licensee, diameterMm, path, breaks]`. `status`, `substance` and `licensee` are positions in those three lists; `licensee` is `-1` when the segment names no company. `path` is a flat list of points, `[lon, lat, lon, lat, …]`, each in hundred-thousandths of a degree (divide by 100,000), and `breaks` the point numbers (counted from 0) where a new part of the line starts: parts are drawn apart, never joined, and a part of fewer than two points is not drawn (`decodeParts`, `packages/domain/src/pipelines.ts`). The made-up records use the same encoding. A segment, on a click: `PipelineSegmentAnswer` in `apps/api/src/petro-pipelines.ts`. The layer's date is the load's.

### `GET /land-sales?west=&south=&east=&north=` and `GET /land-sales/dots`

Optional `rights`, `since` and `until` (dates `YYYY-MM-DD`). Answer: `source`, `truncated`, `documents`, `parcels[]` (`LandSaleParcelRow`, `apps/api/src/land-sales-db.ts`): `saleDate`, `contractNo`, `hectares`, `land`, `inexact`, `status`, `bonus`, `dollarsPerHectare`, `buyers` and `shape`, and `centre` from the dots only. From `/land-sales` (close in), `shape` is the parcel's outline and there is no `centre`. From `/land-sales/dots` (far out), `shape` is `[]` and the dot is drawn at `centre`, `[lon, lat]` in degrees, the middle of the parcel's box; the restrictions, reversion zones and tract rights are left out there. The made-up records follow both forms. Money is a string, exact to the cent, in Canadian dollars; the app shows it as written, never rounded by a float. A parcel with `inexact: true` says its shape is placed on the grid by its land, not drawn by the publisher. The layer's date is the newest sale loaded ("Sale of {date}").

### `GET /facilities/producing`

The active batteries of the AER's facility list (ST102) as points alone (F-542), kept with an ETag. `load`: `loadedAt`, `fileDate` (`YYYY-MM-DD` or null) and `area` (the rectangle loaded), or null when no list is loaded. `oil`, `bitumen`, `gas`: each a list of `[lon, lat]`, by the battery's subtype (311 to 322, 331 to 345, 351 to 366); a suspended battery and a test battery (371) are left out. A battery is where wells' production is gathered: the count is of sites, never of wells. A parcel whose 10 km circle reaches outside `area` is "not known", never none.

### `GET /facilities/producing/near?west=&south=&east=&north=`

The same active batteries in one box, each with its name (F-550-3). The box is read as the wells' is; membership is checked first. Answer: `{load, sites}`, `load` as in `GET /facilities/producing` (null when no list is loaded, and `sites` is then empty), each site `{id, name, operator, gathers, at}`: `name` and `operator` as the AER writes them, null where it gives none; `gathers` is `oil`, `bitumen` or `gas`; `at` is `[longitude, latitude]`. A box outside `load.area` has no answer to give: the screen says so, and never "none". `plants` (F-552-5): the active gas plants of the box (subtypes 401 to 407), each `{id, name, operator, at}`; apart from `sites`, as nothing is produced at one.

### What a parcel's Rights and geology reads (F-552-2)

Each box is read as the wells' is; membership is checked first. The console reads only what is named here, and refuses an answer out of shape whole.

- **`GET /formation-layers?west=&south=&east=&north=`**: the ground's zones in the Survey's model. `source.sourceDate` (the model's date or null); `grid`: `lonStep`, `latStep`, `x0`, `y0`, `columns`, `rows`, a point at `((x0 + column) × lonStep, (y0 + row) × latStep)`; `cells`, how many of them are loaded (0: the model is not loaded there, which is "not known"); `zones`: each `{zone, tops, bases}`, metres above sea level, the south row first, null where the zone is not there. At most 64 cells a side.
- **`GET /land?west=&south=&east=&north=&layers=agreements`**: the Crown's agreements whose box touches the box. `source.loads`: for `png_agreements` its `loadedAt` and `area` (outside it nothing is known); `agreements`: `truncated` and `items`, each `id`, `rights`, `agreementNumber`, `status`, `holder`, `zone` (the rights as published), `expiryText` (`YYYY/MM/DD`, `INDEFINITE` or `MULTIPLE`) and `shape` (MultiPolygon coordinates). Whether one lies over a parcel is worked out by the console. Only `rights` `png` with `status` `ACTIVE` are rights held.
- **`GET /geology/samples?play=duvernay`**: the play's rock samples. `source.sourceDate`, `play.name`, `samples`: each `sampleId`, `uwi` (null for an outcrop), `longitude`, `latitude`, `tocPct` (a decimal in text, or null), `ro` and `window` (null `window`: the reading is not reliable, and `ro` is not used). A sample may be listed more than once, a run each.

### The wells near a parcel, whatever their zone (F-569-5)

**`GET /st37/wells?west=&south=&east=&north=&near=1`**: a parcel's own page asks for it, and nothing else (F-569-5b). Without `near` the answer is the one above, unchanged, and holds none of these wells; `near` with any value but `1` is 400. The same sign-in, limit and `truncated`.

- `wells` also holds the producing wells loaded only for lying near a parcel on sale. Each row has two fields more: `nearParcel` (boolean), and `pools`, the names of the pools its commingled pool brings together, or null when they are not known or the pool is not commingled.
- `near`: null when no circle is loaded, and then nothing may be called whole; else `loadedAt`, `sourceDate` (or null, undated) and `circles`, those whose middle lies in the box: `at` (`[lon, lat]`) and `km`. None in the box is "not loaded here", never "no wells". A circle says that every well producing in that load's file within `km` of `at` is loaded; nothing of wells that were not producing.
- `productionFrom`: the first month any production load reads (`YYYY-MM`), or null before any. A well spudded before it has no start that is known.
- **A row's date:** with `nearParcel`, and no `formation`, `near.sourceDate`; any other row's is its entry of `loads`, as above. `loads`, `formations` and `source` say nothing of the wells loaded only for a parcel.
- **What may be counted** is `packages/domain/src/nearWells.ts`, one set of rules. `coveredBy`: every producing well within a distance of a place is loaded only when the whole search lies in one circle, and in the box asked for; and the answer must not be `truncated`. `placeOfWell`: a commingled pool is "mixed" before any zone rule, in no zone's count, middle or chart. `countsWhole`: a zone has "none", or a whole count, only when no well there is unsettled, and no mixed well names that zone or has a pool not placed.

**Which wells' production the page asks for** (`apps/console/src/parcel/chosen.ts`). With `near` null, as before: the closest 24 producers, and on Wells every one of the zone that makes oil or gas. Else, each at most 24, the closest first, and never a mixed well: for the rates listed and their middle, those that make oil or gas from one settled zone; for the first year, those of the zones offered (the Duvernay's alone where it is offered) spudded in or after `productionFrom` (the owner, 2027-01-02: Value starts from these); on Wells, those of the zone compared, spudded so, and for the latest rates listed there the closest 24 of it whenever spudded, which are in no middle and no chart (F-575). Those whose zone is not settled at the parcel, where the wells near parcels are loaded and its zones known, are asked for apart by the same two rules, for the rates of their own table alone (F-576). Of the wells loaded only for a parcel, production is loaded for these alone (`scripts/near-production.js`, which a test holds to this file's rules; F-569-6, F-575). A well not asked for is said to be not read, never to make nothing. **The middle rate is of one month** (the owner, 2027-01-02): the newest loaded for any of the wells read; a well whose months end before it is listed with its own month and is in no middle.

### What a parcel's Wells reads (F-552-3)

- **`GET /aer/licences?days=90`** and **`GET /aer/rigs?days=90`**, read as the home page reads them (`days=30`), and more of each: a licence's `wellType` (what it is for, as ST1 writes it: `PRODUCTION`, `DISPOSAL`, `OBSERVATION`…); `source.latestListDate` of each; the rigs' `listDates`, every day a drilling list is held for, so a stretch with none is said and never read as no drilling. The lists are preliminary.
- **`GET /st37/wells`**: `licenceNumber`, `licenceDate` and `plannedFormation` of each well as well.
- The three are put together by the licence's number. How far along a well is, is only what one of them says.

### What a parcel's Land reads (F-552-4)

- **`GET /land`**, the one answer Rights and geology reads, its box now the parcel's with 2 km of land around it. `expiryText` is shown as the province writes it: a day, `INDEFINITE` ("No end date") or `MULTIPLE` ("Several dates"). `source.loads`' `area` must reach all of the box, or the page says others may hold land there.
- The other parcels on offer, and those sold, are the sales' answer the home page already holds. Which zones each has is our reading of its rights (`packages/domain/src/rightsDepths.ts`).

### `GET /land-sales/conditions?sale=&contract=` (F-555)

What one parcel's restrictions mean, as its sale's notice words them; asked with the parcel's page when `restrictions` is not null. `sale` is the sale's date and `contract` the parcel's number: 400 for neither's form, 404 for a parcel not loaded, 503 until the database holds them (schema 37).

- **`conditions`**: null while what they mean is not loaded (the codes are then shown, and that it is not loaded is said); else one a code, in the notice's order: `code`; `says`, its words, and `access`, its line on the surface, both as published, null when the notice gives none or two different ones; `all`, it covers the parcel's land whole; else `land` and `part`, the land keys it covers whole and those it covers only a portion of.
- **`closed`**: the land whose line reads "SURFACE ACCESS IS NOT PERMITTED"; null when none is known. `shape` is a MultiPolygon's coordinates, `[]` when none of it can be drawn: a portion has no outline in the notice. `whole` false: not all of it is drawn, or not exactly, and the screen says so.
- `source.loadedAt` is the sales' load. The people a notice names as contacts are not loaded.

### What a parcel's map reads (F-554)

Asked once, when the part that needs it is first opened, for the parcel with 10 km of land around it.

- **`GET /land?…&layers=agreements,freehold`** (Rights held, Land): the agreements as above, and `freehold`: `truncated` and `items`, each `id`, `nationalPark`, `reserveNumber` and `shape`: land whose rights are not the province's to lease. `source.loads` must name the `freehold` layer and its answer be whole, or private land is said to be not known.
- **`GET /formation-layers`** (Geology), as above, with the wider box.
- **`GET /pipelines/{z}/{x}/{y}`** (Access: its table of the nearest lines, F-552-5, and the map once Pipelines is ticked): the squares of level 10 over the box, whose `level` is `all`; of each line its number, status, substance, diameter, licensee and path. Lines abandoned or removed are left out; one whose status is not given stays. Squares of two loads are not put together: it is asked again.
- The wells are the answer the tables already hold. Access's picture is the base map's own Satellite style, with its own roads.

### `GET /ground?bbox=` and `GET /ground/pictures?bbox=` (F-557-5)

What is on the ground around a parcel. `bbox` is `west,south,east,north` in degrees, in Alberta, at most 0.8 by 0.5: 400 otherwise; 503 until the database holds them (schema 38). Both are kept with an ETag.

- **`/ground`**: `load` (`loadedAt`, `parcels`, `wellsDate`, the day of the regulator's list the sites were compared with), null while nothing is loaded. `squares`: the land read, each a map square of zoom 13 (`x`, `y`), `seen` (the picture's day; null: no clear picture) and `read`, the share of it that could be read (farmland, cloud and shadow cannot). A square not listed was not read at all. `roads`: `source` `map` (the province's; `kind` `paved`, `gravel` or `trail`, `seen` the day it was drawn or null) or `picture` (on no map; `kind` null, `seen` the picture's day), `path` and `breaks` as a pipeline's; `truncated`. `sites`: `seen`, `at`, `hectares`, `wells` (0: none listed on it). `reserves`: every First Nations reserve whose box is within 50 km of `bbox`: `code`, `name`, `nation`, `shape`.
- **`/ground/pictures`**: `squares`, each `x`, `y`, `seen` and `jpeg` (base64, 256 pixels a side); one with no picture is not listed.
- "None" is said only where `squares` cover the land and could be read; otherwise "not read".

### `GET /grid/{level}/{z}/{x}/{y}` and `GET /grid/at?lon=&lat=`

The township grid's squares at one level, and the legal subdivision under a point; nothing stored, asked of the province by the Worker.

## 4. What the board shows that no route answers

Each is answered in the app's made-up records only after the owner's choice below, and on real data only after its route is built and reviewed.

- **G1. The oil of each well for one month, for the table and the legend's total.** `/production/well` answers one well at a time; a table of thousands of wells needs one answer for all the wells in view. To build: a route giving each well's oil for the newest month loaded, high risk, section B's tables. Until then the column and the total are left out of the real layer.
- **G2. Seven statuses, five on the board.** The board's five (Producing; Drilled, not producing; Licensed, not drilled; Suspended; Abandoned) are made up. The Worker classifies seven.
- **G3. "Preliminary" on production months.** The board marks the last two months preliminary. No answer says which months the publisher calls preliminary; the app does not decide it. To show it, the route says it, from the publisher's own word.
- **G4. The search.** No route finds a well, an operator or a place by name. Place names would go through Geocodio from the Worker, part of section H, switched off.
- **G6. The date of the wells drawn.** Done by F-507-1: the answer's `loads` dates each well by its own load (section 3), so a well from an older load keeps that load's date (`AGENTS.md`, rule 4). A file's date is the AER's own or none (F-508).
- **G7. The formations' outlines are files, not a route.** The old map fetched 22 GeoJSON files from the web app's public folder, open to anyone (`apps/web/public/outlines/`). The console is served behind sign-in. The owner's answer (2026-12-06, F-475-5): public for now; the console fetches the files as the old map did, and a route behind sign-in is for later (F-313-1-R1-13). Built (F-475-5c): the console's layer fetches `/outlines/<key>.geojson` for a known key only, same origin, and keeps a file only if every feature is a Polygon or MultiPolygon and the answer passes the layer's checks; zones are not available from a file. The made-up records (`madeUpFormationsSource`) draw invented outlines for the tests.
- **G8. A zone has no name, and zones exist only for plays loaded whole.** Isolating a zone is by its count and its place; isolating a pool needs `poolCode` and `poolName` on every row; the play of a well is found by the outline (F-484), not by a field.
- **G5. Workspaces.** Nothing keeps a workspace (its name, layers, filters and colours). Keeping them on the server is a new table: a migration, high risk, the owner's approval.

## 5. The made-up records

- Every answer in the shape above, made in the app (`apps/console`), never by the Worker and never from a real record: identifiers that cannot be real ones (F-451's rule: section `00`, meridian `W0`, licence numbers beginning with `X`), made-up operators, dates and volumes.
- The screen says "Made-up records" wherever they are on show, as the board does.
- They are served with the app, open to anyone, which is allowed because none is real (`AGENTS.md`, rule 3).
- A layer reads either the made-up records or its route, never both at once.

## 6. The owner's answers (2026-12-05)

1. **G1, the oil of each well for one month:** the made-up records keep the column and the total exactly as the board shows them; on real data they wait for a route of their own, a feature to build (`docs/FRONT_END_FEATURES.md`, B-1), and are left out until it exists.
2. **G2, statuses:** the AER's seven, as the Worker classifies them; the board's five made-up groups are replaced in the build.
3. **G4, the search:** wells by UWI or licence, and operators, from the data loaded, first; place names later, with section H (B-3).
4. **G5, workspaces:** kept on the server for the person's account, a feature to build (B-4); until then they live in the open page.
5. **The demo on the web:** behind the same sign-in as the real app.
