import { useState, type ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { AREA_COLOURS } from '../styles/tokens';
import { CHANGE_KINDS, HOME_PATHS } from './icons';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  byArea,
  count,
  dollars,
  fullDay,
  inBoe,
  shortDay,
  weekday,
  type Area,
  type HomeRecords,
  type Parcel,
  type Point,
  type Sale,
} from './model';

/** How many rankings the page shows before the section is opened. */
export const TOP = 6;

export function areaColour(areas: readonly Area[], key: string): string {
  const i = Math.max(
    0,
    areas.findIndex((a) => a.key === key),
  );
  return AREA_COLOURS[i % AREA_COLOURS.length] ?? AREA_COLOURS[0];
}

const place = (p: Point) => ({
  left: `${((p.x / MAP_WIDTH) * 100).toFixed(2)}%`,
  top: `${((p.y / MAP_HEIGHT) * 100).toFixed(2)}%`,
});

/** A box of the page: its title, a line beside it, and the button that opens it to the full page. */
function Box({
  title,
  note,
  name,
  open,
  onOpen,
  className,
  children,
}: {
  title: string;
  note: string;
  name: string;
  open: boolean;
  onOpen: () => void;
  className?: string;
  children: ReactNode;
}) {
  const label = open ? 'Back to the page' : `Expand ${name}`;
  return (
    <section className={`home-box ${className ?? ''}`} aria-label={title}>
      <div className="home-box-head">
        <h2>{title}</h2>
        <p className="quiet">{note}</p>
        <button
          type="button"
          className="home-expand"
          aria-label={label}
          title={label}
          onClick={onOpen}
        >
          <Icon d={open ? HOME_PATHS.shut : HOME_PATHS.open} />
        </button>
      </div>
      {children}
    </section>
  );
}

export function Sales({
  sales,
  chosen,
  parcels,
  area,
  onChoose,
}: {
  sales: readonly Sale[];
  chosen: string;
  /** The parcels of the areas in view. */
  parcels: readonly Parcel[];
  area: Area | null;
  onChoose: (sale: string) => void;
}) {
  return (
    <section className="home-sales" aria-label="Coming Crown land sales">
      <h2>Coming Crown land sales</h2>
      <div>
        {sales.map((sale) => (
          <button
            key={sale.id}
            type="button"
            aria-pressed={sale.id === chosen}
            onClick={() => {
              onChoose(sale.id);
            }}
          >
            <span className="quiet">{fullDay(sale.day)}, bids close at noon</span>
            <span className="home-days">{count(sale.daysLeft, 'day')} left</span>
            <span>
              {count(parcels.filter((p) => p.sale === sale.id).length, 'parcel')} in{' '}
              {area ? area.name : 'your areas'}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function Changes({
  records,
  area,
  open,
  onOpen,
  onChange,
}: {
  records: HomeRecords;
  area: string | null;
  open: boolean;
  onOpen: () => void;
  onChange: () => void;
}) {
  const all = open ? [...records.changes, ...records.earlier] : records.changes;
  const groups = byArea(all, records.areas, area);
  const shown = groups.reduce((n, g) => n + g.changes.length, 0);
  const since = open ? shortDay(records.earlierSince) : weekday(records.since);
  return (
    <Box
      title="What changed"
      note={`${String(shown)} since ${since}`}
      name="what changed"
      open={open}
      onOpen={onOpen}
    >
      {groups.length === 0 && <p className="home-empty">Nothing changed since {since}.</p>}
      {groups.map((g) => (
        <div key={g.area.key}>
          <div className="home-group">
            <span
              className="home-area-square"
              aria-hidden="true"
              style={{ background: areaColour(records.areas, g.area.key) }}
            />
            <h3>{g.area.name}</h3>
            <span className="quiet">{g.changes.length}</span>
          </div>
          <ul className="home-changes">
            {g.changes.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={onChange}>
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
    </Box>
  );
}

/** The made-up province's outline and waters, as the board draws them. A schematic, not a map. */
function Outline() {
  return (
    <svg
      viewBox={`0 0 ${String(MAP_WIDTH)} ${String(MAP_HEIGHT)}`}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="home-land"
        d="M129 -400V198L160 238 196 277 228 318 253 339 287 373 335 430V900H465V-400Z"
      />
      <g className="home-rivers">
        <path d="M129 62C190 40 240 74 300 44S372 16 380 -10 400 -60 410 -120" />
        <path d="M196 277C250 250 300 262 340 214S420 206 465 196" />
        <path d="M253 339C300 330 330 350 372 344S430 366 465 356" />
      </g>
      <g className="home-lakes">
        <ellipse cx="318" cy="122" rx="17" ry="8" />
        <ellipse cx="432" cy="152" rx="8" ry="11" />
      </g>
    </svg>
  );
}

export function SaleMap({
  records,
  sale,
  area,
  picked,
  open,
  onOpen,
  onPick,
}: {
  records: HomeRecords;
  sale: Sale;
  area: string | null;
  picked: Parcel | null;
  open: boolean;
  onOpen: () => void;
  onPick: (id: string) => void;
}) {
  const mine = records.parcels.filter((p) => p.sale === sale.id);
  const shown = mine.filter((p) => area === null || p.area === area);
  const where = records.areas.find((a) => a.key === area)?.name ?? 'your areas';
  return (
    <Box
      title={`Parcels in the ${shortDay(sale.day)} sale`}
      note={`${String(sale.total)} in Alberta, ${String(mine.length)} in your areas`}
      name="the map"
      open={open}
      onOpen={onOpen}
      className={open ? 'home-sale-map home-sale-map-open' : 'home-sale-map'}
    >
      <div className="home-map-window">
        <div className="home-map-sheet">
          <Outline />
          {sale.others.map((o) => (
            <span
              key={`${String(o.x)}:${String(o.y)}`}
              className="home-other"
              aria-hidden="true"
              style={place(o)}
            />
          ))}
          {records.areas.map((a) => {
            const corner = place({ x: a.at.x - 39, y: a.at.y - 34 });
            const aside = area !== null && a.key !== area ? 'home-aside' : '';
            return (
              <div key={a.key}>
                <span
                  className={`home-area-edge ${aside}`}
                  aria-hidden="true"
                  style={{ ...corner, borderColor: areaColour(records.areas, a.key) }}
                />
                <span className={`home-area-label ${aside}`} style={corner}>
                  {a.name}: {mine.filter((p) => p.area === a.key).length}
                </span>
              </div>
            );
          })}
          {shown.map((p) => (
            <button
              key={p.id}
              type="button"
              className="home-parcel"
              aria-label={`${p.id}, ${String(p.points)} points`}
              title={p.id}
              aria-pressed={p.id === picked?.id}
              style={place(p.at)}
              onClick={() => {
                onPick(p.id);
              }}
            >
              <span style={{ background: areaColour(records.areas, p.area) }} />
            </button>
          ))}
        </div>
      </div>
      <div className="home-map-foot">
        <span aria-live="polite">
          {picked?.sale === sale.id
            ? `${picked.id}, ${String(picked.points)} points`
            : `No parcel of this sale in ${where}`}
        </span>
        <span className="quiet">
          <span className="home-other-key" aria-hidden="true" />
          Outside your areas
        </span>
      </div>
    </Box>
  );
}

export function Rankings({
  records,
  list,
  area,
  picked,
  open,
  onOpen,
  onArea,
  onPick,
}: {
  records: HomeRecords;
  /** The parcels in view, best first. */
  list: readonly Parcel[];
  area: string | null;
  picked: string | null;
  open: boolean;
  onOpen: () => void;
  onArea: (area: string | null) => void;
  onPick: (id: string) => void;
}) {
  const [help, setHelp] = useState(false);
  const rows = open ? list : list.slice(0, TOP);
  const saleDay = (id: string) => {
    const sale = records.sales.find((s) => s.id === id);
    return sale ? shortDay(sale.day) : '';
  };
  const tabs = [{ key: null, name: 'All areas' }, ...records.areas];
  const explain = () => {
    setHelp((h) => !h);
  };
  return (
    <Box
      title="Rankings"
      note={`${rows.length < list.length ? `Top ${String(rows.length)} of ` : ''}${count(list.length, 'parcel')} in the next three sales`}
      name="rankings"
      open={open}
      onOpen={onOpen}
      className="home-rankings"
    >
      <div className="home-tabs" role="group" aria-label="Area">
        {tabs.map((t) => (
          <button
            key={t.key ?? 'all'}
            type="button"
            aria-pressed={t.key === area}
            onClick={() => {
              onArea(t.key);
            }}
          >
            {t.name}
          </button>
        ))}
      </div>
      {help && (
        <p className="home-help">
          Points are the average share of other parcels this one beats. They set the order. They are
          not a value or a forecast. Nearby wells are in barrels of oil equivalent a day (boe/d): 6
          mcf of gas counts as 1 boe, by energy and not by price.
        </p>
      )}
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
                  onClick={explain}
                >
                  Points
                  <Icon d="M5 1.5v7M2 5.5l3 3 3-3" size={10} box={10} />
                  <Icon d={HOME_PATHS.info} size={14} />
                </button>
              </th>
              <th scope="col">Parcel</th>
              <th scope="col">Area</th>
              <th scope="col">Zone</th>
              <th scope="col" className="home-number">
                <button
                  type="button"
                  className="home-explain"
                  aria-expanded={help}
                  aria-label="Nearby wells, barrels of oil equivalent a day. What it means"
                  onClick={explain}
                >
                  Nearby wells, boe/d
                  <Icon d={HOME_PATHS.info} size={14} />
                </button>
              </th>
              <th scope="col" className="home-number">
                Land, past prices
              </th>
              <th scope="col" className="home-number">
                Sale
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const wells = inBoe(p.wells);
              return (
                <tr key={p.id} className={p.id === picked ? 'home-picked' : undefined}>
                  <td>
                    <span className="home-points">{p.points}</span>
                  </td>
                  <th scope="row">
                    <button
                      type="button"
                      aria-pressed={p.id === picked}
                      onClick={() => {
                        onPick(p.id);
                      }}
                    >
                      {p.id}
                    </button>
                  </th>
                  <td>
                    <span className="home-area">
                      <span
                        className="home-dot"
                        aria-hidden="true"
                        style={{ background: areaColour(records.areas, p.area) }}
                      />
                      {records.areas.find((a) => a.key === p.area)?.name}
                    </span>
                  </td>
                  <td>{p.zone}</td>
                  <td className="home-number">
                    {wells.value.toLocaleString('en-CA')}{' '}
                    <span className="quiet">{wells.kind}</span>
                  </td>
                  <td className="home-number">
                    {p.land === null ? '– no sales nearby' : dollars(p.land)}
                  </td>
                  <td className="home-number quiet">{saleDay(p.sale)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Box>
  );
}
