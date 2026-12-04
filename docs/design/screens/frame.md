# Design record: the app frame

- Item: F-444
- Job: everything around a screen's content: getting to the map and the home page, search from anywhere, the person's own menu, the logo's place, the keyboard, where panels attach, and the phone. Specification sections 4 (a visit: the map one click from home), 6 (phone; speed), 10 (a quiet frame; fast keyboard use; light by default, night one switch away).

**Redrawn on 2026-12-04** (the owner, F-419-2): the first three directions were drawn under "Felt leads the look" and came out too soft and airy: floating cards everywhere, wide margins, large round corners, shadows on what is attached. Felt no longer leads the look; the look brief does (`docs/DESIGN_REFERENCES.md`, "The look"). All three directions were drawn again from the references' pictures and the brief, as if no frame existed; nothing of the first drawings, today's frame (F-426) or the map frame (F-427) is a starting point.

## 1. Study

Written from the references' entries and pictures, before today's frame was read.

| Piece | Reference (second look) | Pictures looked at | How the reference organizes it | Taken | Left |
|---|---|---|---|---|---|
| The menu | Linear | `linear/issues-in-three-groups-with-side-tree.jpg`, `linear/issues-grouped-by-status-with-labels.jpg`, `linear/inbox-list-with-chosen-thread-beside-it.jpg`, `linear/project-overview-with-progress-chart.jpg` | A labelled menu down the left, on the window's ground: the workspace and the person at its head, search and the inbox first, then favourites and teams as folding groups, help at its foot. The page sits beside it as one panel with a thin border and a small radius, its own header row (title or path, count, tabs or "+ Filter"); no bar across the whole app | A labelled menu with few items, rows tight; the person's own things (saved areas) as a group; each page's own header row; the page as one bordered panel set into the frame | Teams, invites, a deep tree; the dark theme as the default |
| Search | Linear | `linear/search-recent-items.jpg` | One box, opened from the menu or a key, recent items first, each with its identifier in a fixed-width face before its title | One box from anywhere for places, wells, operators, land sales, saved areas, pages and actions; recent items first; identifiers in the fixed-width face | — |
| A bar across the top, and docked panels | Figma (side panels) | `figma/whole-editor-with-layers-left-and-properties-right.jpg` | A tab row of open files, then one toolbar; under it a panel docked to each side with a thin border and tabs at its head ("Layers / Assets", "Design / Prototype"); the work in the middle; nothing floats | A bar of pages and a toolbar; panels docked left and right with tabs at their heads; a thin line, no shadow | The dark bars; the editing tools |
| Tabs of open work | TradingView; Linear | `tradingview/tabs-with-price-and-change-over-a-chart-header.jpg`, `linear/inbox-list-with-chosen-thread-beside-it.jpg` | Each open layout or item is a tab across the top, closed with its own cross, a "+" for a new one; the toolbar under the tab belongs to that tab | Several areas and records open at once, each a tab with its own toolbar and view | Prices in the tab's title |
| A status line | TradingView | `tradingview/chart-with-crosshair-and-watchlist.jpg` | A thin bar along the foot: the ranges, the time, the scale's setting, in small type; panels docked on the right with an icon strip | A thin line at the foot for the pointer's place, the scale and each layer's date | The icon strip at the far right |
| Where panels attach | Figma; Felt (the map's handling) | the Figma picture above; `felt/whole-map-screen-with-legend-panel-and-table.jpg` | Figma docks a panel to each side; Felt keeps the legend left, the chosen thing right and the table under the map | Three places only: left (legend and layers), right (what is selected), under the map (the table), each docked with a line and folded with a key; only a pop-up card on the map floats | Felt's floating, rounded cards |
| Keyboard | Linear | no picture shows it; `linear.app/docs` is the entry's source | Every frequent act has a key, shown beside it; a list of keys on one key | Keys shown beside their acts; a list on "?" | — |
| The phone | Felt (map), Linear (lists) | `felt/phone-and-tablet-with-form-over-the-map.jpg` | The map whole, a sheet from the bottom, the bar reduced | The sheet, which floats; the bar reduced | Felt's look |
| The look | The look brief; Linear looked at first | the Linear pictures above | Crisp, tight, restrained: thin lines, one emphasis, small radius | Light theme; compact (28 px rows, 13 px text) in working areas, regular (36 to 40 px rows, 14 px text) on ordinary pages, roomy on the phone; corners 4 px on controls and 6 px on panels, no shadow on what is attached; colour held back for the data | Linear's dark theme |

No picture shows the profile menu or the keyboard list of either product: they are drawn from the entries' words alone.

## 2. Scope

| What a person can do | Seen in, or asked for by | Today | Decision | Reason |
|---|---|---|---|---|
| Go to Home, the Map, Alerts | specification 4, 5, 7 | Home and Map work; Alerts not built | drawn now; Alerts' page built by its tracker item | Alerts are in the specification; the frame has their place now |
| Open a saved area from the frame | Linear's favourites; specification 7 | not built | drawn now; built with saved areas' item | The area is the starting point (specification 3.1) |
| Search from anywhere, with a key | Linear; specification 4 | the map has its own operator box only | drawn now; built after the frame, by its tracker item | The frame holds the box; what it searches is F-440's |
| The person's menu: who is signed in, the company, night theme, sign out | specification 2, 10; today | works (name, Demo data, Dark mode, sign out) | drawn and built now | — |
| See the keys | Linear | none | drawn and built now (the list); keys added as each act is built | — |
| The map's tools in one toolbar, panels folded by key | Felt (one tool bar), Figma | partly | drawn now; the tools themselves are F-440's | — |
| Each layer's date always in sight | rule 4 | in each layer section | drawn: in the legend, and in B's status line too | — |
| Several areas or records open at once | TradingView's tabs | no | drawn in C only | A choice for the owner (question 1) |
| The logo's place and size | the owner, 2026-12-04 | a word mark | a placeholder drawn at its place and size | No logo is designed here |
| The server's state when it is down | today | works | kept | — |
| The phone | specification 6 | a menu that slides over, and the top bar | drawn now; built with the frame | — |
| Inviting people, managing seats | specification 2 (later) | not built | left out | Owner-only mode |

## 3. Kept from today's frame

Read once, after 1 and 2 (`AppShell.tsx`, `ProfileMenu.tsx`, `ConnectionStatus.tsx`). Only what it can do; not its layout.

| Kept | Where it is today |
|---|---|
| The pages Home and Map (and Team while it exists), and the map one click from every page | `AppShell.tsx`, the menu and "Open the map" |
| A count beside a menu item, and the same count in its spoken name | `AppShell.tsx` |
| "Skip to content" as the first key stop | `AppShell.tsx` |
| The message when the server could not confirm the session | `AppShell.tsx` |
| The server's state, shown in words when it is down | `ConnectionStatus.tsx` |
| The profile menu: who is signed in, the Demo data switch, the night theme switch, sign out; a mark on it when the session is in doubt | `ProfileMenu.tsx` |
| The map uses all the room it is given on a wide screen | `AppShell.tsx` (`fullBleed`) |
| Light by default, night one switch away; the map light only | `ProfileMenu.tsx`; the owner, 2026-11-20 |

## 4. Questions for the owner

| Question | Recommendation | The owner's answer, with its date |
|---|---|---|
| 1. Which direction? | A | A, with B's search bar and the person at the top right (the owner, 2026-12-04) |
| 2. Corners and shadows as drawn (4 px on controls, 6 px on panels, a shadow only on what floats), firmer than today's tokens? | Yes; made token values by a pull request of their own | Yes (the owner, 2026-12-04, "Perfect") |
| 3. Saved areas listed in the frame? | Yes | Yes, in the left menu (the owner, 2026-12-04) |
| 4. The search key: "/" or Ctrl+K? | Both open the same box | Both (the owner, 2026-12-04) |
| 5. The company's name in the frame? | In the person's menu only (A and C); beside the person in B, where the bar has room | At the top right, beside the person's picture, as in B (the owner, 2026-12-04) |
| 6. On the phone: tabs along the bottom (A), a page menu (B), or a switcher of open tabs (C)? | Whichever goes with the direction chosen | B's top with A's bottom tabs (the owner, 2026-12-04) |

Keys proposed for the list: "/" or Ctrl+K search; G then H home; G then M map; "[" fold the left panel; "]" fold the right panel; T the table; D draw an area; M measure; Esc close what is on top; "?" the list of keys.

## 5. Directions

Drawn on the design canvas "Frame directions" (the owner's private link, given in the thread), each around the map, around the home page and on a phone; placeholders in brackets instead of records. All three in the tokens' current palette (the ink neutral, the petrol accent used only for the one main action and what is chosen), the light theme, and the firmer corners of question 2. The panels' content is F-440's and the home page's is F-441's: each is drawn only so that the frame can be judged around it.

**Where panels attach, in every direction:** the legend and layers docked to the left edge of the map, what is selected docked to the right, the table docked under the map; each has a thin line and no shadow, and folds with its key. Only the pop-up card on the map, menus, dialogs and the phone's sheet float, with a soft shadow.

- **A. Sidebar and docked panels.** A labelled sidebar on the window's ground, 220 pixels (Linear, `linear/issues-in-three-groups-with-side-tree.jpg`): the logo placeholder (24 by 24) and the product's name with the person's menu at its head, search with its key, Home, Map, Alerts, the saved areas with what is new in each, each layer's latest load and the keys at its foot. The page is one panel with a thin border and a 6 pixel radius set into the frame (Linear, `linear/project-overview-with-progress-chart.jpg`), with its own header row: "Map › [area]", Copy link, Save area. On the map, a toolbar under it (Felt's one bar of tools, drawn in the brief's look; the panel toggles with their keys at its end), then the docked panels (Figma, `figma/whole-editor-with-layers-left-and-properties-right.jpg`), the legend with tabs "Legend / Layers" (Felt's second tab). Home: the same panel, the regular height, tabs "In your areas / Across Alberta" in the header (Linear), and the data's freshness docked on the right. Phone: a header with the menu button, the logo (24 by 24) and the area's name; tabs along the bottom (Home, Map, Search, Alerts); the sheet from the bottom (Felt). **Resemblance to today's frame:** today also has a column on the left, an icon rail with the logo; A's is a labelled menu holding search, the saved areas and the person, from Linear, and the page is a bordered panel beside it.
- **B. Top bar, toolbar and status line.** No sidebar. One bar across the top, 40 pixels (Figma's bar, `figma/whole-editor-with-layers-left-and-properties-right.jpg`): the logo (24 by 24), Home, Map and Alerts as tabs, a wide search box with its key, Copy link and Save area on the map, the keys, the person and the company. Under it on the map a toolbar with the filters in force as tags (Felt's tool bar; Linear's tags, `linear/list-with-filter-tags.jpg`), the docked panels with tabs at their heads (Figma: "Legend / Layers / Saved areas" left, "Selected / The area" right), the table open under the map. A thin status line along the foot of every page (TradingView, `tradingview/chart-with-crosshair-and-watchlist.jpg`): the pointer's township, the scale, each layer's date, the server's state. Home: a list of the saved areas on the left and the chosen one's changes beside it, moved with the arrow keys (Linear, `linear/inbox-list-with-chosen-thread-beside-it.jpg`). Phone: the bar with the logo (24 by 24), a page menu, search, alerts and the person; a row of map tools; the sheet. **Resemblance to today's frame:** today's pages other than the map also have a bar across the top. B's bar comes from Figma's editor, holds the pages, search and the person, and is on every page including the map, where today's is hidden; today's icon rail is gone.
- **C. Tabs of open work.** No sidebar and no page menu: a strip of tabs across the top on the window's ground, 38 pixels (TradingView's layout tabs, `tradingview/tabs-with-price-and-change-over-a-chart-header.jpg`; Figma's file tabs, `figma/whole-editor-with-layers-left-and-properties-right.jpg`). The logo (20 by 20) first, then Home and Alerts as fixed icon tabs, then each open map area and each opened record as its own tab with a cross, and "+" for a new map. Search ("Search or open"), the keys and the person at the right. The chosen tab joins the page below it; the map tab has its own toolbar (Copy link and Save area in it), the docked panels and the table. With nothing selected the right panel shows the area (Figma's rule, `docs/DESIGN_REFERENCES.md`, Figma). Home is the first tab: the saved areas, each opened in a tab, and what was opened recently. Phone: a header with the logo (24 by 24) and one button naming the tab in view and how many are open; the sheet.

- Chosen: A, with B's search bar and the person and company at the top right; on the phone B's top with A's bottom tabs (the owner, 2026-12-04)

The owner's words: "I definitely like option A so keep that exact structure with a few additions: 1. I like where B has the search bar at the top and in the middle. Maybe we move the 'map saved area' part and have the search at the top. I like the profile photo and company in the top right corner. 2. On the phone I like the bottom section of option A but the top layout of option B so synergize them." Drawn as "Chosen" on the canvas, and shown to the owner before any code. Read as follows; the owner may correct any of it:

- **A bar across the top, 44 pixels, on the window's ground:** the logo placeholder (24 by 24) and the product's name above the sidebar; then the page's path ("Map › [area]", "Home"), which moved up out of the page's own header row; the search box in the middle, 440 pixels, with its key (B); the keys ("?") and the person's menu at the right, showing the picture, the name and the company (B).
- **The sidebar keeps A's structure** under the bar: Home, Map, Alerts, the saved areas with what is new in each, the data's latest load at its foot. Search and the person left it for the bar.
- **The page** is A's bordered panel. On the map its first row is the toolbar, which now also holds Copy link and Save area (they were in the header row that moved up); then the docked legend, the map with the table under it, and the details. On the home page its first row is the tabs.
- **The phone:** B's top (the logo 24 by 24, the area's name as a menu to change it, search, the person) and B's row of map tools; A's tabs along the bottom, with Saved in place of Search, since search is now at the top: Home, Map, Saved, Alerts; the sheet from the bottom.
- The owner approved the chosen drawing and answered questions 2 to 4 with "Perfect" (2026-12-04).
- **Changed on 2026-12-04, after it was built** (the owner, reviewing the map's directions, F-440, F-450): the grey margin and the rounded border around the page looked soft. The page is now white and flush to the window's edges; the left menu and the top bar stay on the tinted ground (`page`), each set off by one `border` line. Chosen from two tints drawn on the map's canvas ("Light tint").

Scope as decided: as part 2, with the direction above.

- Chosen: the frame and home as they stood before 2026-12-03 (before #123): the full-page map as the home page, keeping #124, #129 and #147; direction A reverted (F-457) (the owner, 2026-12-04)

## 6. Where each component came from

Written when parts 2 and 3 were built (pull requests 141 and 142). What is not built yet is listed in F-444's item file, under "Still to do".

| Component | Reference | Picture | Taken | Our own |
|---|---|---|---|---|
| The bar across the top (`AppShell.tsx`) | Figma's bar; B | `figma/whole-editor-with-layers-left-and-properties-right.jpg` | One bar on the window's ground, 44 pixels, across the whole width; no shadow; one line under it (F-450) | Its four columns: the logo above the menu, the page's name, search in the middle, the server's state, the keys and the person at the right |
| The logo's place and the product's name | the owner, 2026-12-04 | none | — | A placeholder mark, 24 by 24, and the name, linking home; the Demo badge beside them while demo data is on |
| The page's name in the bar | A's header row, moved up (the owner's choice) | `linear/issues-in-three-groups-with-side-tree.jpg` | The page's name in the bar's second column, in semibold | The map's path ("Map › [area]") waits for areas (F-440) |
| Search in the middle, and its box (`FrameSearch.tsx`) | B's search bar; Linear's search | `linear/search-recent-items.jpg` | A wide box in the middle of the bar showing its key; one box opened from anywhere, a list moved with the arrow keys, Enter to open | Until the map's search (F-440) it finds the pages and the list of keys; a line says what comes later. Recent items wait for things to search |
| The left menu (`Sidebar`) | Linear's sidebar; A | `linear/issues-in-three-groups-with-side-tree.jpg`, `linear/project-overview-with-progress-chart.jpg` | A labelled menu on the window's ground, 220 pixels, rows 28 pixels, the icon muted and the current page on the accent ground in medium weight; the person's own things as a group under a small heading | Team stays while it exists; Alerts wait for their page; "Saved areas" says none yet until the map's Save area (F-440) |
| The page | Linear (until F-450) | `linear/project-overview-with-progress-chart.jpg` | Built first as one panel with a thin border and a 6 pixel radius set into the frame | Since F-450 the page is white and flush to the window's edges, with no margin or rounded border, the menu and the bar on the tinted ground each set off by one line (the owner's choice: the panel looked soft) |
| The person at the top right (`ProfileMenu.tsx`) | B | none: no picture shows a profile menu | The person's mark, name and company together at the right of the bar | Initials in place of a photo; the company shown only once the server has answered for the session in force (part 3); the menu's items kept from today's frame (section 3) |
| The keys button and the list of keys | Linear | none: `linear.app/docs` is the entry's source | A list of keys on "?", each act with its keys as key caps | The Single-key shortcuts switch in the person's menu (WCAG 2.1.4); the map's keys are added with the map (F-440) |
| The keyboard (`frameKeys.ts`) | Linear | none | "/" and Ctrl+K for search, G then H or M to go, "?" for the list, Esc to close | The single keys never act while a person types, or inside a dialog or menu; Ctrl+K opens search from a text box too, but not inside a dialog. When search or the list of keys is closed, the keyboard goes back where it was; when a page is chosen in search, it goes to that page's content |
| The server's state | today's frame | none | — | Kept as it was (section 3) |
| The phone's header | B's phone top | none of the references' phone pictures shows it | The logo, the page's name and search, the person at the right | The area's menu waits for saved areas (F-440) |
| The phone's tabs (`TabBar`) | A's phone bottom; Felt's phone | `felt/phone-and-tablet-with-form-over-the-map.jpg` | Tabs along the foot, an icon over each name, the current one marked by a line above it and in bold, not by colour alone | Home, Map and Team for now; Saved and Alerts take their places when they are built |
| Corners and shadows (PR 139) | the look brief; Linear | the Linear pictures above | 4 pixels on controls, 6 on panels, 8 on what floats; no shadow on what is attached | — |

The look pictures compared after each part: `pnpm look`'s frame pictures (home, team, map, the open menu, search and the list of keys, light and night), each against the Linear and Figma pictures named above. They matched in the bar on the window's ground, the menu's tight rows and the bordered panel; they differ in the bar's height (44 pixels, Linear has none) and in the initials in place of a photo.
