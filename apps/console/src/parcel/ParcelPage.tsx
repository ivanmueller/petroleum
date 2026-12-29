import { useCallback, useMemo, useState, type ReactNode } from 'react';

import type { AskAround } from '../api/around';
import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { Mark } from '../home/Changes';
import { HOME_PATHS } from '../home/icons';
import {
  albertaDay,
  count,
  fullDay,
  hectares,
  isSold,
  named,
  regionName,
  regionOf,
  shortDay,
} from '../home/model';
import { areaText, companyName, zoneText } from '../home/names';
import {
  changesNear,
  daysBefore,
  dollars,
  kilometres,
  middleOf,
  NEAR_KM,
  PAST_YEARS,
  perHectare,
  type Point,
} from '../home/nearby';
import { CutWarning, Head, Waiting } from '../home/sections';
import type { Surroundings } from '../home/useNearby';
import {
  latestRate,
  PRODUCTS,
  sharesOf,
  shortUwi,
  soldNear,
  startOf,
  TYPE_NAMES,
  type NearWell,
} from './around';
import { ParcelMap } from './ParcelMap';
import { RateChart, RateChartWaiting } from './RateChart';
import { useAround, WELLS_ASKED, type WellsState } from './useAround';

/** How many rows each list shows until all are asked for. */
const FEW_WELLS = 6;
const FEW = 5;
const CHANGED_DAYS = 30;
const NO_WELLS: readonly NearWell[] = [];
const NEARBY = `within ${String(NEAR_KM)} km`;

const MONTH = new Intl.DateTimeFormat('en-CA', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
/** '2026-11' as 'Nov 2026'. */
function monthName(month: string) {
  const parts = MONTH.formatToParts(new Date(`${month}-01T00:00:00Z`));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('month').replace('.', '').slice(0, 3)} ${part('year')}`;
}

function Property({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
  );
}

function All({ all, onAll }: { all: boolean; onAll: (all: boolean) => void }) {
  return (
    <button
      type="button"
      className="home-link"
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

function Wells({
  state,
  picked,
  onPick,
  onRetry,
}: {
  state: WellsState;
  picked: string | null;
  onPick: (uwi: string) => void;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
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
  const own = asked.find((w) => w.uwi === picked);
  // One picked on the map past the first rows is shown too.
  const rows = all ? asked : own && !few.includes(own) ? [...few, own] : few;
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
                ? `the closest ${String(asked.length)} of ${String(wells.length)} producing ${NEARBY}`
                : `${String(wells.length)} producing ${NEARBY}, the closest first`}
          </span>
        </h2>
        {asked.length > few.length && <All all={all} onAll={setAll} />}
      </div>
      {answer.truncated && <p className="home-warning">Not every well could be listed.</p>}
      {failed > 0 && (
        <p className="home-warning" role="alert">
          The production of {count(failed, 'well')} could not be loaded.{' '}
          <button type="button" className="home-link" onClick={onRetry}>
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
          <div className="home-table parcel-table">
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
                  <th scope="col" className="home-number" data-column="started">
                    Started
                  </th>
                  <th scope="col" className="home-number" data-column="rate">
                    Latest rate
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => (
                  <tr key={w.uwi} className={w.uwi === picked ? 'home-picked' : undefined}>
                    <th scope="row">
                      <button
                        type="button"
                        className="parcel-link"
                        title={w.uwi}
                        aria-pressed={w.uwi === picked}
                        onClick={() => {
                          onPick(w.uwi);
                        }}
                      >
                        {shortUwi(w.uwi)}
                      </button>
                    </th>
                    <td title={w.company ?? undefined}>{w.company ?? '– not given'}</td>
                    <td>
                      <i className={`parcel-dot parcel-key-${w.type ?? 'other'}`} />
                      {w.type === null ? 'Other' : TYPE_NAMES[w.type]}
                    </td>
                    <td title={w.zone ?? undefined}>{w.zone ?? '– not given'}</td>
                    <td className="home-number">{started(w)}</td>
                    <td className="home-number home-strong">{rate(w)}</td>
                  </tr>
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

function Sold({
  parcel,
  near,
  onRetry,
}: {
  parcel: SaleParcel;
  near: Surroundings;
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
            <div className="home-table parcel-table">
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
                    <th scope="col" className="home-number">
                      Hectares
                    </th>
                    <th scope="col" className="home-number">
                      C$/ha
                    </th>
                    <th scope="col" className="home-number" data-column="away">
                      Away
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(all ? sold : sold.slice(0, FEW)).map(({ sold: p, km }) => (
                    <tr key={p.id}>
                      <th scope="row">{p.contractNo}</th>
                      <td>{fullDay(p.saleDate)}</td>
                      <td title={p.buyers ?? undefined}>
                        {p.buyers === null ? '– not given' : companyName(p.buyers)}
                      </td>
                      <td className="home-number">
                        {p.hectares === null ? '– not given' : hectares(p.hectares)}
                      </td>
                      <td className="home-number home-strong">
                        {p.dollarsPerHectare === null
                          ? '– not given'
                          : dollars(Number(p.dollarsPerHectare))}
                      </td>
                      <td className="home-number">{km.toFixed(1)} km</td>
                    </tr>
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

function Changed({
  parcel,
  near,
  today,
  onRetry,
}: {
  parcel: SaleParcel;
  near: Surroundings;
  today: string;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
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
        {changes.length > FEW && <All all={all} onAll={setAll} />}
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
            {(all ? changes : changes.slice(0, FEW)).map((c) => (
              <li key={c.id} className="home-change parcel-change" title={c.detail}>
                <Mark kind={c.kind} />
                <span className="home-change-text">
                  <span className="home-strong">{c.name}</span>{' '}
                  <span className="home-change-what">{c.what}</span>
                </span>
                <span className="quiet home-change-day">{shortDay(c.day)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const SHARES = [
  { name: 'Companies', of: (w: NearWell) => w.company },
  { name: 'Zones', of: (w: NearWell) => w.zone },
  { name: 'Types', of: (w: NearWell) => (w.type === null ? 'Other' : TYPE_NAMES[w.type]) },
] as const;

/** Whose the producing wells nearby are, and what: Linear's switch over its shares. */
function Shares({ wells }: { wells: readonly NearWell[] }) {
  const [on, setOn] = useState<(typeof SHARES)[number]>(SHARES[0]);
  return (
    <section aria-label="Who and what is nearby">
      <Head title="Who and what is nearby" />
      <div className="parcel-switch parcel-switch-wide" role="group" aria-label="Count wells by">
        {SHARES.map((s) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={s === on}
            onClick={() => {
              setOn(s);
            }}
          >
            {s.name}
          </button>
        ))}
      </div>
      <ul className="parcel-shares">
        {sharesOf(wells.map(on.of), FEW + 1).map((s) => (
          <li key={s.name}>
            <span title={s.name}>{s.name}</span>
            <span className="home-bar" aria-hidden="true">
              <span style={{ width: `${String((100 * s.wells) / wells.length)}%` }} />
            </span>
            <span className="quiet">
              {s.wells} of {wells.length}
              <span className="home-hidden"> wells</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One parcel's own page (F-550; the board "E2" of the parcel page's canvas): what it is at the top,
 * then its wells, its past sales, what changed and who is there, each within 10 km of its middle.
 */
export function ParcelPage({
  parcel,
  notice,
  loadedAt,
  near,
  ask,
  today,
  token,
  onRetry,
}: {
  parcel: SaleParcel;
  /** Its sale's notice on the department's site, or null. */
  notice: string | null;
  /** When the sale notices were loaded. */
  loadedAt: string | null;
  near: Surroundings;
  ask: AskAround;
  today: string;
  token: string | null;
  onRetry: () => void;
}) {
  const middle = useMemo(() => middleOf(parcel), [parcel]);
  const around = useAround(ask, middle?.[0] ?? null, middle?.[1] ?? null);
  const [picked, setPicked] = useState<string | null>(null);
  const [wording, setWording] = useState(false);
  const pick = useCallback((uwi: string) => {
    setPicked((before) => (before === uwi ? null : uwi));
  }, []);
  const ready = around.wells.phase === 'ready' ? around.wells : null;
  const wells = ready?.wells ?? NO_WELLS;
  const licences = useMemo(() => {
    const places = new Map<string, Point>();
    if (middle && near.phase === 'ready')
      for (const l of near.activity.licences)
        if (kilometres(middle, l.at) <= NEAR_KM) places.set(l.licenceNumber, l.at);
    return [...places.values()];
  }, [middle, near]);

  const rights = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const area = areaText(parcel.land);
  const sold = isSold(parcel);
  const wellDays = ready ? [...ready.answer.dates.values()] : [];
  const lastMonth = [...(ready?.production?.values() ?? [])]
    .flatMap((a) => a.source.lastMonth ?? [])
    .sort()
    .at(-1);
  const dates = [
    loadedAt !== null && `Sale notices loaded ${fullDay(albertaDay(loadedAt))}`,
    near.phase === 'ready' &&
      near.activity.latest !== null &&
      `Licences and rigs to ${fullDay(near.activity.latest)}, from preliminary daily lists`,
    ...[...new Set(wellDays)].map((d) => `Wells ${d === null ? 'undated' : fullDay(d)}`),
    lastMonth !== undefined && `Production to ${monthName(lastMonth)}`,
    around.pipes.phase === 'ready' &&
      `Pipelines ${around.pipes.fileDate === null ? 'undated' : fullDay(around.pipes.fileDate)}`,
  ].filter((d) => typeof d === 'string');

  return (
    <article className="parcel" aria-label={`Parcel ${parcel.contractNo}`}>
      <nav className="parcel-crumb" aria-label="Breadcrumb">
        <a className="home-link" href="#home">
          {parcel.status === null ? 'Rankings' : 'Results'}
        </a>
        <Icon d="M6 3.5 10.5 8 6 12.5" size={12} />
        <span aria-current="page">{parcel.contractNo}</span>
      </nav>
      <div className="parcel-columns">
        <div className="parcel-main">
          <div className="parcel-top">
            <div className="parcel-name">
              <h1 className="home-title">Parcel {parcel.contractNo}</h1>
              <span className={`home-tag${parcel.status === null || sold ? ' parcel-good' : ''}`}>
                {parcel.status === null
                  ? parcel.saleDate >= today
                    ? 'On offer'
                    : 'No result yet'
                  : sold
                    ? 'Sold'
                    : named(parcel.status)}
              </span>
            </div>
            <p className="quiet">
              {area === null
                ? regionName(regionOf(parcel))
                : `${area}, ${regionName(regionOf(parcel))}`}
            </p>
            <dl className="parcel-properties">
              <Property name="Properties">
                <span>
                  <Icon d={HOME_PATHS.coming} size={14} />
                  Sale {fullDay(parcel.saleDate)}
                </span>
                <span>
                  <Icon d={HOME_PATHS.land} size={14} />
                  {parcel.hectares === null ? 'Size not given' : `${hectares(parcel.hectares)} ha`}
                </span>
                {parcel.contractType !== null && (
                  <span>
                    <Icon d="M3.5 2h6l3 3v9h-9zM9.5 2v3h3" size={14} />
                    {named(parcel.contractType)}
                  </span>
                )}
              </Property>
              {parcel.status !== null && (
                <Property name="Result">
                  <span>
                    {parcel.dollarsPerHectare === null
                      ? '– no price'
                      : perHectare(Number(parcel.dollarsPerHectare))}
                  </span>
                  {parcel.bonus !== null && <span>C${dollars(Number(parcel.bonus))} paid</span>}
                  {parcel.buyers !== null && <span>{companyName(parcel.buyers)}</span>}
                </Property>
              )}
              <Property name="Rights">
                <span>
                  <Icon d="M8 2v9M4.5 7.5 8 11l3.5-3.5M3 14h10" size={14} />
                  {parcel.zone === null
                    ? rights.length === 0
                      ? '– not given'
                      : 'By tract'
                    : zoneText(parcel.zone)}
                </span>
                <button
                  type="button"
                  className="home-link"
                  aria-expanded={wording}
                  onClick={() => {
                    setWording(!wording);
                  }}
                >
                  {wording ? 'Hide the wording' : 'Full wording'}
                </button>
              </Property>
              {wording && (
                <Property name="As published">
                  <span className="parcel-wording">
                    {rights.map((text, i) => (
                      <span key={`${String(i)}:${text}`}>{text}</span>
                    ))}
                    <span>Land: {parcel.land}</span>
                  </span>
                </Property>
              )}
              <Property name="Restrictions">
                <span>
                  {parcel.restrictions !== null && (
                    <Icon d="M8 2.5 14 13.5H2zM8 6.5v3.5M8 11.8h.01" size={14} />
                  )}
                  {parcel.restrictions ?? 'None listed'}
                </span>
              </Property>
              {parcel.reversionZones !== null && (
                <Property name="Reversion">
                  <span title="Deeper rights reversion">{parcel.reversionZones}</span>
                </Property>
              )}
              <Property name="Resources">
                {notice !== null && (
                  <a className="home-link" href={notice} target="_blank" rel="noreferrer">
                    Sale notice (PDF)
                  </a>
                )}
                <a className="home-link" href="#map">
                  Open the map
                </a>
              </Property>
            </dl>
          </div>
          <div className="parcel-records">
            {ready?.production === null && wells.length > 0 && <RateChartWaiting />}
            {ready?.production && (
              <RateChart wells={ready.wells} production={ready.production} picked={picked} />
            )}
            {middle ? (
              <Wells state={around.wells} picked={picked} onPick={pick} onRetry={around.retry} />
            ) : (
              <p className="home-warning">
                This parcel has no shape, so nothing near it can be found.
              </p>
            )}
            <Sold parcel={parcel} near={near} onRetry={onRetry} />
          </div>
        </div>
        <div className="parcel-side">
          {middle && (
            <ParcelMap
              token={token}
              parcel={parcel}
              at={middle}
              wells={wells}
              licences={licences}
              pipes={around.pipes}
              picked={picked}
              onPick={pick}
            />
          )}
          <div className="parcel-records">
            <Changed parcel={parcel} near={near} today={today} onRetry={onRetry} />
            {wells.length > 0 && <Shares wells={wells} />}
          </div>
        </div>
      </div>
      <p className="parcel-dates">
        {dates.map((d) => `${d}. `).join('')}
        <span className="home-tag home-tag-review">Under review</span>
      </p>
    </article>
  );
}
