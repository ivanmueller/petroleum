import type { ReactNode } from 'react';

import { Info } from './Info';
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
    </div>
  );
}

const day = (date: string | null) => (date === null ? '–' : fullDay(date));

/**
 * The dates of a table's data, in its title's row (F-547), and what is to be known about it. Under
 * review until the land section's audit is signed off (the contract, section 1): said here while the
 * menu, which says it, is closed.
 */
export function DatesLine({
  dates,
  lists,
}: {
  dates: Dates;
  /** Whether the regulator's lists are in it. */ lists: boolean;
}): ReactNode {
  return (
    <span className="quiet home-dates-line">
      <span>Sales loaded {day(dates.loadedAt === null ? null : albertaDay(dates.loadedAt))}</span>
      {lists && <span>Licences, rigs {day(dates.activity)}</span>}
      {lists && <span>Oil, gas sites {day(dates.sites)}</span>}
      <span className="home-tag home-tag-review">Under review</span>
      <Info label="About the data">
        The sales, their parcels and past prices are read from Alberta Energy and Minerals’ public
        offering notices and results. They cover the area loaded, not the whole province. Shapes are
        placed on the township grid from each parcel’s land, so an edge can be a few metres off. A
        sale posted after the last load is not here yet. Licences and rigs are from the Alberta
        Energy Regulator’s daily lists, which are preliminary; one whose place is not known is not
        counted. Oil and gas sites are the active batteries in the regulator’s list of facilities:
        places where wells’ production is gathered, not a count of wells. Under review: our own
        check of this data against its sources is not finished.
      </Info>
    </span>
  );
}
