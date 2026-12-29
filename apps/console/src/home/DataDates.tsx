import { albertaDay, fullDay } from './model';

/**
 * Each source's own date (`AGENTS.md`, rule 4): the newest sale loaded and its load, and the lists. Under
 * review until the land section's audit is signed off (the contract, section 1).
 */
export function DataDates({
  lastSale,
  loadedAt,
  activity,
}: {
  lastSale: string | null;
  loadedAt: string | null;
  /** The newest day both of the regulator's daily lists reach. */
  activity: string | null;
}) {
  return (
    <>
      <dl className="home-dates">
        <dt>Newest sale loaded</dt>
        <dd>{lastSale === null ? '–' : fullDay(lastSale)}</dd>
        <dt>Sale notices loaded</dt>
        <dd>{loadedAt === null ? '–' : fullDay(albertaDay(loadedAt))}</dd>
        <dt>Licences, rigs to</dt>
        <dd>{activity === null ? '–' : fullDay(activity)}</dd>
      </dl>
      <span className="home-review">Under review</span>
    </>
  );
}
