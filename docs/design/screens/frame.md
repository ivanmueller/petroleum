# Design record: the app frame

- Item: F-444
- Job: everything around a screen's content: getting to the map and the home page, search from anywhere, the person's own menu, the logo's place, the keyboard, where panels attach, and the phone. Specification sections 4 (a visit: the map one click from home), 6 (phone; speed), 10 (a quiet frame; fast keyboard use; light by default, night one switch away).

## 1. Study

Written from the references' entries and pictures, before today's frame was read.

| Piece | Reference (second look) | Pictures looked at | How the reference organizes it | Taken | Left |
|---|---|---|---|---|---|
| The menu | Linear | `linear/issues-in-three-groups-with-side-tree.jpg`, `linear/issues-grouped-by-status-with-labels.jpg`, `linear/inbox-list-with-chosen-thread-beside-it.jpg`, `linear/one-issue-page-with-activity-and-assistant-panel.jpg` | A labelled menu down the left, on the same ground as the window: the workspace's name and the person at its head, search and the inbox first, then the person's favourites and their teams as folding groups, help and inviting at its foot. The content sits beside it as one raised panel with its own header row (title, count, "+ Filter"); there is no bar across the whole app | A labelled menu with few items; the person's own things (saved areas) as a group in it; each page's own header row instead of a bar across the app; the content as one panel set into the frame | Teams, invites, a menu as a deep tree; the dark theme as the default |
| Search | Linear | `linear/search-recent-items.jpg` | One box, opened from the menu's search item or a key, showing recent items first, each with its identifier in a fixed-width face before its title | One box from anywhere for places, wells, operators, land sales, saved areas, pages and actions; recent items first; identifiers in the fixed-width face | — |
| The bar across the top | Felt | `felt/whole-map-screen-with-legend-panel-and-table.jpg`, `felt/phone-and-tablet-with-form-over-the-map.jpg` | One thin white bar: the product's mark and the map's place as a path at the left, tools in the middle, the person and sharing at the right; everything below is the map, with cards floating over it | A thin bar with the mark at the left and the person at the right, for direction B | The editing tools in the bar (ours is read only) |
| Where panels attach | Felt; Figma for the panels themselves | the Felt pictures above; `figma/whole-editor-with-layers-left-and-properties-right.jpg` (seen for the map) | Over the map: a card on the left (legend), a card on the right (the chosen thing), a table along the bottom; each closes | Three places only: left, right, bottom, the same on every screen that has a map | — |
| Keyboard | Linear | no picture shows it; `linear.app/docs` is the entry's source | Every frequent act has a key, shown beside the act where it is offered; a list of keys from one key | Keys shown beside their acts; a key list on "?" | — |
| The phone | Felt (map), Linear (lists) | `felt/phone-and-tablet-with-form-over-the-map.jpg` | The map whole, a sheet from the bottom for what is chosen, the bar reduced to its essentials | The sheet from the bottom; the bar reduced | — |
| The look | Felt | the Felt pictures above | Light, few lines, soft edges, one thing emphasised at a time | The same; Linear's quiet frame agrees | — |

No picture shows the profile menu or the keyboard list of either product: they are drawn from the entries' words alone.

## 2. Scope

| What a person can do | Seen in, or asked for by | Today | Decision | Reason |
|---|---|---|---|---|
| Go to Home, the Map, Alerts | specification 4, 5, 7 | Home and Map work; Alerts not built | drawn now; Alerts' page built by its tracker item | Alerts are in the specification; the menu has their place now |
| Open a saved area from the frame | Linear's favourites; specification 7 | not built | drawn now; built with saved areas' item | The area is the starting point (specification 3.1) |
| Search from anywhere, with a key | Linear; specification 4 | the map has its own operator box only | drawn now; built after the frame, by its tracker item | The frame holds the box; what it searches is F-440's |
| The person's menu: who is signed in, the company, night theme, sign out | specification 2, 10; today | works (name, Demo data, Dark mode, sign out) | drawn and built now | — |
| See the keys | Linear | none | drawn and built now (the list); keys added as each act is built | — |
| The logo's place and size | the owner, 2026-12-04 | a word mark | a placeholder drawn at its place and size | No logo is designed here |
| The server's state when it is down | today | works | kept | — |
| The phone | specification 6 | a menu that slides over, and the top bar | drawn now; built with the frame | — |
| Inviting people, managing seats | specification 2 (later) | not built | left out | Owner-only mode |

## 3. Kept from today's frame

Read once, after 1 and 2 (`AppShell.tsx`, `ProfileMenu.tsx`, `ConnectionStatus.tsx`).

| Kept | Where it is today |
|---|---|
| The pages Home and Map (and Team while it exists), and the map one click from every page | `AppShell.tsx`, the menu and "Open the map" |
| A count beside a menu item, and the same count in its spoken name | `AppShell.tsx` |
| "Skip to content" as the first key stop | `AppShell.tsx` |
| The message when the server could not confirm the session | `AppShell.tsx` |
| The server's state, shown in words when it is down | `ConnectionStatus.tsx` |
| The profile menu: who is signed in, the Demo data switch, the night theme switch, sign out; a mark on it when the session is in doubt | `ProfileMenu.tsx` |
| The map fills the page to its edges on a wide screen | `AppShell.tsx` (`fullBleed`) |
| Light by default, night one switch away; the map light only | `ProfileMenu.tsx`; the owner, 2026-11-20 |

## 4. Questions for the owner

| Question | Recommendation | The owner's answer, with its date |
|---|---|---|
| 1. Which direction, and in which palette? | A, in the study palette | |
| 2. The menu with words, or icons only? | Words, folding to icons with one key ("[") for more map | |
| 3. Saved areas listed in the menu? | Yes, under Alerts | |
| 4. The search key: "/" or Ctrl+K? | Both open the same box | |
| 5. The company's name in the frame? | Under the product's name at the head of the menu, small | |
| 6. On the phone: a bar of tabs along the bottom, or a menu button? | Tabs along the bottom: Home, Map, Search, Alerts | |

Keys proposed for the list: "/" or Ctrl+K search; G then H home; G then M map; "[" fold the menu; Esc close the panel on top; "?" the list of keys.

## 5. Directions

Drawn on the design canvas "Frame directions" (the owner's private link, given in the thread), each around the map and around the home page, and on a phone; placeholders in brackets instead of records; the panels' places drawn as dashed outlines, since the panels are F-440's.

- **A. Labelled menu (from Linear).** A menu with words down the left (232 pixels): the logo placeholder (32 by 32) with the product's and the company's names, search with its key, Home, Map, Alerts, the saved areas, the keys and the person at the foot. The page sits beside it as one panel set into the frame, with its own header row (the map's: "Map / [area]", its tools, a link to the view). No bar across the app. Phone: a header with the menu button and the logo (28 by 28), tabs along the bottom. In the study palette (warm stone, deep teal).
- **B. Top bar (from Felt).** One thin white bar (52 pixels): the logo (32 by 32) and the product's name, Home, Map and Alerts as tabs, the area in view as a path, a wide search box with its key, the keys and the person at the right. Below it the map to the edges, or the page centred. Phone: the bar with the logo (28 by 28), search and the person, the three tabs under it. In the tokens' current palette.
- **C. Floating capsule (from Felt's floating cards; not from today's layout).** No bar and no menu column: a capsule floats at the top left (menu button, logo 32 by 32, search with its key) and a small one at the top right (alerts, the keys, the person). The menu opens as a card under the capsule. On the home page the right capsule adds "Open the map". Phone: one capsule across the top (logo 28 by 28). In the tokens' current palette.

**Where panels attach, in every direction:** a left panel (layers, the area's summary), a right panel (what is selected) and a bottom drawer (the table), the same three places on every screen with a map, each closing on its own. On the phone, one sheet from the bottom.

The direction chosen, with its date, and the scope as decided: _to be written when the owner chooses._

## 6. Where each component came from

_Written when the frame is built._
