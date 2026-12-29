import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { Icon } from '../frame/icons';
import type { SaleParcel } from '../api/landSales';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import { PARCEL_COLOURS } from '../styles/tokens';
import type { LayerEvent } from '../wells/mapLayer';
import { HOME_PATHS } from './icons';
import { CHANGES_FAR, CHANGES_NEAR, drawChanges } from './changeLayer';
import { away, dollars, perHectare, type Change, type Ranked } from './nearby';
import {
  ALL_SALES,
  boundsOf,
  boxOf,
  count,
  fullDay,
  hectares,
  isSold,
  named,
  regionName,
  regionOf,
  shortDay,
  type Bounds,
  type Region,
} from './model';
import { PARCEL_DOTS, PARCEL_FILL, drawParcels } from './parcelLayer';

/** The closest the map goes by itself. */
const CLOSEST = 11;
/** A section's title, with a quiet line at its right. */
export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="home-head">
      <h2 className="home-title">{title}</h2>
      {children}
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
  onOpen,
  onClose,
}: {
  parcel: SaleParcel;
  notice: string | null;
  /** Opens the parcel's own page (F-550). */
  onOpen: () => void;
  onClose: () => void;
}) {
  const rights = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const title = `Parcel ${parcel.contractNo}`;
  return (
    <section className="home-notice" aria-label={title}>
      <Head title={title}>
        <button type="button" className="home-button home-button-small" onClick={onOpen}>
          Open the parcel’s page
        </button>
        <button type="button" className="home-link" onClick={onClose}>
          Back to what changed
        </button>
      </Head>
      {/* Its own box scrolls when a notice is long: the keyboard must reach it. */}
      <div className="home-facts" tabIndex={0} role="group" aria-label="The parcel's notice">
        <dl>
          <Fact name="Sale">{fullDay(parcel.saleDate)}</Fact>
          {parcel.status !== null && (
            <>
              <Fact name="Result">{isSold(parcel) ? 'Sold' : named(parcel.status)}</Fact>
              <Fact name="Price">
                {parcel.dollarsPerHectare === null
                  ? '– no price'
                  : perHectare(Number(parcel.dollarsPerHectare))}
              </Fact>
              <Fact name="Paid">
                {parcel.bonus === null ? '–' : `C$${dollars(Number(parcel.bonus))}`}
              </Fact>
              <Fact name="Buyer">{parcel.buyers ?? '–'}</Fact>
            </>
          )}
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

export function SaleMap({
  token,
  sale,
  held,
  parcels,
  shown,
  region,
  picked,
  detail,
  zoomTo,
  full,
  onFull,
  onPick,
  onNothing,
  changes,
  marked,
  onMark,
}: {
  token: string | null;
  /** The sale chosen, or ALL_SALES. */
  sale: string;
  /** The last sale's day, when that is the one chosen. */
  held: string | null;
  /** Every parcel of the sale chosen; those out of the region are drawn in grey. */
  parcels: readonly SaleParcel[];
  /** Those in the region in view. */
  shown: readonly SaleParcel[];
  region: Region | null;
  picked: SaleParcel | null;
  /** The picked parcel's points, or what it sold for; null while there is nothing. */
  detail: string | null;
  /** Where something chosen outside the map is, which the map goes to; a new object for each choice. */
  zoomTo: { box: Bounds | null } | null;
  /** It fills the page under the search (F-544). */
  full: boolean;
  onFull: (full: boolean) => void;
  onPick: (id: string) => void;
  /** A press on the map where nothing is drawn. */
  onNothing: () => void;
  /** While What changed fills the page, its lines, drawn in place of the parcels' dots. */
  changes: readonly Change[] | null;
  marked: Change | null;
  onMark: (id: string) => void;
}) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const pickedId = picked?.id ?? null;
  const markedId = marked?.id ?? null;
  /** In blue: of the last sale, those that sold; the map fits the others in too. */
  const blue = useMemo(() => (held === null ? shown : shown.filter(isSold)), [held, shown]);
  const drawn = useMemo(() => {
    const mine = new Set(blue.map((p) => p.id));
    return parcels.map((parcel) => ({
      parcel,
      colour: mine.has(parcel.id) ? PARCEL_COLOURS.shown : PARCEL_COLOURS.other,
    }));
  }, [parcels, blue]);

  useEffect(() => {
    if (!map) return;
    const paint = () => {
      if (!map.layers.isStyled()) return;
      drawParcels(map.layers.gl, drawn, pickedId);
      drawChanges(map.layers.gl, changes, markedId);
    };
    paint();
    return map.layers.onStyled(paint);
  }, [map, drawn, pickedId, changes, markedId]);

  const showAll = useCallback(() => {
    const box = changes === null ? boundsOf(shown) : boxOf(changes.flatMap((c) => c.places));
    if (map && box) map.fit(box, CLOSEST);
  }, [map, shown, changes]);
  // Another sale or region, or the changes: the map shows all of it.
  useEffect(showAll, [showAll]);
  useEffect(() => {
    if (map && zoomTo?.box) map.fit(zoomTo.box, CLOSEST);
  }, [map, zoomTo]);

  const withMarks = changes !== null;
  useEffect(() => {
    if (!map) return;
    const { pick } = map.layers;
    const marks = [CHANGES_NEAR, CHANGES_FAR];
    const click = (e: LayerEvent) => {
      const id = e.features?.[0]?.properties?.id;
      // A change's mark lies over the parcels.
      const over =
        withMarks && e.point && pick.queryRenderedFeatures(e.point, { layers: marks }).length > 0;
      if (typeof id === 'string' && !over) onPick(id);
    };
    const clickMark = (e: LayerEvent) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'string') onMark(id);
    };
    const hand = () => {
      pick.getCanvas().style.cursor = 'pointer';
    };
    const noHand = () => {
      pick.getCanvas().style.cursor = '';
    };
    const layers = [PARCEL_FILL, PARCEL_DOTS, ...(withMarks ? marks : [])];
    const pressed = (layer: string) => (marks.includes(layer) ? clickMark : click);
    const empty = (e: LayerEvent) => {
      if (map.layers.isStyled() && e.point)
        if (pick.queryRenderedFeatures(e.point, { layers }).length === 0) onNothing();
    };
    pick.on('click', empty);
    for (const layer of layers) {
      pick.on('click', layer, pressed(layer));
      pick.on('mouseenter', layer, hand);
      pick.on('mouseleave', layer, noHand);
    }
    return () => {
      pick.off('click', empty);
      for (const layer of layers) {
        pick.off('click', layer, pressed(layer));
        pick.off('mouseenter', layer, hand);
        pick.off('mouseleave', layer, noHand);
      }
    };
  }, [map, onPick, onMark, onNothing, withMarks]);

  const title = withMarks
    ? 'Where it changed'
    : sale === ALL_SALES
      ? 'Parcels in the coming sales'
      : `Parcels in the ${shortDay(held ?? sale)} sale`;
  return (
    <section className="home-sale-map" aria-label={title}>
      <Head title={title}>
        <span className="quiet">
          {withMarks
            ? null
            : held !== null
              ? `${String(blue.length)} sold, in blue`
              : region !== null &&
                `${count(shown.length, 'parcel')} in ${regionName(region)}, ${String(parcels.length)} in all`}
        </span>
        {map && (
          <button type="button" className="home-link" onClick={showAll}>
            Show all
          </button>
        )}
        {!withMarks && (
          <button
            type="button"
            className="home-full"
            aria-label={full ? 'Make the map smaller' : 'Fill the page with the map'}
            title={full ? 'Smaller' : 'Fill the page'}
            onClick={() => {
              onFull(!full);
            }}
          >
            <Icon d={full ? HOME_PATHS.shrink : HOME_PATHS.enlarge} />
          </button>
        )}
      </Head>
      <div className="home-map-window">
        <BaseMap token={token} kind="light" embedded free={full || withMarks} onReady={setMap} />
        <a className="home-button home-button-small home-map-open" href="#map">
          <Icon d={HOME_PATHS.map} size={14} />
          Open the map
        </a>
        {marked && (
          <div className="home-map-card">
            <p className="home-strong">{marked.name}</p>
            <p className="quiet">
              {marked.what}, {shortDay(marked.day)}
            </p>
            {marked.detail !== '' && <p className="quiet home-map-detail">{marked.detail}</p>}
            <button
              type="button"
              className="home-link"
              onClick={() => {
                onPick(marked.parcel.id);
              }}
            >
              Open parcel {marked.parcel.contractNo}, {away(marked)} away
            </button>
          </div>
        )}
        {map && picked && !marked && (
          <div className="home-map-card">
            <p className="home-strong">{picked.contractNo}</p>
            <p className="quiet">
              {regionName(regionOf(picked))}
              {detail !== null && `, ${detail}`}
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
