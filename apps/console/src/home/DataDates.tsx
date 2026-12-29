import { albertaDay, fullDay } from './model';

/**
 * The sale notices' own dates (`AGENTS.md`, rule 4): the newest sale loaded, and the load. Under
 * review until the land section's audit is signed off (the contract, section 1).
 */
export function DataDates({
  lastSale,
  loadedAt,
}: {
  lastSale: string | null;
  loadedAt: string | null;
}) {
  return (
    <>
      <dl className="home-dates">
        <dt>Newest sale loaded</dt>
        <dd>{lastSale === null ? '–' : fullDay(lastSale)}</dd>
        <dt>Sale notices loaded</dt>
        <dd>{loadedAt === null ? '–' : fullDay(albertaDay(loadedAt))}</dd>
      </dl>
      <span className="home-review">Under review</span>
    </>
  );
}
