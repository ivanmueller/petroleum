import { albertaDay, fullDay } from './model';

export interface Dates {
  lastSale: string | null;
  loadedAt: string | null;
  /** The newest day both of the regulator's daily lists reach. */
  activity: string | null;
  /** The date of the regulator's list of facilities. */
  sites: string | null;
}

/**
 * Each source's own date (`AGENTS.md`, rule 4): the newest sale loaded and its load, and the lists. Under
 * review until the land section's audit is signed off (the contract, section 1).
 */
export function DataDates({
  lastSale,
  loadedAt,
  activity,
  sites,
  review = true,
}: Dates & { /** False where the tag stands beside it already. */ review?: boolean }) {
  return (
    <div className="home-dates">
      <dl>
        <dt>Newest sale</dt>
        <dd>{lastSale === null ? '–' : fullDay(lastSale)}</dd>
        <dt>Loaded</dt>
        <dd>{loadedAt === null ? '–' : fullDay(albertaDay(loadedAt))}</dd>
        <dt>Licences, rigs</dt>
        <dd>{activity === null ? '–' : fullDay(activity)}</dd>
        <dt>Oil, gas sites</dt>
        <dd>{sites === null ? '–' : fullDay(sites)}</dd>
      </dl>
      {review && <span className="home-tag home-tag-review">Under review</span>}
    </div>
  );
}
