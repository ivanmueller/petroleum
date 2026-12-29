import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import { AREA_COLOURS } from '../styles/tokens';
import type { LayerEvent } from '../wells/mapLayer';
import { CHANGE_KINDS, HOME_PATHS } from './icons';
import { byRegion, NEAR_KM, PAST_YEARS, perHectare, type Change, type Ranked } from './nearby';
import {
  boundsOf,
  count,
  daysUntil,
  fullDay,
  hectares,
  named,
  regionName,
  regionOf,
  shortDay,
  type Region,
  type Sale,
} from './model';
import { PARCEL_DOTS, PARCEL_FILL, drawParcels } from './parcelLayer';

/** How many parcels the table shows before the section is opened. */
export const TOP = 6;
/** The closest the map goes by itself. */
const CLOSEST = 11;

export function regionColour(regions: readonly Region[], region: Region): string {
  const i = Math.max(0, regions.indexOf(region));
  return AREA_COLOURS[i % AREA_COLOURS.length] ?? AREA_COLOURS[0];
}

/** A box of the page: its title, a line beside it, and the button that opens it to the full page. */
function Box({
  title,
  note,
  expand,
  onClose,
  className,
  children,
}: {
  title: string;
  note: string;
  expand?: { name: string; open: boolean; onOpen: () => void };
  /** Puts back what the box stands in front of. */
  onClose?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const label = expand?.open ? 'Back to the page' : `Expand ${expand?.name ?? ''}`;
  return (
    <section className={`home-box ${className ?? ''}`} aria-label={title}>
      <div className="home-box-head">
        <h2>{title}</h2>
        <p className="quiet">{note}</p>
        {expand && (
          <button
            type="button"
            className="home-expand"
            aria-label={label}
            title={label}
            onClick={expand.onOpen}
          >
            <Icon d={expand.open ? HOME_PATHS.shut : HOME_PATHS.open} />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            className="home-expand"
            aria-label="Close the parcel"
            title="Close the parcel"
            onClick={onClose}
          >
            <Icon d={HOME_PATHS.close} />
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

export function Sales({
  sales,
  chosen,
  region,
  today,
  onChoose,
}: {
  sales: readonly Sale[];
  chosen: string;
  region: Region | null;
  today: string;
  onChoose: (day: string) => void;
}) {
  return (
    <div className="home-sale-cards">
      {sales.map((sale) => {
        const left = daysUntil(sale.day, today);
        const mine = sale.parcels.filter((p) => region === null || regionOf(p) === region);
        return (
          <button
            key={sale.day}
            type="button"
            aria-pressed={sale.day === chosen}
            onClick={() => {
              onChoose(sale.day);
            }}
          >
            <span className="quiet">Sale of {fullDay(sale.day)}</span>
            <span className="home-days">{left === 0 ? 'Today' : `${count(left, 'day')} left`}</span>
            <span>
              {count(mine.length, 'parcel')}
              {region !== null && ` in ${regionName(region)}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
  );
}

/** The picked parcel, as its sale's notice describes it. */
export function ParcelFacts({
  parcel,
  sale,
  onClose,
}: {
  parcel: SaleParcel;
  sale: Sale;
  onClose: () => void;
}) {
  const rights = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  return (
    <Box
      title={`Parcel ${parcel.contractNo}`}
      note={`In the ${shortDay(sale.day)} sale`}
      onClose={onClose}
    >
      {/* Its own box scrolls when a notice is long: the keyboard must reach it. */}
      <div className="home-facts" tabIndex={0} role="group" aria-label="The parcel's notice">
        <dl>
          <Fact name="Size">
            {parcel.hectares === null ? '– not given' : `${hectares(parcel.hectares)} ha`}
          </Fact>
          <Fact name="Type">
            {parcel.contractType === null ? '– not given' : named(parcel.contractType)}
          </Fact>
          <Fact name="Region">{regionName(regionOf(parcel))}</Fact>
          <Fact name="Rights">
            {rights.length === 0
              ? '– not given'
              : rights.map((text, i) => <p key={`${String(i)}:${text}`}>{text}</p>)}
          </Fact>
          <Fact name="Land">{parcel.land}</Fact>
          <Fact name="Restrictions">{parcel.restrictions ?? 'None listed'}</Fact>
          <Fact name="Deeper rights reversion">{parcel.reversionZones ?? 'None listed'}</Fact>
        </dl>
        {parcel.inexact && (
          <p className="home-warning">
            The shape on the map is approximate: some of this land is only part of a section, or
            lies outside the area loaded.
          </p>
        )}
        {sale.notice !== null && (
          <p>
            <a href={sale.notice} target="_blank" rel="noreferrer">
              Open the sale’s notice (PDF)
            </a>
          </p>
        )}
      </div>
    </Box>
  );
}

/** What a section says while its records are not on show; null once they are. */
function Waiting({ phase, onRetry }: { phase: 'loading' | 'failed'; onRetry: () => void }) {
  return phase === 'loading' ? (
    <p className="home-empty">Loading…</p>
  ) : (
    <p className="home-empty" role="alert">
      This could not be loaded.{' '}
      <button type="button" className="link" onClick={onRetry}>
        Try again
      </button>
    </p>
  );
}

export function Changes({
  phase,
  changes,
  since,
  regions,
  region,
  open,
  onOpen,
  onRetry,
  onPick,
}: {
  phase: 'loading' | 'failed' | 'ready';
  changes: readonly Change[];
  since: string;
  regions: readonly Region[];
  region: Region | null;
  open: boolean;
  onOpen: () => void;
  onRetry: () => void;
  /** Opens the coming parcel a change is nearest to. */
  onPick: (id: string) => void;
}) {
  const groups = byRegion(changes, regions, region);
  const shown = groups.reduce((n, g) => n + g.changes.length, 0);
  return (
    <Box
      title="What changed"
      note={
        phase === 'ready'
          ? `${String(shown)} since ${shortDay(since)}, within ${String(NEAR_KM)} km of a parcel`
          : ''
      }
      expand={{ name: 'what changed', open, onOpen }}
    >
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : (
        <div
          className={open ? undefined : 'home-changes-window'}
          tabIndex={open ? undefined : 0}
          role="group"
          aria-label="Changes near the coming parcels"
        >
          {groups.length === 0 && (
            <p className="home-empty">Nothing changed since {shortDay(since)}.</p>
          )}
          {groups.map((g) => (
            <div key={g.region}>
              <div className="home-group">
                <span
                  className="home-area-square"
                  aria-hidden="true"
                  style={{ background: regionColour(regions, g.region) }}
                />
                <h3>{regionName(g.region)}</h3>
                <span className="quiet">{g.changes.length}</span>
              </div>
              <ul className="home-changes">
                {g.changes.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onPick(c.parcel.id);
                      }}
                    >
                      <Icon d={CHANGE_KINDS[c.kind].icon} />
                      <span className="home-change-text">
                        <span className="home-change-title">{c.title}</span>
                        <span className="quiet">{c.detail}</span>
                      </span>
                      <span className="home-kind">{CHANGE_KINDS[c.kind].name}</span>
                      <span className="home-change-day quiet">{shortDay(c.day)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Box>
  );
}

export function SaleMap({
  token,
  sale,
  shown,
  regions,
  region,
  picked,
  zoomTo,
  open,
  onOpen,
  onPick,
}: {
  token: string | null;
  sale: Sale;
  /** The sale's parcels in the region in view. */
  shown: readonly SaleParcel[];
  regions: readonly Region[];
  region: Region | null;
  picked: SaleParcel | null;
  /** A parcel chosen outside the map, which the map goes to; a new object for each choice. */
  zoomTo: { parcel: SaleParcel } | null;
  open: boolean;
  onOpen: () => void;
  onPick: (id: string) => void;
}) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const pickedId = picked?.id ?? null;
  const drawn = useMemo(
    () => shown.map((parcel) => ({ parcel, colour: regionColour(regions, regionOf(parcel)) })),
    [shown, regions],
  );

  useEffect(() => {
    if (!map) return;
    const paint = () => {
      if (map.layers.isStyled()) drawParcels(map.layers.gl, drawn, pickedId);
    };
    paint();
    return map.layers.onStyled(paint);
  }, [map, drawn, pickedId]);

  const showAll = useCallback(() => {
    const box = boundsOf(shown);
    if (map && box) map.fit(box, CLOSEST);
  }, [map, shown]);
  // Another sale or region: the map shows all of it.
  useEffect(showAll, [showAll]);
  useEffect(() => {
    const box = zoomTo && boundsOf([zoomTo.parcel]);
    if (map && box) map.fit(box, CLOSEST);
  }, [map, zoomTo]);

  useEffect(() => {
    if (!map) return;
    const { pick } = map.layers;
    const click = (e: LayerEvent) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'string') onPick(id);
    };
    const hand = () => {
      pick.getCanvas().style.cursor = 'pointer';
    };
    const noHand = () => {
      pick.getCanvas().style.cursor = '';
    };
    const layers = [PARCEL_FILL, PARCEL_DOTS];
    for (const layer of layers) {
      pick.on('click', layer, click);
      pick.on('mouseenter', layer, hand);
      pick.on('mouseleave', layer, noHand);
    }
    return () => {
      for (const layer of layers) {
        pick.off('click', layer, click);
        pick.off('mouseenter', layer, hand);
        pick.off('mouseleave', layer, noHand);
      }
    };
  }, [map, onPick]);

  const keys = region === null ? regions : [region];
  return (
    <Box
      title={`Parcels in the ${shortDay(sale.day)} sale`}
      note={`${count(shown.length, 'parcel')}${region === null ? '' : ` in ${regionName(region)}`}`}
      expand={{ name: 'the map', open, onOpen }}
      className={open ? 'home-sale-map home-sale-map-open' : 'home-sale-map'}
    >
      <div className="home-map-window">
        <BaseMap token={token} kind="light" embedded onReady={setMap} />
      </div>
      <div className="home-map-foot">
        <ul className="home-map-key" aria-label="Regions on the map">
          {keys.map((r) => (
            <li key={r}>
              <span
                className="home-dot"
                aria-hidden="true"
                style={{ background: regionColour(regions, r) }}
              />
              {regionName(r)}
            </li>
          ))}
        </ul>
        {map && (
          <button type="button" className="link" onClick={showAll}>
            Show all
          </button>
        )}
      </div>
    </Box>
  );
}

export function Rankings({
  phase,
  list,
  cut,
  regions,
  region,
  picked,
  open,
  onOpen,
  onRegion,
  onRetry,
  onPick,
}: {
  phase: 'loading' | 'failed' | 'ready';
  /** The coming sales' parcels in the region in view, the most points first. */
  list: readonly Ranked[];
  /** Some of the records near the parcels were left out of the answer. */
  cut: boolean;
  regions: readonly Region[];
  region: Region | null;
  picked: string | null;
  open: boolean;
  onOpen: () => void;
  onRegion: (region: Region | null) => void;
  onRetry: () => void;
  onPick: (id: string) => void;
}) {
  const [help, setHelp] = useState(false);
  const rows = open ? list : list.slice(0, TOP);
  return (
    <Box
      title="Rankings"
      note={
        phase === 'ready'
          ? `${rows.length < list.length ? `Top ${String(rows.length)} of ` : ''}${count(list.length, 'parcel')} in the coming sales`
          : ''
      }
      expand={{ name: 'rankings', open, onOpen }}
      className="home-rankings"
    >
      <div className="home-tabs" role="group" aria-label="Region">
        {[null, ...regions].map((r) => (
          <button
            key={r ?? 'all'}
            type="button"
            aria-pressed={r === region}
            onClick={() => {
              onRegion(r);
            }}
          >
            {r === null ? 'All regions' : regionName(r)}
          </button>
        ))}
      </div>
      {help && (
        <p className="home-help">
          Points are the average share of the other parcels this one beats on three measures,
          counted equally: the middle price paid nearby, how many parcels sold nearby (both over the
          last {PAST_YEARS} years), and the well licences issued nearby in the last 30 days. Nearby
          is within {NEAR_KM} km, whatever the depth of the rights. With no sale nearby, the price
          is left out of the average. Points set the order. They are not a value or a forecast.
        </p>
      )}
      {cut && <p className="home-help">Not every past sale, licence or rig could be counted.</p>}
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : (
        <div className="home-table">
          <table>
            <thead>
              <tr>
                <th scope="col" aria-sort="descending">
                  <button
                    type="button"
                    className="home-explain home-sorted"
                    aria-expanded={help}
                    aria-label="Points, highest first. What they mean"
                    onClick={() => {
                      setHelp((h) => !h);
                    }}
                  >
                    Points
                    <Icon d="M5 1.5v7M2 5.5l3 3 3-3" size={10} box={10} />
                    <Icon d={HOME_PATHS.info} size={14} />
                  </button>
                </th>
                <th scope="col">Parcel</th>
                <th scope="col">Region</th>
                <th scope="col">Rights</th>
                <th scope="col" className="home-number">
                  Past price nearby
                </th>
                <th scope="col" className="home-number">
                  Sold nearby
                </th>
                <th scope="col" className="home-number">
                  New licences
                </th>
                <th scope="col" className="home-number">
                  Hectares
                </th>
                <th scope="col" className="home-number">
                  Sale
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ parcel: p, nearby, points }) => (
                <tr key={p.id} className={p.id === picked ? 'home-picked' : undefined}>
                  <td>
                    <span className="home-points">{points}</span>
                  </td>
                  <th scope="row">
                    <button
                      type="button"
                      aria-pressed={p.id === picked}
                      onClick={() => {
                        onPick(p.id);
                      }}
                    >
                      {p.contractNo}
                    </button>
                  </th>
                  <td>
                    <span className="home-area">
                      <span
                        className="home-dot"
                        aria-hidden="true"
                        style={{ background: regionColour(regions, regionOf(p)) }}
                      />
                      {regionName(regionOf(p))}
                    </span>
                  </td>
                  <td>
                    <span className="home-rights" title={p.zone ?? undefined}>
                      {p.zone ?? '– not given'}
                    </span>
                  </td>
                  <td className="home-number">
                    {nearby.price === null ? '– no price' : perHectare(nearby.price)}
                  </td>
                  <td className="home-number">{nearby.sold}</td>
                  <td className="home-number">{nearby.licences}</td>
                  <td className="home-number">
                    {p.hectares === null ? '– not given' : hectares(p.hectares)}
                  </td>
                  <td className="home-number quiet">{shortDay(p.saleDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="home-empty">No coming parcel is here.</p>}
        </div>
      )}
    </Box>
  );
}
