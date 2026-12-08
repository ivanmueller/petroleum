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

- **The state** is in `statusClass` (suspended, abandoned; licensed is a Location), as the loader works it out (`packages/domain/src/st37.ts:74-86`).
- **The fluid** is `statusFluid` and **the use** (injection, disposal, storage, source…) is `statusType`: the AER's words from its production strings, in sentence case (`st37.ts:558-560`). The Worker already sends both in the wells answer (`apps/api/src/st37-db.ts:26`, `:204-205`), but the console's contract and its row do not read them (`docs/contracts/map-workspace.md`; `apps/console/src/wells/answer.ts:15-38`). The two-digit mode is stored but not sent.
- **Not in the repository:** the list of every value the AER writes in those two fields. It is not guessed. Proposed: take it from the AER's own published description of the ST37 fields (its code list), name it in the item, and map each value to a symbol there; a well whose fluid or type matches none, or is missing, gets a symbol of its own, "Not classified", never one of the others. "Dry" is not a status the loader knows (it has no dry class; a dry hole is abandoned): to settle with the owner, with the list.
- **So the Symbol look is two pull requests:** the contract gains `statusFluid` and `statusType` (a reviewed contract change), and the mapping and its legend, drawn first on a canvas (answer 3). The mapping chooses what a well is shown as: high risk, with a design review first (F-510's tier line).
