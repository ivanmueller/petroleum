import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import { PARCEL_COLOURS } from '../styles/tokens';
import type { LayerEvent } from '../wells/mapLayer';
import { CHANGE_NAMES } from './icons';
import { NEAR_KM, type Change, type Ranked } from './nearby';
import {
  ALL_SALES,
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

/** The closest the map goes by itself. */
const CLOSEST = 11;
/** How many changes stand beside the map; a low screen shows seven of them (home.css). */
export const CHANGES_BESIDE = 8;

/** A section's title, with a quiet line at its right. */
function Head({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="home-head">
      <h2 className="home-title">{title}</h2>
      {children}
    </div>
  );
}

function SaleCard({
  name,
  figure,
  chosen,
  onChoose,
}: {
  name: string;
  figure: string;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <button type="button" aria-pressed={chosen} onClick={onChoose}>
      <span>{name}</span>
      <span className="home-strong">{figure}</span>
    </button>
  );
}

/** One card a coming sale, after one for all of them. */
export function Sales({
  sales,
  chosen,
  today,
  onChoose,
}: {
  sales: readonly Sale[];
  chosen: string;
  today: string;
  onChoose: (sale: string) => void;
}) {
  return (
    <div className="home-sale-cards">
      {sales.length > 1 && (
        <SaleCard
          name="All sales"
          figure={count(
            sales.reduce((n, s) => n + s.parcels.length, 0),
            'parcel',
          )}
          chosen={chosen === ALL_SALES}
          onChoose={() => {
            onChoose(ALL_SALES);
          }}
        />
      )}
      {sales.map(({ day }) => {
        const left = daysUntil(day, today);
        return (
          <SaleCard
            key={day}
            name={fullDay(day)}
            figure={left === 0 ? 'Today' : `${count(left, 'day')} left`}
            chosen={day === chosen}
            onChoose={() => {
              onChoose(day);
            }}
          />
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
  notice,
  onClose,
}: {
  parcel: SaleParcel;
  notice: string | null;
  onClose: () => void;
}) {
  const rights = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const title = `Parcel ${parcel.contractNo}`;
  return (
    <section aria-label={title}>
      <Head title={title}>
        <button type="button" className="home-link" onClick={onClose}>
          Back to what changed
        </button>
      </Head>
      {/* Its own box scrolls when a notice is long: the keyboard must reach it. */}
      <div className="home-facts" tabIndex={0} role="group" aria-label="The parcel's notice">
        <dl>
          <Fact name="Sale">{fullDay(parcel.saleDate)}</Fact>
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
        {notice !== null && (
          <p>
            <a className="home-link" href={notice} target="_blank" rel="noreferrer">
              Open the sale’s notice (PDF)
            </a>
          </p>
        )}
      </div>
    </section>
  );
}

/** What a section says while its records are not on show. */
export function Waiting({ phase, onRetry }: { phase: 'loading' | 'failed'; onRetry: () => void }) {
  return phase === 'loading' ? (
    <p className="home-empty">Loading…</p>
  ) : (
    <p className="home-empty" role="alert">
      This could not be loaded.{' '}
      <button type="button" className="home-link" onClick={onRetry}>
        Try again
      </button>
    </p>
  );
}

/** Said wherever records near the parcels are counted or listed: the answer left some out. */
export function CutWarning() {
  return (
    <p className="home-warning">
      This list is not complete: not every past sale, licence or rig could be counted.
    </p>
  );
}

/** The newest changes near a coming parcel; opened, all of them over the days it then goes back. */
export function Changes({
  phase,
  changes,
  cut,
  since,
  open,
  onOpen,
  onRetry,
  onPick,
}: {
  phase: 'loading' | 'failed' | 'ready';
  changes: readonly Change[];
  /** Some of the records near the parcels were left out of the answer. */
  cut: boolean;
  since: string;
  open: boolean;
  onOpen: () => void;
  onRetry: () => void;
  /** Opens the coming parcel a change is nearest to. */
  onPick: (id: string) => void;
}) {
  const rows = open ? changes : changes.slice(0, CHANGES_BESIDE);
  return (
    <section aria-label="What changed">
      <Head title="What changed">
        <span className="quiet">Since {shortDay(since)}</span>
      </Head>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : (
        <>
          {cut && <CutWarning />}
          {rows.length === 0 && (
            <p className="home-empty">
              Nothing {cut ? 'in the list ' : ''}within {NEAR_KM} km of a coming parcel since{' '}
              {shortDay(since)}.
            </p>
          )}
          <ul className={open ? 'home-changes' : 'home-changes home-changes-beside'}>
            {rows.map((c) => {
              // Beside the map only when and where; the full list has room for the rest.
              const detail = [
                shortDay(c.day),
                c.away,
                ...(open && c.detail ? [c.detail] : []),
              ].join(', ');
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(c.parcel.id);
                    }}
                  >
                    <span className="home-change-text">
                      <span className="home-strong" title={c.title}>
                        {c.title}
                      </span>
                      <span className="quiet" title={detail}>
                        {detail}
                      </span>
                    </span>
                    <span className={`home-tag home-tag-${c.kind}`}>{CHANGE_NAMES[c.kind]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="home-link home-more" onClick={onOpen}>
            {open ? 'Back to the page' : 'View all changes, 30 days'}
          </button>
        </>
      )}
    </section>
  );
}

export function SaleMap({
  token,
  sale,
  parcels,
  shown,
  region,
  picked,
  points,
  zoomTo,
  onPick,
}: {
  token: string | null;
  /** The sale chosen, or ALL_SALES. */
  sale: string;
  /** Every parcel of the sale chosen; those out of the region are drawn in grey. */
  parcels: readonly SaleParcel[];
  /** Those in the region in view. */
  shown: readonly SaleParcel[];
  region: Region | null;
  picked: SaleParcel | null;
  /** The picked parcel's points; null while there are none. */
  points: number | null;
  /** A parcel chosen outside the map, which the map goes to; a new object for each choice. */
  zoomTo: { parcel: SaleParcel } | null;
  onPick: (id: string) => void;
}) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const pickedId = picked?.id ?? null;
  const drawn = useMemo(() => {
    const mine = new Set(shown.map((p) => p.id));
    return parcels.map((parcel) => ({
      parcel,
      colour: mine.has(parcel.id) ? PARCEL_COLOURS.shown : PARCEL_COLOURS.other,
    }));
  }, [parcels, shown]);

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

  const title =
    sale === ALL_SALES ? 'Parcels in the coming sales' : `Parcels in the ${shortDay(sale)} sale`;
  return (
    <section className="home-sale-map" aria-label={title}>
      <Head title={title}>
        <span className="quiet">
          {count(shown.length, 'parcel')}
          {region !== null && ` in ${regionName(region)}, ${String(parcels.length)} in all`}
        </span>
        {map && (
          <button type="button" className="home-link" onClick={showAll}>
            Show all
          </button>
        )}
      </Head>
      <div className="home-map-window">
        <BaseMap token={token} kind="light" embedded onReady={setMap} />
        {map && picked && (
          <div className="home-map-card">
            <p className="home-strong">{picked.contractNo}</p>
            <p className="quiet">
              {regionName(regionOf(picked))}
              {points !== null && `, ${count(points, 'point')}`}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/** The points of a parcel in the rankings; null when they are not worked out. */
export const pointsOf = (ranks: readonly Ranked[], id: string | undefined): number | null =>
  ranks.find((r) => r.parcel.id === id)?.points ?? null;
