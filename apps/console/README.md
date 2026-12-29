# The console (`apps/console`)

The new front end (F-455), built from the boards the owner approved (`docs/design/console/`), the
contract of the routes it reads (`docs/contracts/map-workspace.md`) and the feature list
(`docs/FRONT_END_FEATURES.md`). Its screens' items are `docs/items/F-456.md` (the map workspace) and
`docs/items/F-539.md` (the home page; its look is `docs/items/F-541.md`).

- **Pages:** Home, which it opens on, and the map at `#map` (`src/Pages.tsx`). Each starts when first
  opened and then keeps its state behind the other.
- **Where:** served by the same Worker as the real app, at the same address, under `/console/`. The
  root `pnpm build` builds it last, into `apps/web/dist/console`, after the real app's build has
  emptied `apps/web/dist` (`src/build.test.ts`). It has no paths of its own beneath `/console/`: an
  unknown path there is answered with the real app.
- **Sign-in:** the real app's, at `/`, shared through Supabase's stored session (the owner,
  2026-12-05). The console shows the workspace only to a session at the second factor whose
  `GET /api/v1/me` names an organization (`src/auth/access.ts`).
- **Calls:** `GET /api/v1/me`, Supabase's sign-in service and Mapbox. Every layer of the map
  page reads made-up records; the home page asks for the land sales, past sales, licences and rigs (F-540; the contract,
  section 1).
- **Keeps:** nothing but the open page's memory; all of it goes at sign-out, here or in another tab.
- **Colours:** only from `src/styles/tokens.ts`, in the three layers of "The palette"
  (`docs/DESIGN_REFERENCES.md`), checked by `src/styles/tokens.test.ts`.
- **Run it:** `pnpm --filter @petroleum/console dev`, with the Worker on 8787 and a local Supabase
  (`README.md` at the top, "Browser tests"); without `VITE_MAPBOX_TOKEN` the map says it has no
  token and the rest works.
