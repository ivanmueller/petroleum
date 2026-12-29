// What stands at the right of a parcel's page (F-550-3): its wells, its past sales, what changed and
// the producing sites, each within 10 km of its middle. A row picked is shown on the page's map.

import { useMemo, useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Mark } from '../home/Changes';
import { count, fullDay, hectares, shortDay } from '../home/model';
import { companyName } from '../home/names';
import { changesNear, daysBefore, dollars, NEAR_KM, PAST_YEARS } from '../home/nearby';
import { CutWarning, Head, Waiting } from '../home/sections';
import type { Surroundings } from '../home/useNearby';
import {
  GATHERS,
  latestRate,
  PRODUCTS,
  soldNear,
  startOf,
  TYPE_NAMES,
  type NearWell,
} from './around';
import { showChange, showSite, showSold, showWell, wellId, type Shown } from './shown';
import { WELLS_ASKED, type SitesState, type WellsState } from './useAround';

/** How many rows each list shows until all are asked for. */
const FEW_WELLS = 6;
const FEW = 5;
const CHANGED_DAYS = 30;
const NEARBY = `within ${String(NEAR_KM)} km`;

const MONTH = new Intl.DateTimeFormat('en-CA', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
/** '2026-11' as 'Nov 2026'. */
export function monthName(month: string) {
  const parts = MONTH.formatToParts(new Date(`${month}-01T00:00:00Z`));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('month').replace('.', '').slice(0, 3)} ${part('year')}`;
}

type OnShow = (thing: Shown) => void;

/** A row whose thing the map shows; its name is the button, and a press anywhere on it does the same. */
function Row({
  thing,
  title,
  shown,
  onShow,
  children,
}: {
  thing: Shown;
  title?: string | undefined;
  shown: string | null;
  onShow: OnShow;
  children: ReactNode;
}) {
  const on = thing.id === shown;
  return (
    <tr
      className={on ? 'picked' : undefined}
      onClick={() => {
        onShow(thing);
      }}
    >
      <th scope="row">
        {/* Its press goes up to the row. */}
        <button type="button" className="parcel-link" title={title} aria-pressed={on}>
          {thing.name}
        </button>
      </th>
      {children}
    </tr>
  );
}

function ViewAll({ of, onAll }: { of: string; onAll: () => void }) {
  return (
    <button type="button" className="link" aria-label={`View all the ${of}`} onClick={onAll}>
      View all
    </button>
  );
}

function All({ all, onAll }: { all: boolean; onAll: (all: boolean) => void }) {
  return (
    <button
      type="button"
      className="link"
      aria-expanded={all}
      onClick={() => {
        onAll(!all);
      }}
    >
      {all ? 'Show fewer' : 'View all'}
    </button>
  );
}

/** What the wells loaded are, so that none found is never read as none there. */
function loadedText({
  plays,
  rectangle,
}: {
  plays: ReadonlyMap<string, string>;
  rectangle: boolean;
}) {
  const names = [...plays.values()];
  if (rectangle) names.push('one other area');
  return names.length === 0
    ? 'No wells have been loaded yet.'
    : `Only wells of the ${names.join(', the ').replace('the one other', 'one other')} are loaded: others may be here.`;
}

export function Wells({
  state,
  shown,
  onShow,
  onAll,
  onRetry,
}: {
  state: WellsState;
  shown: string | null;
  onShow: OnShow;
  /** Opens the tab that lists them all; null in that tab. */
  onAll: (() => void) | null;
  onRetry: () => void;
}) {
  if (state.phase !== 'ready')
    return (
      <section aria-label="Wells nearby">
        <Head title="Wells nearby" />
        <Waiting phase={state.phase} onRetry={onRetry} />
      </section>
    );
  const { wells, production, failed, answer } = state;
  const asked = wells.slice(0, WELLS_ASKED);
  const few = asked.slice(0, FEW_WELLS);
  const own = asked.find((w) => wellId(w.uwi) === shown);
  // One picked in the whole list, past the first rows, is shown too.
  const rows = onAll === null ? asked : own && !few.includes(own) ? [...few, own] : few;
  const rate = (w: NearWell) => {
    if (production === null) return '…';
    const months = production.get(w.uwi);
    if (!months) return '– not loaded';
    const latest = w.type === null ? null : latestRate(months, w.type);
    if (!latest || w.type === null) return '– not known';
    if (!latest.current) return `– last ${monthName(latest.month)}`;
    const text = latest.rate.toLocaleString('en-CA', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return <span title={monthName(latest.month)}>{`${text} ${PRODUCTS[w.type].unit}`}</span>;
  };
  const started = (w: NearWell) => {
    const months = production?.get(w.uwi);
    const start = months && startOf(w, months);
    if (!start) return production === null ? '…' : '–';
    return start.first ? monthName(start.month) : `By ${monthName(start.month)}`;
  };
  return (
    <section aria-label="Wells nearby">
      <div className="home-head">
        <h2>
          Wells nearby{' '}
          <span className="parcel-note">
            {wells.length === 0
              ? null
              : wells.length > asked.length
                ? `the closest ${String(asked.length)} of ${String(wells.length)} ${NEARBY}`
                : `${String(wells.length)} ${NEARBY}`}
          </span>
        </h2>
        {onAll && asked.length > few.length && <ViewAll of="wells" onAll={onAll} />}
      </div>
      {answer.truncated && <p className="home-warning">Not every well could be listed.</p>}
      {failed > 0 && (
        <p className="home-warning" role="alert">
          The production of {count(failed, 'well')} could not be loaded.{' '}
          <button type="button" className="link" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      {wells.length === 0 ? (
        <p className="home-empty">
          No producing well is loaded {NEARBY}. {loadedText(answer)}
        </p>
      ) : (
        <>
          <div className="data-table parcel-table">
            <table>
              <thead>
                <tr>
                  <th scope="col" data-column="well">
                    Well
                  </th>
                  <th scope="col">Company</th>
                  <th scope="col" data-column="type">
                    Type
                  </th>
                  <th scope="col">Zone</th>
                  <th scope="col" className="number" data-column="started">
                    Started
                  </th>
                  <th scope="col" className="number" data-column="rate">
                    Latest rate
                  </th>
                  <th scope="col" className="number" data-column="away">
                    Away
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => (
                  <Row key={w.uwi} thing={showWell(w)} title={w.uwi} shown={shown} onShow={onShow}>
                    <td title={w.company ?? undefined}>{w.company ?? '– not given'}</td>
                    <td>
                      <i className={`parcel-dot parcel-key-${w.type ?? 'other'}`} />
                      {w.type === null ? 'Other' : TYPE_NAMES[w.type]}
                    </td>
                    <td title={w.zone ?? undefined}>{w.zone ?? '– not given'}</td>
                    <td className="number" data-column="started">
                      {started(w)}
                    </td>
                    <td className="number home-strong">{rate(w)}</td>
                    <td className="number">{w.km.toFixed(1)} km</td>
                  </Row>
                ))}
              </tbody>
            </table>
          </div>
          <p className="parcel-note parcel-under">{loadedText(answer)}</p>
        </>
      )}
    </section>
  );
}

export function Sold({
  parcel,
  near,
  shown,
  onShow,
  onRetry,
}: {
  parcel: SaleParcel;
  near: Surroundings;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const sold = useMemo(
    () => (near.phase === 'ready' ? soldNear(parcel, near.past) : []),
    [parcel, near],
  );
  return (
    <section aria-label="Sold nearby">
      <div className="home-head">
        <h2>
          Sold nearby{' '}
          <span className="parcel-note">
            last {PAST_YEARS} years, {NEARBY}
          </span>
        </h2>
        {sold.length > FEW && <All all={all} onAll={setAll} />}
      </div>
      {near.phase !== 'ready' ? (
        <Waiting phase={near.phase} onRetry={onRetry} />
      ) : (
        <>
          {near.cut && <CutWarning />}
          {sold.length === 0 ? (
            <p className="home-empty">No parcel sold {NEARBY} in the sales loaded.</p>
          ) : (
            <div className="data-table parcel-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Parcel</th>
                    <th scope="col" data-column="day">
                      Sold
                    </th>
                    <th scope="col" data-column="buyer">
                      Buyer
                    </th>
                    <th scope="col" className="number">
                      Hectares
                    </th>
                    <th scope="col" className="number">
                      C$/ha
                    </th>
                    <th scope="col" className="number" data-column="away">
                      Away
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(all ? sold : sold.slice(0, FEW)).map(({ sold: p, km }) => (
                    <Row key={p.id} thing={showSold(p, km)} shown={shown} onShow={onShow}>
                      <td>{fullDay(p.saleDate)}</td>
                      <td title={p.buyers ?? undefined}>
                        {p.buyers === null ? '– not given' : companyName(p.buyers)}
                      </td>
                      <td className="number">
                        {p.hectares === null ? '– not given' : hectares(p.hectares)}
                      </td>
                      <td className="number home-strong">
                        {p.dollarsPerHectare === null
                          ? '– not given'
                          : dollars(Number(p.dollarsPerHectare))}
                      </td>
                      <td className="number">{km.toFixed(1)} km</td>
                    </Row>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function Changed({
  parcel,
  near,
  today,
  shown,
  onShow,
  onAll,
  onRetry,
}: {
  parcel: SaleParcel;
  near: Surroundings;
  today: string;
  shown: string | null;
  onShow: OnShow;
  /** Opens the tab that lists them all; null in that tab. */
  onAll: (() => void) | null;
  onRetry: () => void;
}) {
  const since = daysBefore(today, CHANGED_DAYS);
  const changes = useMemo(
    () =>
      near.phase === 'ready'
        ? changesNear(
            [parcel],
            near.past.filter((p) => p.id !== parcel.id),
            near.activity,
            since,
          )
        : [],
    [parcel, near, since],
  );
  return (
    <section aria-label="What changed">
      <div className="home-head">
        <h2>
          What changed <span className="parcel-note">since {shortDay(since)}</span>
        </h2>
        {onAll && changes.length > FEW && <ViewAll of="changes" onAll={onAll} />}
      </div>
      {near.phase !== 'ready' ? (
        <Waiting phase={near.phase} onRetry={onRetry} />
      ) : (
        <>
          {near.cut && <CutWarning />}
          {changes.length === 0 && (
            <p className="home-empty">
              Nothing {near.cut ? 'in the list ' : ''}
              {NEARBY}.
            </p>
          )}
          <ul className="home-changes">
            {(onAll === null ? changes : changes.slice(0, FEW)).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="home-change"
                  title={c.detail}
                  aria-pressed={showChange(c, near.past).id === shown}
                  onClick={() => {
                    onShow(showChange(c, near.past));
                  }}
                >
                  <Mark kind={c.kind} />
                  <span className="home-change-text">
                    <span className="home-strong">{c.name}</span>{' '}
                    <span className="home-change-what">{c.what}</span>
                  </span>
                  <span className="quiet home-change-day">{shortDay(c.day)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The active batteries, where wells' production is gathered: Stripe's plain table. */
export function Sites({
  state,
  shown,
  onShow,
  onRetry,
}: {
  state: SitesState;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const found = state.phase === 'ready' ? state.found : null;
  const near = found?.near ?? [];
  return (
    <section aria-label="Producing sites nearby">
      <div className="home-head">
        <h2>
          Producing sites nearby{' '}
          <span className="parcel-note">
            {near.length > 0 && `${String(near.length)} ${NEARBY}`}
          </span>
        </h2>
        {near.length > FEW && <All all={all} onAll={setAll} />}
      </div>
      {state.phase !== 'ready' ? (
        <Waiting phase={state.phase} onRetry={onRetry} />
      ) : (
        <>
          {found?.whole === false && (
            <p className="home-warning">
              The list of sites loaded does not reach all of the {NEAR_KM} km: others may be here.
            </p>
          )}
          {near.length === 0 ? (
            <p className="home-empty">
              {found === null
                ? 'No list of sites has been loaded.'
                : `No producing site ${NEARBY} in the list loaded.`}
            </p>
          ) : (
            <div className="data-table parcel-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Site</th>
                    <th scope="col">Company</th>
                    <th scope="col" data-column="gathers">
                      Gathers
                    </th>
                    <th scope="col" className="number" data-column="away">
                      Away
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(all ? near : near.slice(0, FEW)).map(({ site, km }) => (
                    <Row
                      key={site.id}
                      thing={showSite(site, km)}
                      title={site.name ?? undefined}
                      shown={shown}
                      onShow={onShow}
                    >
                      <td title={site.operator ?? undefined}>
                        {site.operator === null ? '– not given' : companyName(site.operator)}
                      </td>
                      <td>{GATHERS[site.gathers]}</td>
                      <td className="number">{km.toFixed(1)} km</td>
                    </Row>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
