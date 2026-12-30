import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { AskAround } from '../api/around';
import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import type { ParcelDates } from '../home/DataDates';
import { CHANGE_KINDS, HOME_PATHS } from '../home/icons';
import { fullDay, hectares, isSold, named, regionName, regionOf } from '../home/model';
import { areaText, companyName, zoneText } from '../home/names';
import { dollars, middleOf, perHectare } from '../home/nearby';
import { Fold } from '../home/SavedViews';
import { Head } from '../home/sections';
import type { Surroundings } from '../home/useNearby';
import { sharesOf, TYPE_NAMES, type NearWell } from './around';
import { Changed, monthName, Sites, Sold, Wells } from './Nearby';
import { ParcelMap } from './ParcelMap';
import { RateChart, RateChartWaiting } from './RateChart';
import type { Shown } from './shown';
import { useAround } from './useAround';

const NO_WELLS: readonly NearWell[] = [];
const SHARES_SHOWN = 6;
const TABS = ['Overview', 'Wells', 'Activity'] as const;
type Tab = (typeof TABS)[number];
const RIGHTS = 'PETROLEUM AND NATURAL GAS ';

function Property({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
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
      <div className="switcher switcher-wide" role="group" aria-label="Count wells by">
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
        {sharesOf(wells.map(on.of), SHARES_SHOWN).map((s) => (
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

/** What the notice says of the parcel: Stripe's Details, which folds. */
function Details({ parcel }: { parcel: SaleParcel }) {
  const [open, setOpen] = useState(true);
  const [wording, setWording] = useState(false);
  const rights = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const depths = parcel.zone === null ? null : zoneText(parcel.zone);
  const area = areaText(parcel.land);
  return (
    <section aria-label="Details">
      <h2 className="parcel-fold">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <Fold open={open} />
          Details
        </button>
      </h2>
      {open && (
        <dl className="parcel-properties">
          <Property name="Sale">{fullDay(parcel.saleDate)}</Property>
          {parcel.status !== null && (
            <>
              <Property name="Price">
                {parcel.dollarsPerHectare === null
                  ? '– no price'
                  : perHectare(Number(parcel.dollarsPerHectare))}
              </Property>
              {parcel.bonus !== null && (
                <Property name="Paid">C${dollars(Number(parcel.bonus))}</Property>
              )}
              {parcel.buyers !== null && (
                <Property name="Buyer">{companyName(parcel.buyers)}</Property>
              )}
            </>
          )}
          <Property name="Size">
            {parcel.hectares === null ? '– not given' : `${hectares(parcel.hectares)} ha`}
          </Property>
          {parcel.contractType !== null && (
            <Property name="Type">{named(parcel.contractType)}</Property>
          )}
          <Property name="Region">{regionName(regionOf(parcel))}</Property>
          <Property name="Land">{area ?? parcel.land}</Property>
          <Property name="Rights">
            <span>
              {depths === null
                ? rights.length === 0
                  ? '– not given'
                  : 'By tract'
                : parcel.zone?.trim().startsWith(RIGHTS) && depths !== 'Varies'
                  ? 'Petroleum and natural gas'
                  : depths}
            </span>
            <button
              type="button"
              className="link"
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
          {depths !== null &&
            depths !== 'Varies' &&
            parcel.zone?.trim().startsWith(RIGHTS) === true && (
              <Property name="Depths">{depths}</Property>
            )}
          <Property name="Restrictions">{parcel.restrictions ?? 'None listed'}</Property>
          {parcel.reversionZones !== null && (
            <Property name="Reversion">
              <span title="Deeper rights reversion">{parcel.reversionZones}</span>
            </Property>
          )}
        </dl>
      )}
    </section>
  );
}

/**
 * One parcel's own page (F-550-3; the board "G2" of the parcel page's canvas): at the left what it is,
 * its map alone and who is near; at the right, in three tabs, its wells, its past sales, what changed
 * and the producing sites, each within 10 km of its middle. The map shows the one thing picked there.
 */
export function ParcelPage({
  parcel,
  notice,
  near,
  ask,
  today,
  token,
  saved,
  onSave,
  onDates,
  onRetry,
}: {
  parcel: SaleParcel;
  /** Its sale's notice on the department's site, or null. */
  notice: string | null;
  near: Surroundings;
  ask: AskAround;
  today: string;
  token: string | null;
  /** It is on My list. */
  saved: boolean;
  onSave: () => void;
  /** The dates of what only this page reads, for the menu's Data dates; null once it is left. */
  onDates: (dates: ParcelDates | null) => void;
  onRetry: () => void;
}) {
  const middle = useMemo(() => middleOf(parcel), [parcel]);
  const around = useAround(ask, middle?.[0] ?? null, middle?.[1] ?? null);
  const [tab, setTab] = useState<Tab>('Overview');
  const [shown, setShown] = useState<Shown | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const show = useCallback((thing: Shown) => {
    setShown((before) => (before?.id === thing.id ? null : thing));
  }, []);
  // In one column the map is above the tables, out of sight: it comes back to show what was picked.
  useEffect(() => {
    if (shown) map.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  /** Opens a tab from a link that goes with it: its own button takes the focus. */
  const openTab = (next: Tab) => {
    setTab(next);
    tabs.current?.querySelectorAll('button')[TABS.indexOf(next)]?.focus();
  };

  const ready = around.wells.phase === 'ready' ? around.wells : null;
  const wells = ready?.wells ?? NO_WELLS;
  const list = around.sites;
  useEffect(() => {
    const days = ready ? [...new Set(ready.answer.dates.values())] : [];
    const last = [...(ready?.production?.values() ?? [])]
      .flatMap((a) => a.source.lastMonth ?? [])
      .sort()
      .at(-1);
    onDates({
      wells: days.map((d) => (d === null ? 'undated' : fullDay(d))),
      production: last === undefined ? null : monthName(last),
      sites: list.phase === 'ready' && list.found ? { fileDate: list.fileDate } : null,
    });
  }, [ready, list, onDates]);
  useEffect(
    () => () => {
      onDates(null);
    },
    [onDates],
  );

  const sold = isSold(parcel);
  const shownId = shown?.id ?? null;
  const picking = { shown: shownId, onShow: show };
  const listed = (all: boolean) =>
    middle ? (
      <Wells
        state={around.wells}
        {...picking}
        onAll={
          all
            ? null
            : () => {
                openTab('Wells');
              }
        }
        onRetry={around.retry}
      />
    ) : (
      <p className="home-warning">This parcel has no shape, so nothing near it can be found.</p>
    );
  const sites = middle && <Sites state={around.sites} {...picking} onRetry={around.retry} />;
  const changed = (all: boolean) => (
    <Changed
      parcel={parcel}
      near={near}
      today={today}
      {...picking}
      onAll={
        all
          ? null
          : () => {
              openTab('Activity');
            }
      }
      onRetry={onRetry}
    />
  );

  return (
    <article className="parcel" aria-label={`Parcel ${parcel.contractNo}`}>
      <nav className="parcel-crumb" aria-label="Breadcrumb">
        <a className="link" href="#home">
          {parcel.status === null ? 'Rankings' : 'Results'}
        </a>
        <Icon d="M6 3.5 10.5 8 6 12.5" size={12} />
        <span aria-current="page">{parcel.contractNo}</span>
        {/* Said here only while the menu, which says it, is not in sight. */}
        <span className="tag tag-review home-review">Under review</span>
      </nav>
      <div className="parcel-columns">
        <div className="parcel-side">
          <div ref={map}>
            <div className="parcel-name">
              <h1 className="home-title">Parcel {parcel.contractNo}</h1>
              <span className={`tag${parcel.status === null || sold ? ' tag-good' : ''}`}>
                {parcel.status === null
                  ? parcel.saleDate >= today
                    ? 'On offer'
                    : 'No result yet'
                  : sold
                    ? 'Sold'
                    : named(parcel.status)}
              </span>
              {notice !== null && (
                <a
                  className="button button-small"
                  href={notice}
                  target="_blank"
                  rel="noreferrer"
                  title="The sale’s notice, a PDF"
                >
                  <Icon d={CHANGE_KINDS[1].icon} size={14} />
                  Sale notice
                </a>
              )}
            </div>
            {middle && (
              <ParcelMap
                token={token}
                parcel={parcel}
                shown={shown}
                onClear={() => {
                  setShown(null);
                }}
              />
            )}
          </div>
          <Details parcel={parcel} />
          {wells.length > 0 && <Shares wells={wells} />}
        </div>
        <div className="parcel-main">
          <div className="parcel-tabs">
            <div ref={tabs} className="line-tabs" role="group" aria-label="What to show">
              {TABS.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={name === tab}
                  onClick={() => {
                    setTab(name);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`button ${saved ? 'button-saved' : 'button-main'}`}
              aria-pressed={saved}
              title={saved ? 'Take it off My list' : 'Kept in this browser'}
              onClick={onSave}
            >
              <Icon d={HOME_PATHS.save} size={14} />
              {saved ? 'Saved to My list' : 'Save to My list'}
            </button>
          </div>
          {tab === 'Overview' && (
            <>
              {listed(false)}
              <Sold parcel={parcel} near={near} {...picking} onRetry={onRetry} />
              {changed(false)}
              {sites}
            </>
          )}
          {tab === 'Wells' && (
            <>
              {ready?.production === null && wells.length > 0 && <RateChartWaiting />}
              {ready?.production && (
                <RateChart wells={wells} production={ready.production} picked={shownId} />
              )}
              {listed(true)}
              {sites}
            </>
          )}
          {tab === 'Activity' && changed(true)}
        </div>
      </div>
    </article>
  );
}
