# The new front end's features

Every feature of the new app `apps/console` (F-455), what it is, how it connects, what it cannot do yet and what it should do later (F-460; the owner, 2026-12-05). It is the list the front end is built from: first the shell on made-up records, then real data layer by layer (F-456; `docs/DECISIONS.md`, 2026-12-04), then the features that wait for something the data cannot give yet.

The board approved by the owner is `docs/design/console/map-workspace-1796422605-a18d.dc.html`; the routes are in its contract, `docs/contracts/map-workspace.md` (its gaps G1 to G6 are named here). This file says what is wanted; whether anything is built is said by the pull request that builds it and its item (`AGENTS.md`, rule 14). A feature changes here only by a reviewed pull request.

## How each feature is described

- **Board:** what the approved board shows, or "not drawn" (a mock-up comes first, for the owner's approval, before any code).
- **Connects to:** the route, or the made-up records, or the browser alone.
- **Now:** what it does in the first build, on made-up records, and the limits it will have on real data.
- **Later:** what it should become.
- **Needs:** what must exist first.

## The order

1. **The shell on made-up records** (F-456, step 3 onwards): every feature marked "Drawn" below, exactly as the board shows it, on made-up records in the contract's shapes, deployed behind the same sign-in as the real app. The owner checks it on the web.
2. **Real data, layer by layer:** B-2 first, then wells, the well's panel, pipelines, land sales, the township grid; each switched by its own pull request after the owner has checked the one before, and marked "under review" until its section's audit is signed off.
3. **The features the data cannot feed yet:** each waits for its piece of backend (B-1 to B-5 below). Until it exists, the real screen leaves the feature out or says it is not available; the made-up records keep showing it as the board does.

## The shell

### F1. Sign-in and the second factor
- **Board:** not drawn (the account menu only).
- **Connects to:** Supabase sign-in in the browser; `GET /api/v1/me`.
- **Now:** sign-in with the second factor; a session without it is asked for it (`MFA_REQUIRED`); a person who is not a member sees no data. The made-up records are shown only after sign-in, like real data.
- **Later:** owner-only mode refused by the Worker and the database (F-400); people added when the owner leaves owner-only mode.
- **Needs:** a mock-up of the sign-in screen.

### F2. The frame: side menu and account menu
- **Board:** drawn: the side menu folded to icons, opening on a short hover (Home, Map, Wells, Land, Production, Prices, Lists); the account menu.
- **Connects to:** nothing but the person (`/me`).
- **Now:** only Map leads to a built screen; the other items are shown as the board shows them and lead nowhere yet.
- **Later:** each page its own screen: mock-up, approval, its contract, then the build.

### F3. Workspace tabs, Save
- **Board:** drawn: tabs, a new workspace, all workspaces, Save, "changes not saved".
- **Connects to:** the made-up records first; later the workspaces routes (B-4).
- **Now:** workspaces live in the open page and are lost on reload.
- **Later:** kept on the server for the person's account (the owner, 2026-12-05: agreed): saved, renamed, removed, opened on another device.
- **Needs:** B-4.

### F4. Made-up records and "under review"
- **Board:** drawn: "Made-up records" in the top bar.
- **Connects to:** the app's own made-up records (the contract, section 5).
- **Now:** the label wherever made-up records are on show; a layer reads either made-up records or its route, never both.
- **Later:** each real layer marked "under review" until its section's audit is signed off; the label goes when no layer is made up.

## The map

### F5. Base map
- **Board:** drawn: Light and Satellite, the scale, the base map's credit.
- **Connects to:** Mapbox, from the browser, with the app's own public token.
- **Now:** the two map types; the credit always shown.
- **Later:** nothing planned.

### F6. Zoom and "Show where I am"
- **Board:** drawn: zoom at the bottom right, under the well's panel; "Show where I am".
- **Connects to:** the browser alone; the device's location is never sent to the Worker. The map then loads Mapbox's tiles around it, as on any move (the owner, 2026-12-05).
- **Now:** as drawn: the map goes to the position once per click; no mark is drawn there.
- **Before real data:** the view after the move reaches the Worker as any view does; the owner decides it first (F-467).

### F7. Map tools
- **Board:** drawn: Select, Draw an area, Measure a distance, Figures and charts.
- **Connects to:** the browser alone (a drawn area filters the records already loaded).
- **Now:** Select and Measure as drawn. Draw an area keeps only the records in view inside it. Figures and charts is not drawn beyond its button.
- **Later:** an area saved with its workspace (B-4); figures and charts drawn and approved first.
- **Needs:** a mock-up for Figures and charts.

### F8. Search
- **Board:** drawn: "Search wells, licences, operators and places".
- **Connects to:** the made-up records first; later a search route (B-3).
- **Now:** finds made-up wells, licences and operators.
- **Later (the owner, 2026-12-05: agreed):** wells by UWI or licence, and operators, from the data loaded; place names later, through Geocodio from the Worker, with section H.
- **Needs:** B-3; for places, section H's review.

## The layers

### F9. The layers panel
- **Board:** drawn: layers as rows with a switch and a menu opening to the right (edit, rename, zoom to, view the data, duplicate, remove); "Add a layer"; the same data more than once, each with its own filters and colour; seven colours, or "by status".
- **Connects to:** the browser; each layer reads its own route.
- **Now:** as drawn; the list of data to add is fixed: wells, pipelines, land sales, the township grid.
- **Later:** more data as their sections are reviewed (facilities, the AER's daily lists, geology, prices, frac); layers from another website stay off until section G's review.

### F10. Filters on a layer
- **Board:** drawn: spud date (a year or a range), status, operator; "Nothing ticked means all of them".
- **Connects to:** the browser, over the wells of the layer's answer.
- **Now:** the filters keep only wells already sent for the map's view, at most 20,000; when the answer is cut, the layer says so.
- **Later:** filters sent to the Worker, so a filter covers the whole province, not only what is in view (a route change, high risk).

### F11. Wells
- **Board:** drawn: points coloured by one colour or by status.
- **Connects to:** `GET /st37/wells`.
- **Now:** the **seven statuses** as the Worker classifies them (the owner, 2026-12-05): producing, awaiting, drilling, inactive, suspended, abandoned, licensed; the board's five made-up groups are replaced in the build, each status with its own colour.
- **Limits on real data:** the date shown is the newest load's, not each well's (G6), so the real layer waits for B-2.
- **Needs:** B-2 before the switch to real data.

### F12. Pipelines
- **Board:** drawn: lines in the layer's colour.
- **Connects to:** `GET /pipelines/{z}/{x}/{y}`, `GET /pipelines/segment/{id}`.
- **Now:** lines by square; a click opens the segment.
- **Later:** a segment panel drawn and approved (not on the board).

### F13. Land sales
- **Board:** drawn: parcels.
- **Connects to:** `GET /land-sales/dots` far out, `GET /land-sales` close in.
- **Now:** dots far out, outlines close in; money exactly as published; a parcel placed by its land says so.
- **Later:** a parcel panel drawn and approved (not on the board).

### F14. Township grid
- **Board:** drawn.
- **Connects to:** `GET /grid/{level}/{z}/{x}/{y}`, `GET /grid/at`.

## The data beside the map

### F15. Legend and counts
- **Board:** drawn: wells shown, oil for the newest month with its unit and "Preliminary", wells by operator, each layer's date.
- **Connects to:** the browser, over the wells in view.
- **Now:** counts of the wells in view, marked when the answer is cut.
- **Limits on real data:** the oil total needs every well's oil for one month (G1); until B-1, the real legend leaves the oil total out. "Preliminary" is shown only where an answer says so (G3).
- **Needs:** B-1; B-5 for "Preliminary".

### F16. The table
- **Board:** drawn: one layer's rows, All or In view, search the table, rows to show; columns Well, Status, Operator, Licence, Spud date, Total depth, Oil for the newest month; "Download the rows".
- **Connects to:** the browser, over the layer's answer.
- **Now (the owner, 2026-12-05):** the made-up records keep the oil column exactly as the board shows it. On real data the column needs B-1 and is left out until then.
- **Download the rows** is an export: a new feature, not built in the first build (`AGENTS.md`, rule 5); the button is not shown on real data until it is built and reviewed.
- **Needs:** B-1 for the oil column; its own item for the export.

### F17. The well's panel
- **Board:** drawn: Overview (operator, field, spud date and the rest), Production (oil by month, the last two marked preliminary), "No production reported", Zoom to well, Open the record.
- **Connects to:** the wells answer's row and `GET /st37/licence` (Overview); `GET /production/well` (Production).
- **Now:** as drawn; months not read are never drawn or counted; units from the answer.
- **Limits on real data:** "the last two preliminary" is not given by any route (G3) and is left out until B-5. "Open the record" leads to a well page that is not drawn.
- **Later:** the well's page (mock-up first); its royalty estimate and 3D view, after section F.
- **Needs:** B-5 for "Preliminary".

## The backend the features wait for

Each is its own item and pull request, high risk; none is built before the owner asks. **B-2 comes first:** it is built before the wells layer is switched to real data, the first switch of the order. B-1, B-3, B-4 and B-5 come after the real layers are in.

| | What | For | Section |
|---|---|---|---|
| B-1 | Each well's oil for the newest month loaded, for all the wells in view in one answer (G1) | F15, F16 | B |
| B-2 | The load each well drawn comes from, with its date (G6) | F11 | B |
| B-3 | Search by UWI, licence and operator (G4) | F8 | B, D |
| B-4 | Workspaces kept on the server for the person's account (G5): a table, a migration, the owner's approval | F3, F7 | A |
| B-5 | Which production months the publisher calls preliminary, in its own words (G3) | F15, F17 | B |
