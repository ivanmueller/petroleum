import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { BaseMap, type MapHandle } from '../map/BaseMap';
import { AREA_COLOURS } from '../styles/tokens';
import type { LayerEvent } from '../wells/mapLayer';
import { HOME_PATHS } from './icons';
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
  className,
  children,
}: {
  title: string;
  note: string;
  expand?: { name: string; open: boolean; onOpen: () => void };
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
export function ParcelFacts({ parcel, sale }: { parcel: SaleParcel; sale: Sale }) {
  const rights = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  return (
    <Box title={`Parcel ${parcel.contractNo}`} note={`In the ${shortDay(sale.day)} sale`}>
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

export function Parcels({
  sale,
  list,
  regions,
  region,
  picked,
  open,
  onOpen,
  onRegion,
  onPick,
}: {
  sale: Sale;
  /** The sale's parcels in the region in view, the largest first. */
  list: readonly SaleParcel[];
  regions: readonly Region[];
  region: Region | null;
  picked: string | null;
  open: boolean;
  onOpen: () => void;
  onRegion: (region: Region | null) => void;
  onPick: (id: string) => void;
}) {
  const rows = open ? list : list.slice(0, TOP);
  return (
    <Box
      title={`Largest parcels in the ${shortDay(sale.day)} sale`}
      note={
        rows.length < list.length
          ? `Top ${String(rows.length)} of ${count(list.length, 'parcel')}`
          : count(list.length, 'parcel')
      }
      expand={{ name: 'the parcels', open, onOpen }}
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
      <div className="home-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Parcel</th>
              <th scope="col" className="home-number" aria-sort="descending">
                Hectares
              </th>
              <th scope="col">Region</th>
              <th scope="col">Type</th>
              <th scope="col">Rights</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.id === picked ? 'home-picked' : undefined}>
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
                <td className="home-number">
                  {p.hectares === null ? '– not given' : hectares(p.hectares)}
                </td>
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
                <td>{p.contractType === null ? '– not given' : named(p.contractType)}</td>
                <td>
                  <span className="home-rights" title={p.zone ?? undefined}>
                    {p.zone ?? '– not given'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="home-empty">No parcel of this sale is here.</p>}
      </div>
    </Box>
  );
}
