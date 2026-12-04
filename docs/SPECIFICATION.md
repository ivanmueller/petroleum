# The product specification (F-370)

The short specification the plan asks for before the redesign (`docs/PETROLEUM_SPLIT_PLAN.md`, sections 3.3 and 4.2, step 6). It says who the platform is for, what they come to it for, what they find, and how it should feel. It is the brief for the frame, the tokens and each section's screens. It is not a design: layouts are drawn and agreed with the owner afterwards, one piece at a time.

**Where it comes from:** the owner's answers of 2026-12-01, given in the project thread for F-370; the owner's words are quoted where they are short. Anything here that is not the owner's word is marked **proposed** or listed under "Open". `AGENTS.md` and `docs/DECISIONS.md` hold where this disagrees with them; nothing here loosens a rule.

## 1. What it is

A land and market analysis platform for oil and gas: every public source an analyst needs (wells, production, frac, geology, royalty estimates, land held, land sales, facilities, pipelines, rigs, the regulator's daily lists, prices) on one map, with the history behind it. **Alberta first, all of it** (step 5 of the plan); **Saskatchewan next.**

## 2. Who uses it

- **People across the whole oil and gas chain,** upstream, midstream and downstream: "Analysts, executives, banks, etc." So a screen cannot assume a geologist or a land agent. Each one explains its terms or links to the explanation, and the defaults suit someone who does not know every field.
- **Several companies, each with its own saved work.** People from different companies use the same platform and the same public data. Each company's saved areas, lists, notes and alerts are seen only by its own people. The accounts' schema already has organizations; this makes "each company its own organization" the intended use. **The owner, 2026-12-01:** "Usually you have the company and seats for the individual employees." So a person belongs to one company, holding one of its seats; at first the owner adds the people, and a company managing its own people comes later (plan, section 4.4).
- **Until owner-only mode ends, only the owner** (`AGENTS.md`, "Owner-only mode"). This specification describes the product for when it opens; it does not open it.

## 3. What they come to answer

"Literally anything depending on upper, midstream, or downstream." The owner's examples:

- "Who's buying land around my pipeline?"
- "Where is the smartest place to drill in this area?"
- "What drill depths and lengths produced the best production in this area?"

**What that asks of the screens:**

1. **An area is the starting point.** Most questions are "in this area" or "around this thing". Drawing, searching for or picking an area (a township, a pipeline's corridor, a drawn shape, an operator's land) is the first act, and every layer and table answers for it.
2. **Layers are read together.** The questions cross sources: land sales against pipelines, wells against geology, completions against production. A selected well, parcel or line shows what the other sources say about it, each with its date.
3. **Comparing and ranking.** "Which wells did best" needs a table that filters and sorts by fields such as depth, lateral length, operator and production, beside the map, not only one well at a time.
4. **The platform shows the evidence; it does not decide.** "The smartest place to drill" is answered by putting the right data side by side. A score or recommendation is a calculation: designed, reviewed as high risk and labelled as an estimate before it is ever shown (rule 1: no invented outcomes).

## 4. A visit

**Proposed** shape of a typical visit, to be tried on the frame:

1. **Home** (section 5): what changed since the last visit, in the person's saved areas and across the province.
2. **The map**, one click away, on the area chosen: a saved area, a search (a location, a well, an operator, a land sale) or a shape drawn.
3. **Layers** switched on from a list grouped by subject, each with its data's date.
4. **A selection** (a well, a parcel, a pipeline) opens its details beside the map: what each source says about it, with links to the related records.
5. **A table** of what is in the area, filtered and sorted, with each row tied to its place on the map.
6. **Saved:** the area, a list or a note, private to the person's company, with alerts if wanted (section 7).
7. **Exported,** once exports are built (section 8).

**The first day** for an approved person: all of Alberta, every layer, the home page with the province's latest activity (no saved areas yet), and a short way to save a first area. **Proposed.**

## 5. The home page

**Open: the owner wants a home page and is undecided on how it looks.** **Proposed** content, for the owner to react to on a drawn frame:

- **In your areas:** what is new in each saved area since the last visit (new licences, transfers, land sale parcels, new wells or production months), each item opening on the map.
- **Across Alberta:** the next land sale and the last one's results; today's licences and transfers; the latest prices.
- **The data's freshness:** each source's latest date as loaded, so a person knows how current the page is.

## 6. Devices and speed

- **Desktop and laptop:** the full tool.
- **Phone:** "a slightly different simpler version but still accessible." **Proposed** for the phone: search, the map, a selection's details, the home page and alerts; tables, comparisons and exports stay on larger screens. The phone version is not a separate app.
- **Speed is a goal of its own:** "optimize for data load speed and UI/UX functionality." Every screen loads only what is in view or asked for, shows the map before the details, and never blocks the map while a panel loads. Targets in seconds are **open**: they are set with the frame, measured on a laptop and a phone, and checked from then on.

## 7. Saved areas and alerts

- **Saved areas** (and lists and notes) belong to the person's company and are seen only by its people.
- **Alerts** on a saved area: something new in it, such as a licence, a land sale parcel or a transfer. **In the app and by email,** the owner's answer.
- **What it needs:** stored per company, so new tables under the database rules (row level security, denials tested); email sent from the Worker through an outside sending service, which is a new outside service: a recorded decision, its own key, and a high-risk review (rules 13 and 9). **The owner, 2026-12-01:** a new licence, a licence transfer or a land sale parcel in a saved area raises an alert; each shows in the app at once, and email goes out as one daily digest. **Later:** a separate alert when a new well licence goes to a company that held none in that area before, so a person knows when a company starts drilling somewhere new (the owner: "new drill license for new well"; this reading to be confirmed with the owner). Any new well licence in the area already raises the first kind.

## 8. Exports

**"Early on in the build process but not right away."** Covered by the owner's permission (`docs/DECISIONS.md`, 2026-11-26). An export is a new feature, never cosmetic. **The owner, 2026-12-01:** first a table as a spreadsheet, then the map as an image, then a selection's details as a PDF report, each carrying its data's dates and warnings, and no data publisher's credit line, by the owner's choice (F-424); a map image keeps the base map's own credit (Mapbox, OpenStreetMap).

## 9. The data in version 1

"Everything on the map for all of Alberta will be version 1 of our data and then we will expand into Sask." Nothing comes first or waits: every layer on the map today, for the whole province, once each section is reviewed and step 5 has widened its area. A layer fetched from a remote map service is shown only after its own governance change has switched that fetching on (rule 10). Each layer shows its data's date; no publisher's credit line is shown (rule 4, F-424). **Saskatchewan** is a later release: its sources and their terms are recorded first, then loaded and reviewed as Alberta's were.

## 10. The look

- **References the owner named:** oil and gas tools (Enverus, GeoLogic, Novi Labs), financial terminals (Bloomberg Terminal, dropped on 2026-12-03 for TradingView: `docs/DESIGN_REFERENCES.md`), and well-made products outside the industry (Stripe, Figma). They are inspiration for density, clarity and polish: no name, logo, artwork, icon or wording of theirs is copied. A screen may follow closely how a reference's screen is arranged and sized (the owner, 2026-12-04, F-419-3; `docs/DESIGN_REFERENCES.md`, "How this file is used", point 4, says what is followed and what is never taken).
- **What that suggests (proposed):** dense but calm data screens; numbers in tabular figures with units shown; status never by colour alone; fast keyboard use on desktop; a quiet frame that lets the map and the data lead.
- **Light and night themes:** the tokens already carry both (`docs/DESIGN_SYSTEM.md`). **The owner, 2026-12-01:** light is the default; night is one switch away.
- Kept through the redesign (plan, section 4.6): which thing a click picks first, what each colour means, each layer's date. Map colours become named roles as each map section is rebuilt.

## 11. AI assistance

"The potential of AI assistance for tasks in the future." Today the Ask bar is off until section H is reviewed; when on, Claude chooses map settings from a fixed list and is sent no data. Anything more (Claude reading the data, answering questions about an area, drafting a report) is a new feature: a recorded decision on what may be sent to Anthropic, then its own high-risk review. The frame leaves room for it; nothing in version 1 depends on it.

## 12. Open, for the owner

Answered by the owner on 2026-12-01: the default theme (section 10), alerts and their email (section 7), one company per person with seats (section 2), the first exports (section 8). Still open, both settled on the drawn frame:

1. The home page's look (section 5).
2. Speed targets in seconds (section 6); proposed to start from: the map shown within 2 seconds on a laptop and 4 on a phone.

## 13. What comes next

The frame and the tokens' values, which read no data (F-370's second part), drawn and agreed with the owner. Then each section's screens against a written contract of its routes, a section at a time, the old screen kept as the working reference until its replacement is in.
