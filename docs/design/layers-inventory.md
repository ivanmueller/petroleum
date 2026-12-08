# The old map's layers, read from the code (F-510-2)

What each layer of the current map (`apps/web`) draws at each zoom, and what a click on it picks, read from its code at `a285ca7a` (`main`, 2026-12-08), beside what the console (`apps/console`) does today. It is the list the owner chooses from (F-510): what comes over, and in what order. Nothing here is built; each part that comes over is its own pull request (F-510-3 onward), under the bounds of `docs/DECISIONS.md`, 2026-12-08, "The map's layers start from the current map".

**How to read it.** "Old" is `apps/web`, "Console" is `apps/console`. Zooms are Mapbox zooms; around the Duvernay, 7.3 is where the distance bar reads about 30 km and 7.8 about 20 km (`apps/web/src/lib/mapDetail.ts`). Colours are as the code writes them. **Rule 6** marks what the old code does with a missing or unexpected value that would break `AGENTS.md` rule 6 if carried over unchanged (a missing value shown as another); each must be put right, and shown to the owner, before its layer comes over. **Keep** marks where the console already differs and, by the owner's answer 2 (F-510), the console's version stays.

**Shared by the old layers:** the detail of the wells' legs, the land held and the sale parcels fades in between zoom 7.3 (`DETAIL_GONE`: gone, and not asked for, below it) and 7.8 (`DETAIL_FULL`: full strength from it) (`mapDetail.ts:12-19`). The console uses the same two numbers for the wells (`apps/console/src/wells/mapLayer.ts:148-149`).

## 1. Wells

Old: `apps/web/src/lib/st37Map.ts`, drawn by `apps/web/src/components/FacilityMap.tsx` (pointer and click, `:745-915`), with the settings in `St37Wells.tsx` and the box at the pointer in `St37Panel.tsx`. Console: `apps/console/src/wells/` (`mapLayer.ts`, `legs.ts`, `marks.ts`), with the tokens in `apps/console/src/styles/tokens.ts`.

### What the old map draws

| Zoom | Old map | Code |
|---|---|---|
| 5 to 7.3 | A grey shading where wells are dense (heatmap, weight 1; intensity 0.085 at zoom 5 to 0.14 at 7.8; radius 5.5 px at zoom 5 to 30 px at 7.8, exponential 1.83); nothing else but the pending wells' dots | `st37Map.ts:489-518` |
| 7.3 to 7.8 | The shading fades out (opacity 1 to 0); the drilled paths, planned lines and bottom-hole dots fade in | `:514`, `:524-528`, `fadeIn` in `mapDetail.ts:17` |
| 7.8 up | Every well at full strength, no shading | |
| from 8 | A well answers the pointer and a click; farther out nothing does (the owner, 2026-11-21) | `:135`, `FacilityMap.tsx:752` |

- **The shading's colour:** on the light map `rgba(13, 6, 0, a)`, on the dark or satellite map `rgba(230, 228, 226, a)`, with `a` 0, 0.02, 0.1, 0.21, 0.27 at density 0, 0.15, 0.4, 0.7, 1 (`:708-723`). Only the surface holes of the statuses shown count (`:724`).
- **A drilled path** (a leg that runs 20 m or more sideways): a line in its status's colour, round caps, width 0.5 px at zoom 7.3, 1 at 11, 1.8 at 14, opacity up to 0.9 (`:519-532`). A leg that runs less than 20 m sideways has no path and is a dot (`packages/domain/src/st37.ts`, `ST37_MIN_REACH_M`).
- **A planned line** (a leg licensed or being drilled, not yet drilled): a dashed straight line `[2, 2]` from the surface hole to the planned bottom hole, in its status's colour, width 1 at 7.3, 1.4 at 11, 2 at 14 (`:533-547`).
- **A bottom-hole dot:** radius 0.8 at 7.3, 1.4 at 11, 2.8 at 14; a pending well's (licensed or drilling) larger, 3, 3.5 and 4.5; opacity 0 at 7.3, 0.6 at 7.8, 1 at 8.5 (`:559-591`). Close in, a leg not drilled yet has no dot but its planned line; with planned lines off, a dot where it starts (`:733-738`).
- **A pending well far out:** a dot of radius 2 at zoom 5 to 3 at 7.3, a 1 px white edge, fading out between 7.3 and 7.8 as its planned line comes in (`:592-608`). Licensed and drilling wells are so seen at every zoom.
- **One dot per well** (when "legs" are off): at the surface hole, in its main leg's status; pending wells 2 to 4.5 px from zoom 5, the others from 7.8 (1.2 px) to 3.6 px at 14; white edge 0 to 0.75 px from 7.3 to 11 (`:609-637`, `:742`).
- **A well is its licence** (F-257): its legs (one UWI each) are grouped by licence; the **main leg** is the most active (producing, drilling, awaiting, inactive, suspended, abandoned, licensed), then the one in a pool, then the one with a path, then the latest (`:165-207`). Settings could switch the main legs, the **other legs** and the planned lines on and off (`St37Parts`, `:57-63`); the map page left all three on (`St37Wells.tsx:224`).
- **Pads** (F-259): wells whose surface holes lie within 100 m of one another, in a chain, are one pad, named by its lowest licence (`:209-259`). Carried in each feature; nothing drawn from it.
- **Zones** (F-255): where a formation's drilled wells cluster, a fill under the shading with no edge, `#44403c` on the light map and `#e7e5e4` on the dark, opacity 0.09 at zoom 5, 0.08 at 9, 0.06 at 12 (`:748-782`).
- **Colours by status** (`:108-128`), light map then dark map: producing `#1c1917` / `#fafaf9`; awaiting `#57534e` / `#d6d3d1`; drilling `#2563eb` / `#60a5fa`; inactive `#a16207` / `#f59e0b`; suspended `#8a817c` / `#a8a29e`; abandoned `#b8b2ad` / `#6f6a66`; licensed `#93c5fd` on both. The dark set is used on the night theme and on satellite (`FacilityMap.tsx:105-107`).
- **Colour by operator** (F-302): the ten operators with the most wells, facilities, pipeline segments and land in view each get a colour, the same on every layer (`#4e79a7`, `#f28e2b`, `#e15759`, `#59a14f`, `#b07aa1`, `#edc948`, `#76b7b2`, `#ff9da7`, `#9c755f`, `#1f3b73`); every other operator `#a8a29e` (`apps/web/src/lib/operatorColours.ts`).
- **Under the pointer** (from zoom 8; a box of 3 px about it): the leg pointed at, alone, a little bolder in the map's ink (`#1c1917` light, `#fafaf9` dark; width 2.2), its bottom hole a 3.5 px dot in its status's colour with a white edge, and an 11 px hollow square in ink at its well's surface hole; pointed at by the well's one dot, the whole well (every leg) (`:638-695`, `:784-796`, `FacilityMap.tsx:757-774`).
- **What a click picks:** a rig first (4 px box), then a well (the first found under the 3 px box), then land: a facility, a pipeline, a sale parcel, land held (`FacilityMap.tsx:776-805`, `:853-861`). A click keeps the well's card open as a panel; while it is open that well stays lit (`:880`, `:909-912`).
- **The box at the pointer:** the UWI, the licence and licensee, the status line (the status's words, the fluid and the type, as the AER words them), the place, the depth, the plan of a pending well, and "One of n legs of this well" or "+n more wells here" (`St37Panel.tsx:27-31`, `:64-101`).
- **Rule 6:** a status outside the seven is drawn in the abandoned colour (`colourBy`'s fall-through, `:328-336`). The answer types the status as one of the seven, so this is reached only by a fault, but carried over it would draw an unknown status as abandoned. Before that, the loader's classification puts a well it cannot place by its mode into "licensed", "drilling" or "awaiting" from its dates (`packages/domain/src/st37.ts:74-86`): that is section B's to audit, not the map's, and noted here because the Symbol look (below) depends on it.

### Where the console differs today (F-475, F-502)

| What | Old | Console | |
|---|---|---|---|
| Surface hole | A small dot (when legs off) or nothing (legs on) | The seven status marks (18 px image: black edge, white ring, the status inside; open ring for licensed, struck through for abandoned), approved 2026-12-05 (`marks.ts`); a circle with a 1.4 px white edge when laterals are on, radius 3.5 to 7 from zoom 5 to 13 (`mapLayer.ts` `SURFACE_RADIUS`) | Keep |
| Status colours | Greys and a blue (above) | `#1F9D6B`, `#1F4FB8`, `#5ED1F0`, `#F2C200`, `#B42318`, `#4A4F57`, `#9AA1AB` (`tokens.ts:38-44`), one set on both maps | Keep |
| Unknown status | Abandoned's colour | Grey `#7A7A7A` on lines (`WELL_LEG_COLOURS.unknown`); no mark at all (`markImage`'s `''`) | Keep |
| Shading | Five steps, fading out 7.3 to 7.8 | Five steps of the approved board (alpha 0.05 to 0.27), light or satellite ink; marks hidden under it up to 7.3, but pending and picked wells (`mapLayer.ts:189-205`, `:355-375`) | Keep |
| Paths, planned lines, bottom holes | As above | The same zooms and widths, with a picked well's larger (`LINE_WIDTH`, `PLANNED_WIDTH`; bottom radius 1.6 at 7.8, 2.8 at 11, 5.6 at 14) | Same numbers |
| Lit leg | Ink line 2.2, dot, hollow square, from zoom 8 | The same, from zoom 8, never a hit (`mapLayer.ts:650-680`; `SQUARE` 11 px black with a white edge, `marks.ts`) | Same |
| A well as its licence | Legs grouped; main leg; other legs and planned switchable | Each row (UWI) is drawn alone; no main leg, no "other legs" switch; Planned lines on or off | Differs |
| Pads | Worked out, not drawn | None | Old has nothing drawn |
| Zones | Drawn | None | Differs |
| Colour by operator | Top ten in view | One colour or by status (F-502-2b); no colour by operator | Differs |
| Labels | None | None, UWI, licence, well name or operator, from zoom 7.8 (F-502-2c) | Keep |
| Hit | A 3 px box about the pointer, from zoom 8 only; a rig first | At the pointer's point, at any zoom: the marks first, then the lines; a mark hidden under the shading is not a hit (`pick.ts:1-7`, `markIsShown`); the lit leg from zoom 8. The console has no rigs | Keep |

### The Symbol look (the owner's answer 2): which fields give a well's symbol

The owner asked for a new look, "Symbol", the default: each well as the industry's symbol for its fluid and state (Oil, Gas, Injection, Source, each also Suspended and Abandoned; Dry or Abandoned; Location). What the code has to draw it from:

- **The state** is in `statusClass` (suspended, abandoned), as the loader works it out (`packages/domain/src/st37.ts:74-86`). **`statusClass` alone does not establish a Location** (licensed, not drilled): the loader also gives "licensed" to a well whose mode is missing or not one it knows and whose spud date is missing, which those fields do not show to be undrilled. A Location needs the publisher's own positive evidence that the well is not drilled; a missing value (a spud date, a drill date, a production string) is never that evidence. A well whose fields do not establish its state stays "Not classified".
- **The fluid** is `statusFluid` and **the use** (injection, disposal, storage, source…) is `statusType`: the AER's words from its production strings, in sentence case (`st37.ts:558-560`). The Worker already sends both in the wells answer (`apps/api/src/st37-db.ts:26`, `:204-205`), but the console's contract and its row do not read them (`docs/contracts/map-workspace.md`; `apps/console/src/wells/answer.ts:15-38`). The two-digit mode is stored but not sent.
- **Not in the repository:** the list of every value the AER writes in those two fields. It is not guessed. Proposed: take it from the AER's own published description of the ST37 fields (its code list), name it in the item, and map each value to a symbol there; a well whose fluid or type matches none, or is missing, gets a symbol of its own, "Not classified", never one of the others. "Dry" is not a status the loader knows (it has no dry class; a dry hole is abandoned): to settle with the owner, with the list.
- **So the Symbol look is two pull requests:** the contract gains `statusFluid` and `statusType` (a reviewed contract change), and the mapping and its legend, drawn first on a canvas (answer 3). The mapping chooses what a well is shown as: high risk, with a design review first (F-510's tier line).

## 2. Formations

Old: `apps/web/src/lib/formationsMap.ts`, files and settings in `apps/web/src/components/Formations.tsx`; the outlines are open files in `apps/web/public/outlines/` (22 of them, catalogue `packages/domain/src/formationOutlines.ts`). Console: `apps/console/src/formations/`.

- **Layers:** `formation-fill` under `formation-line`; over the land and the sale parcels, under the wells' zones and shading, the grid, the pipelines, the facilities and the wells (`formationsMap.ts:86-108`, `:141-163`). No min or max zoom.
- **Look:** fill opacity 0.07 at zoom 5 to 0.03 at 10; line width 1.2 to 1.8 over the same zooms, opacity 0.75, round joins; one colour per formation for both, a light set and a dark set (22 each, `:16-66`), the dark set on the night theme and on satellite. No labels, and **no click**: a click on an outline counts as a click on nothing (`FacilityMap.tsx:900-946`).
- **Settings and legend:** on at first, the Duvernay shown; one switch per formation with its age, in two groups ("Shale plays", "Other formations") each with a note; the legend one row per formation shown, "<name> outline" (`Formations.tsx:15-29`, `:134-193`). A file that fails is "not loaded" and is asked for again when switched on.
- **Rule 6:** a formation whose key is not in the colour table is drawn in the Duvernay's colour (`formationsMap.ts:169`): an unknown formation looks like the Duvernay. Every catalogued key has its colours (a test holds it), so this is reached only by a fault. The console keeps the same fall-through (`apps/console/src/formations/mapLayer.ts:59-64`, `LayerParts.tsx:63`).
- **Console today: already carried over** (F-475). The same files, colours (byte for byte, `apps/console/src/styles/tokens.ts:223-272`), opacities and widths. Differences: the colour set follows the base map only (light or satellite; there is no night theme); the outlines are checked strictly (polygons only, 4 MB a file, 20,000 vertices, closed rings); the township grid and the land sales lie **under** the formations, where the old map put the grid over them; the person's column order restacks every layer (`apps/console/src/layers/stack.ts`); off at first (on when added), and the group notes are gone. **Keep.**
- **Zones** (the clusters of a formation's drilled wells, section 1): the console has them as a part of Formations, with a soft edge, a fill and a ring in `#44403c` (light) or `#e7e5e4` (satellite) (`mapLayer.ts:95-122`), but its made-up source gives none, so nothing is drawn today. **Note:** that ink is the Duvernay outline's colour on both maps; a zone over the Duvernay is told from it only by its fill and soft edge.

## 3. Pipelines

Old: `apps/web/src/lib/pipelinesMap.ts`, its features built in `apps/web/src/components/Pipelines.tsx`, its box at the pointer in `PipelinePanel.tsx`; the lines thinned by zoom on the server (`packages/domain/src/pipelines.ts`, `PIPELINE_LEVELS`, `:477-490`). Console: `apps/console/src/pipelines/`.

- **Layers,** in order: `pipeline-lines` (all but permitted), `pipeline-permitted`, `pipeline-hit` (invisible, 9 px wide, black at opacity 0), `pipeline-picked`; under the facilities, the sale dots and the wells (`pipelinesMap.ts:109-121`, `:151-200`). No min or max zoom.
- **Colour by what it carries** (the first substance, through a name map, `pipelines.ts:36-68`): gas `#e8590c`, sour gas `#c2255c`, effluent `#2b8a3e`, crude `#5c3d2e`, products `#7048e8`, water `#1c7ed6`, other `#868e96` (`pipelinesMap.ts:15-23`).
- **Strength by status:** Operating and Permitted 1, Discontinued 0.5, anything else (Abandoned, Removed, none) 0.25; opacity 0.7 × strength at zoom 5 to 0.85 × strength at 10 (`:26-36`, `:95-103`). Permitted lines dashed `[2, 1.5]`, butt caps; the others round (`:164-174`).
- **Width by outside diameter and zoom** (exponential 1.3, `:67-91`):

  | Zoom | ≥ 508 mm | ≥ 219.1 mm | ≥ 114.3 mm | smaller |
  |---|---|---|---|---|
  | 4 | 1 | 0.7 | 0.5 | 0.4 |
  | 8 | 2.2 | 1.5 | 1 | 0.7 |
  | 11 | 3.2 | 2.3 | 1.6 | 1.1 |
  | 14 | 5 | 3.6 | 2.6 | 1.9 |
  | 18 | 10 | 7 | 5 | 3.5 |

- **Thinned by zoom (server):** far, below 7.8: lines ≥ 219.1 mm or ≥ 5 km, simplified to 300 m; mid, 7.8 to 9.5: ≥ 168.3 mm or ≥ 2 km, 60 m; near, 9.5 to 11: all, 10 m; from 11: all, as stored. The console already uses the same levels (`apps/console/src/pipelines/squares.ts:201-204`).
- **Picked:** its line 2.5 px wider, solid even when permitted (`:187-199`). **A click** picks within about 4.5 px of the line (the hit layer), after a rig, a well and a facility, before a sale parcel and land (`FacilityMap.tsx:794-797`, `:917-922`). **The box at the pointer:** "Line" and the licence line, its status, its colour, the substance, the size ("N mm (X-inch)", a dash when missing), the licensee (`PipelinePanel.tsx:84-115`). No highlight under the pointer. No labels.
- **Settings and legend:** off at first; what it carries (seven, none ticked at first), status (five, Operating only at first), licensee search, a smallest size (any, 114.3, 219.1, 323.9, 508 mm); notes on the thinning, on cut answers, and "Faint: discontinued; fainter: abandoned or removed; dashed: permitted"; the legend "Pipelines here": each substance shown with its count (`Pipelines.tsx:204-210`, `:318-319`, `:431-551`). Colour by operator also applies (section 1).
- **Rule 6:** a missing diameter is taken as 0 (`Pipelines.tsx:290`): drawn at the smallest width, as a real pipe under 114.3 mm, and hidden by any size filter. A missing or unknown substance is drawn as the real group "Other". A status that is missing or not one of the five is never drawn (`:227`); were it drawn, it would look abandoned. A missing licensee is drawn in "other operators" grey under colour by operator (`operatorKey(null)` is `''`).
- **Console today:** one colour (`#E4572E`, `PIPELINE_COLOUR`), a constant 2.5 px width, round caps, no dashes, no strength, no picked line, no box at the pointer; status, substance, diameter and licensee are dropped from its features (`apps/console/src/pipelines/mapLayer.ts:15-55`, `lines.ts:100`); a click on the visible line opens a panel with the line and its load's date; legend one row "A licensed pipeline"; no filters.

## 4. Facilities

Old: `apps/web/src/lib/facilitiesMap.ts`, features in `Facilities.tsx`, box in `FacilityPanel.tsx`. Console: **not drawn** (a catalogue entry only, `apps/console/src/layers/catalogue.ts:48-52`).

- **Layers:** `facility-squares` from zoom 9 ("about a 5 km distance bar"), `facility-picked`; under the sale dots and the wells (`facilitiesMap.ts:29`, `:78-88`, `:119-161`).
- **Look:** a square (SDF image, 24 px at pixel ratio 2), overlapping allowed; size 0.55 at zoom 9 to 1.1 at 14; opacity 0.6 at 9 and 1 at 10.5, a faint one (status neither Active nor New) 0.25 and 0.45; an edge of 1 px, `#fafaf9` on the light map and `#1c1917` on the dark; the picked one 1.6 times, edge 2 px in the other tone (`:57-75`, `:124-173`).
- **Colour by kind** (the group the server gives from the subtype code, `packages/domain/src/facilities.ts:31-46`): oil battery `#2e7d32`, gas battery `#c62828`, bitumen `#6d4c41`, gas plant `#ad1457`, compressor `#ef6c00`, gathering `#c49000`, meter `#1565c0`, injection `#5e35b1`, terminal `#00838f`, water `#0288d1`, other `#757575` (`:14-26`). Colour by operator also applies (by the operator, not the licensee).
- **A click** on the square, from zoom 9: after a rig and a well, before a pipeline. **The box at the pointer:** facility ID and status, name, kind, operator (`FacilityPanel.tsx:40-59`). No labels.
- **Settings and legend:** off at first; kinds (eleven, none ticked at first), operator search, statuses from the data (Active only at first, "No status" a choice of its own); the legend "Facilities in view", from zoom 9, each kind with its count (`Facilities.tsx:144-145`, `:290-394`).
- **Rule 6:** a missing or unknown subtype is drawn as the real kind "Other" (`Facilities.tsx:88`). A missing status is drawn faint, as suspended or abandoned (`:71`, `:201`). A missing operator as "other operators" under colour by operator.

## 5. Land held

Old: `apps/web/src/lib/landMap.ts`, settings, legend and requests in `apps/web/src/components/Land.tsx`, box in `LandPanel.tsx`. Console: **not drawn** (a catalogue entry only, `apps/console/src/layers/catalogue.ts:55`).

- **Layers,** bottom to top, all under the sale parcels: freehold fill and line, agreement fill, line, dots and "expiring" hatch, offset-notice fill and line, picked; a hover outline on top of everything (`landMap.ts:340-475`, `:485-526`).
- **Zoom:** every layer from 7.3. With a play's rights chosen, agreements are fetched for all of Alberta and drawn as shapes from 7.3; without one, as **dots** from 7.3 to 10.5 (radius 2.2 at zoom 7 to 3.6 at 10) that turn into shapes between 10 and 10.5 (`:71-106`, `:409-414`). Fetched from: agreements 10, offset notices 7.3, freehold 11 (`Land.tsx:55-60`). Thin lines 0.3 at zoom 7 to 0.9 at 12; offset lines 1.2 to 2.
- **Agreements:** filled at opacity 0.7 in the holder's colour, edge `#44403c` at 0.28; dots at 0.85 with a 0.4 px edge. Twelve soft holder colours (`#b9c7a0`, `#e08f98`, `#8f9bbf`, `#cdb89f`, `#c7b2cc`, `#a8b7c2`, `#c6c794`, `#dba7b3`, `#9dbba6`, `#b1a6cb`, `#d6b58b`, `#91b1b7`), chosen by a hash of the holder's name, so two holders can share one (`:113-140`); `#b9c7a0` for all when "Colour by holder" is off. **Expiring within 12 months:** a diagonal hatch in `#44403c` over the fill (`:152-157`, `:279-299`).
- **Offset notices:** `#e2622f`, fill 0.25 and line 1; 0.1 and 0.5 once the deadline has passed. **Freehold:** a hatch and line in `#c9a66b`; **reserves and national parks:** in `#8a8f98`; their lines at 0.6.
- **Picked:** a 2.5 px line in ink (`#1c1917` light, `#fafaf9` dark); **under the pointer** the whole tract outlined at 1.6 px. **A click** when no well is under it: every shape there is picked and outlined, the panel led by the first (a facility, then a pipeline, then a sale parcel, then land) (`FacilityMap.tsx:839-847`, `:920-930`). Colour by operator replaces the holders' colours. No labels.
- **Settings and legend:** off at first; agreements, offset notices and freehold each on; rights (all at first); holder search; status chips (primary term, expiring within 12 months, continued; none at first); "Colour by holder" on; the legend "Holders in view" by hectares, the hatches, "Offset notice, open" and "Deadline passed" (`Land.tsx:62-69`, `:369-379`, `:675-740`).
- **Rule 6:** an agreement with no holder gets `#b9c7a0`, which is also the first holder colour: it looks like a real holder (`landMap.ts:136`), and is left out of the legend. An offset notice with no deadline is drawn as open, at full strength (`:270`). Under colour by operator, no holder is "other operators" grey. A missing area counts as 0 in the legend's order (`Land.tsx:226`).

## 6. Land sales

Old: `apps/web/src/lib/landSalesMap.ts`, settings, legend and requests in `apps/web/src/components/LandSales.tsx`. Console: `apps/console/src/landSales/`.

- **Layers,** bottom to top: fill, edge, upcoming edge, dots, picked; under the wells' zones and shading; the grid, the facilities and the pipelines sit between the fill and the dots (`landSalesMap.ts:284-374`). Each parcel is a shape and a dot; the newest sale drawn on top (`:232`).
- **Zoom:** shapes from 7.2, full at 8.1; dots full to 7.5 and gone by 8.1; with no play chosen, the shapes are fetched from zoom 9, where the dots start to fade into them: between 9 and 9.5 both are drawn, each at part strength, and from 9.5 the shapes are full and the dots gone (`:25-70`). Edge 0.2 at zoom 7 to 0.8 at 12; upcoming edge 1 to 1.8; dot radius 2 at zoom 4, 3.2 at 6, 4.2 at 8.
- **Colour by price per hectare** (the published dollars per hectare, not the total), seven blues, each step "under": under $25 `#bcd5f4`, $25 `#93bbee`, $50 `#6a9fe3`, $100 `#4583d6`, $200 `#2c68bd`, $400 `#1d4e96`, $800 and over `#14356b` (`:128-156`). **No offers** `#c9c1b2`; **upcoming** `#e2622f`, dashed edge `[2, 1.5]`. Fill opacity: sold 0.9, no offers 0.75, upcoming 0.35; edge `#f8f6f0` at 0.7. Colour by operator does not apply.
- **Picked:** a 2.5 px line in ink; **under the pointer** the parcel outlined (a parcel held only as a dot has no outline). **A click:** after a rig, a well, a facility and a pipeline; the land beneath is picked with it. No labels.
- **Settings and legend:** off at first; rights; when (next sale, last sale, a sale, 12 months, 2 years at first, 5 years, all, a year, from and to); buyer search; Sold, No offers, Upcoming (all on); the legend "Bonus per hectare", the seven blues, "No offers / not sold", "Upcoming sale" (`LandSales.tsx:46-51`, `:293-301`, `:690-728`, `:888-925`).
- **Rule 6 (F-510-1-D1-03, confirmed):** a parcel of a past sale with **no result** is drawn as "No offers / not sold" (`landSaleState`, `:119-125`; a test holds it as meant, `landSalesMap.test.ts:124-126`), and so is any result other than accepted (rejected, withdrawn and the rest). A sold parcel with **no price** (the publisher's field missing or blank: the loader reads blank as null, `packages/domain/src/landSales.ts:355-378`, `:575`) gets the no-offers grey (`:152-153`): it needs a look of its own, never no offers. A **published price of 0** is kept as the publisher wrote it and falls in the lightest blue, under $25: an exact value, not a fault, unless the publisher's description of the field says 0 means something else. A parcel with no result whose sale is today or later is upcoming, withdrawn or not. Each must be put right, with its legend, before the layer's colours come over.
- **Console today:** one colour for every parcel (`#2A2A2A`, fill 0.08, edge 2 px, dot radius 3.5 with a white edge), no zoom stops or fades, no status or price, no picked or hover outline, drawn in the answer's order; dots below zoom 9 and shapes from 9, swapped when the map stops moving; a dot at the server's centre (the box's middle), where the old map took the middle of the largest piece; no filters; the legend "A parcel offered"; a click opens a panel with the contract, the sale date, the load's date and the note that the shape is placed from its land (`apps/console/src/landSales/mapLayer.ts`, `useLandSales.ts:34-148`). The no-offers fault does not arise there, since nothing is coloured by result.

## 7. The township grid

Old: `apps/web/src/lib/gridMap.ts`, data and panel in `apps/web/src/components/TownshipGrid.tsx`, edge labels in `apps/web/src/lib/gridEdges.ts`, levels in `packages/domain/src/townshipGrid.ts`. Console: `apps/console/src/grid/`.

- **Data:** the townships from an open file shipped with the app (`apps/web/public/grid/alberta-townships.json`), fetched once; sections, quarters and legal subdivisions (LSDs) square by square through the Worker (`GET /grid/{level}/{z}/{x}/{y}`), at most 4 asked at once and 600 kept.
- **Every level drawn together,** each over the finer ones, 1 px solid lines, black on the light map and white on the dark or satellite (`gridMap.ts:146-175`):

  | Level | From zoom | Opacity |
  |---|---|---|
  | Township | 6.8 | 0 at 6.8, 0.08 at 7.8, 0.19 at 8.1, 0.26 from 9 |
  | Section | 11 | 0 at 11 to 0.17 at 11.6 |
  | Quarter | 13 | 0 at 13 to 0.13 at 13.6 |
  | LSD | 14 | 0 at 14 to 0.10 at 14.6 |

- **Labels:** none inside the squares; from zoom 8.95, the ranges ("R.. W..") along the top edge and the townships ("T..") down the right edge of the map, as small boxes over it, at least 58 px apart (`gridEdges.ts`; `FacilityMap.tsx:966-1015`).
- **A click on nothing else** names the square: `GET /grid/at`, a panel with the legal description (LSD-section-township-range-meridian), its LSD, section and quarter, and "Zoom to square"; the square outlined 2.5 px in ink; "No legal subdivision here: a road allowance, or outside the grid" when none (`TownshipGrid.tsx:332-505`). No hover.
- **Settings:** a switch, on at first, with words by zoom ("zoom in to see", townships, sections, quarters, LSDs, "not answering"). No date shown.
- **Rule 6:** nothing drawn from a missing value: a shape whose fields fail the check is dropped (`TownshipGrid.tsx:75-77`). (`?? 0` in `townshipLines`, `:91`, is never reached: the loop stops before a missing pair.)
- **Console today** (F-456-12, approved board): the made-up grid only, the route not yet linked; **one level at a time**, the finest reached (townships from 7, sections 11, quarters 13, LSDs 14), no fades; a dashed line `[3, 4]`, 1 px, `#BDC2B6` on Light and white at 0.35 on Satellite; always the lowest of the layers; no labels, no click, no panel; asked again on every move, the whole view failing if one square does; the switch in Map settings. Its look is the approved board's: **Keep**; what is left to choose is the edge labels, the click that names a square, and whether the levels show together.

## 8. Geology

Old: `apps/web/src/lib/geologyMap.ts`, `apps/web/src/components/GeologyMaps.tsx`, grids `packages/domain/src/geologyGrid.ts`. Console: **not drawn**.

- **Depth or thickness shading** of one formation (the Duvernay and Muskwa), from an open grid file (`/geology/duvernay-grid.bin`, cells about 1,770 m): one picture, the lowest of all the app's layers; opacity 0.6 (light) or 0.5 (dark) at zoom 5 to 0.3 at 11; nearest-cell, no smoothing. Five-colour ramps, depth `#ffffcc`, `#a1dab4`, `#41b6c4`, `#2c7fb8`, `#253494`; thickness `#ffffd4`, `#fed98e`, `#fe9929`, `#d95f0e`, `#993404`; the range is the data's lowest to highest, widened to whole steps of 250 m (depth) or 25 m (thickness), so a colour's value changes with the data (`geologyMap.ts:30-73`, `geologyGrid.ts:168-180`).
- **Contour lines** every 250 m or 25 m, ink `#292524` (light) or `#f5f5f4` (dark) at 0.45, width 0.6 to 1.2; labels "N m" along the lines from zoom 6.5, size 11, with a halo (`geologyMap.ts:218-260`).
- **Maturity samples:** dots by thermal maturity window (immature `#9ca3af`, oil `#15803d`, condensate `#d97706`, dry gas `#dc2626`, no window `#e5e7eb`), radius 3.5 at zoom 5 to 6 at 10, white edge; Ro worked out from Tmax (`packages/domain/src/geology.ts:24-27`): a calculation. Shown instead of the shading, over every layer (`geologyMap.ts:140-176`).
- **The pointer** (where no rig, well or land answers): "top N m deep, M m thick", or the first three samples' words. No click.
- **Settings:** off at first; Depth, Thickness or Maturity; a scale bar with the lowest and highest values.
- **Rule 6:** a cell with no value is left clear, never 0 (`geologyMap.ts:83`). Samples with no Tmax and samples too lean to judge share one grey dot; the words at the pointer say which.
- The 3D view of a well's ground layers (`Well3d.tsx`) is part of the well's panel, not a map layer: out of F-510's scope.

## 9. Rigs

Old: `apps/web/src/lib/rigsMap.ts`, `apps/web/src/components/Rigs.tsx`, box and panel in `RigPanel.tsx`. Console: **not drawn** (a catalogue entry, `apps/console/src/layers/catalogue.ts:41-46`).

- **Data:** the AER's daily rig lists for the last 90 days (`GET /aer/rigs?days=90`); a rig is its contractor and rig number (with no rig number, its contractor and well); "now" is a rig's latest move within 30 days. **That is an inference:** the AER lists when a rig starts on a well, never when it leaves (`Rigs.tsx:9-13`), so a rig that left yesterday with no later start listed is still "On a well now". The qualification goes with the layer's design and its legend.
- **Look:** one amber for every rig, `#f59f00`, edge `#1c1917` (light) or `#0c0a09` (dark). A rig now: an upward triangle (28 px at ratio 2), size 0.6 at zoom 4, 0.9 at 9, 1.3 at 14, halo 1.25. An earlier move: a dot, radius 2 at zoom 5 to 6 at 14, fading with age (0.85 to 0.2). Picked: 1.8 times, halo 2. Over every other layer of the data, wells included (`rigsMap.ts:8-142`).
- **The pointer and a click:** a rig before anything else, 4 px about the pointer; box: the contractor and rig, "now" or how many days ago, the well, what it drills for ("a zone not known yet" when unknown), the activity, the licensee (`RigPanel.tsx:22-37`).
- **Settings and legend:** off at first; Now, 30 days, 90 days (Now at first); contractor and operator search; activity types; the five contractors and five operators with most rigs; a note of gaps of 3 days or more in the lists; the legend "On a well now" and "Earlier moves, fainter with age".
- **Rule 6:** a rig without coordinates is not drawn and is counted, "N not on the map yet". With no rig number, each well is its own rig, so its moves never join up.

## 10. Across the layers

- **Stacking.** Old: a fixed order, each layer placing itself under the first of a list of others; bottom to top, the geology, layers added from another website, land held, the sale parcels, formations, the wells' zones and shading, the grid, pipelines, facilities, the sale dots, wells, rigs, the geology samples, the old pins, the land's hover line. Console: the person's own column, the top of the column drawn on top; the grid always at the bottom (`apps/console/src/layers/stack.ts`). **Keep.**
- **What a click picks.** Old: a fixed list: a rig (4 px), a well (3 px, from zoom 8), then at the exact point a facility, a pipeline (its 9 px hit line), a sale parcel, land held; a layer from another website (4 px); and on nothing, the grid's square. Console: by the column, the topmost layer with something at the point; marks before lines within the wells; exact point, no wider hit line; formations and the grid never picked (`apps/console/src/layers/pick.ts`). **Keep;** a wider hit line for a pipeline is a choice.
- **Under the pointer.** Old: a box at the pointer for each layer (wells, facilities, pipelines, rigs, land, geology), and the land's outline. Console: the hand, and the well's leg lit from zoom 8; no box. A choice (a new look: drawn first).
- **Map types.** Old: Map (light or dark with the theme) and Satellite; every layer gets a light or a dark set, dark on the night theme and on satellite. Console: Light and Satellite, no night theme; a colour set per map type where the layer has one. **Keep.**
- **Dates.** Old: one "updated" date for all, the newest of the layers, and each layer's date only inside its About text. Console: each layer's row its own dates. **Keep** (rule 4).
- **Layers added from another website** (`apps/web/src/lib/mapLayers.ts`, F-107) are switched off by policy and out of F-510's scope; `mapDetail.ts` holds only the two zooms of the detail's fade (above).
- **Colour by operator** (old, across wells, facilities, pipelines and land; section 1) is not in the console.

## 11. What the owner chooses

The order is the owner's (F-510, answer 4). In each layer, what could come over that the console lacks; the rule 6 fixes go with their layer.

1. **Wells:** a well as its licence (main leg, other legs switch); the zones; colour by operator; the box at the pointer; the Symbol look (two pull requests, section 1).
2. **Formations:** nothing left but the group notes; the zones once the wells give them.
3. **Pipelines:** colour by what it carries, strength by status, dashed when permitted, width by diameter and zoom, the picked line, the wider hit line, the box, the filters (status, substance, licensee, size); the missing diameter, substance and status put right first.
4. **Facilities:** the layer whole (from zoom 9, squares coloured by kind, faint when not live); missing kind and status put right first.
5. **Land held:** the layer whole; the missing holder and missing deadline put right first.
6. **Land sales:** the price colours, the fades between dots and shapes, upcoming, the picked and hover outlines, the filters; the missing result and the missing price put right first (F-510-1-D1-03); a published price of 0 kept as it is. The price classes are a calculation: high risk, design review first.
7. **The township grid:** the edge labels, the click that names a square, the levels together.
8. **Geology:** the shading, the contours and the samples (the maturity windows are a calculation: high risk).
9. **Rigs:** the layer whole, with "now" said to be inferred from the latest start.
