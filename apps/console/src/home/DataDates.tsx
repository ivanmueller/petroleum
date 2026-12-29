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
 * Each source's own date (`AGENTS.md`, rule 4): the newest sale loaded and its load, and the lists,
 * in the menu, whose row says that they are under review.
 */
export function DataDates({ lastSale, loadedAt, activity, sites }: Dates) {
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
      <p>
        The sales cover the area loaded, not the whole province. Licences and rigs are from
        preliminary daily lists.
      </p>
    </div>
  );
}
