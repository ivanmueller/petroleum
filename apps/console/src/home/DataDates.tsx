import { albertaDay, fullDay } from './model';

/** What only a parcel's own page reads (F-550-3). */
export interface ParcelDates {
  /** The date of each list of wells loaded. */
  wells: readonly string[];
  /** The last month of production loaded. */
  production: string | null;
  /** The list its sites are from, which may be newer than the home page's; null while none is read. */
  sites: { fileDate: string | null } | null;
  /** What Rights and geology reads (F-552-2): each its own date, null while it is not read. */
  zones: string | null;
  held: string | null;
  rock: string | null;
  /** The daily lists Wells reads, which may be newer than the home page's; null while not read. */
  lists: { latest: string | null } | null;
  /** The last month of the oil price (F-552-6). */
  price: string | null;
}

export interface Dates {
  /** Null while no parcel's page is open. */
  parcel: ParcelDates | null;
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
export function DataDates({ lastSale, loadedAt, activity, sites, parcel }: Dates) {
  const daily = parcel?.lists ? parcel.lists.latest : activity;
  const listed = parcel?.sites ? parcel.sites.fileDate : sites;
  return (
    <div className="home-dates">
      <dl>
        <dt>Newest sale</dt>
        <dd>{lastSale === null ? '–' : fullDay(lastSale)}</dd>
        <dt>Loaded</dt>
        <dd>{loadedAt === null ? '–' : fullDay(albertaDay(loadedAt))}</dd>
        <dt>Licences, rigs</dt>
        <dd>{daily === null ? '–' : fullDay(daily)}</dd>
        <dt>Oil, gas sites</dt>
        <dd>{listed === null ? '–' : fullDay(listed)}</dd>
        {parcel && (
          <>
            <dt>Wells</dt>
            <dd>{parcel.wells.length === 0 ? '–' : parcel.wells.join(', ')}</dd>
            <dt>Production</dt>
            <dd>{parcel.production === null ? '–' : `To ${parcel.production}`}</dd>
            <dt>Zones, depths</dt>
            <dd>{parcel.zones === null ? '–' : fullDay(parcel.zones)}</dd>
            <dt>Rights held</dt>
            <dd>{parcel.held === null ? '–' : `Loaded ${fullDay(parcel.held)}`}</dd>
            <dt>Rock samples</dt>
            <dd>{parcel.rock === null ? '–' : fullDay(parcel.rock)}</dd>
            <dt>Oil price</dt>
            <dd>{parcel.price ?? '–'}</dd>
          </>
        )}
      </dl>
      <p>
        The sales cover the area loaded, not the whole province. Licences and rigs are from
        preliminary daily lists.
      </p>
    </div>
  );
}
