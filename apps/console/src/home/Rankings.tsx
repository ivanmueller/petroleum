import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { Dropdown } from './Dropdown';
import { HOME_PATHS } from './icons';
import { count, named, regionName, shortDay, type Region } from './model';
import {
  dollars,
  NEAR_KM,
  PAST_YEARS,
  sortRanked,
  type Producing,
  type Ranked,
  type SortKey,
} from './nearby';
import { Info } from './Info';
import { areaText, zoneText } from './names';
import { Sheet } from './Sheet';
import { CutWarning, Waiting } from './sections';

/** How many parcels the table shows until all are asked for. */
export const TOP = 10;

type ColumnKey = 'producing' | 'area' | 'zone' | 'price' | 'sold' | 'licences' | 'sale';

interface Column {
  key: ColumnKey;
  name: string;
  sort?: SortKey;
  /** Shown on a phone too. */
  phone?: boolean;
  cell: (ranked: Ranked) => ReactNode;
}

/** What the active sites near a parcel gather, in words, the most sites first: "Oil, gas". */
function Sites({ producing }: { producing: Producing | null }) {
  if (!producing) return '– not known';
  const found = (['oil', 'gas', 'bitumen'] as const)
    .filter((k) => producing[k] > 0)
    .sort((a, b) => producing[b] - producing[a]);
  if (found.length === 0) return 'None';
  const words = found.join(', ');
  const sites = found.map((k) => count(producing[k], `active ${k} site`)).join(', ');
  return (
    <span title={`${sites} within ${String(NEAR_KM)} km`}>
      {words.charAt(0).toUpperCase() + words.slice(1)}
    </span>
  );
}

/** The columns a person can take off; the points, the parcel and its actions always stay. */
const COLUMNS: readonly Column[] = [
  {
    key: 'producing',
    name: 'Producing nearby',
    cell: ({ producing }) => <Sites producing={producing} />,
  },
  {
    key: 'area',
    name: 'Area',
    cell: ({ parcel }) => <span title={parcel.land}>{areaText(parcel.land) ?? '– not given'}</span>,
  },
  {
    key: 'zone',
    name: 'Zone',
    cell: ({ parcel }) => (
      <span className="home-zone" title={parcel.zone ?? undefined}>
        {parcel.zone === null ? '– not given' : zoneText(parcel.zone)}
      </span>
    ),
  },
  {
    key: 'price',
    name: 'Past price (C$/ha)',
    sort: 'price',
    phone: true,
    cell: ({ nearby }) => (nearby.price === null ? '– no price' : dollars(nearby.price)),
  },
  { key: 'sold', name: 'Sold nearby', sort: 'sold', cell: ({ nearby }) => nearby.sold },
  { key: 'licences', name: 'Licences', sort: 'licences', cell: ({ nearby }) => nearby.licences },
  { key: 'sale', name: 'Sale', sort: 'sale', cell: ({ parcel }) => shortDay(parcel.saleDate) },
];

const classOf = (c: Column) =>
  [c.sort ? 'home-number' : '', c.phone ? '' : 'home-wide-only'].filter(Boolean).join(' ') ||
  undefined;

/** A column's heading that orders the table; pressed again, the other way round. */
function SortHead({
  name,
  by,
  sort,
  className,
  onSort,
}: {
  name: string;
  by: SortKey;
  sort: { by: SortKey; up: boolean };
  className?: string | undefined;
  onSort: (sort: { by: SortKey; up: boolean }) => void;
}) {
  const on = sort.by === by;
  return (
    <th
      scope="col"
      className={className}
      data-column={by}
      aria-sort={on ? (sort.up ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        className="home-sort"
        onClick={() => {
          // The highest first, but the next sale first.
          onSort({ by, up: on ? !sort.up : by === 'sale' });
        }}
      >
        {name}
        <span className="home-arrows" aria-hidden="true">
          <Icon d="M1.5 4 4 1.5 6.5 4" size={8} box={8} />
          <Icon d="M1.5 4 4 6.5 6.5 4" size={8} box={8} />
        </span>
      </button>
    </th>
  );
}

/** A filter in Stripe's manner: dashed until it is set, then its value, and a press takes it off. */
function Filter({
  name,
  value,
  options,
  onChoose,
}: {
  name: string;
  value: string | null;
  options: readonly { value: string; name: string }[];
  onChoose: (value: string | null) => void;
}) {
  const box = useRef<HTMLSpanElement>(null);
  /** Set or taken off here: the button that takes this one's place keeps the keyboard's focus. */
  const here = useRef(false);
  useEffect(() => {
    if (here.current) box.current?.querySelector('button')?.focus();
    here.current = false;
  }, [value]);
  const choose = (next: string | null) => {
    here.current = true;
    onChoose(next);
  };
  const set = options.find((o) => o.value === value);
  return (
    <span ref={box}>
      {set ? (
        <button
          type="button"
          className="home-filter home-filter-set"
          aria-label={`Remove the filter ${name}: ${set.name}`}
          onClick={() => {
            choose(null);
          }}
        >
          <Icon d={HOME_PATHS.unfilter} size={14} />
          {name}
          <span>{set.name}</span>
        </button>
      ) : (
        <Dropdown
          className="home-filter"
          label={`Filter by ${name.toLowerCase()}`}
          group={name}
          button={
            <>
              <Icon d={HOME_PATHS.filter} size={14} />
              {name}
            </>
          }
        >
          {(close) =>
            options.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  close();
                  choose(o.value);
                }}
              >
                {o.name}
              </button>
            ))
          }
        </Dropdown>
      )}
    </span>
  );
}

const typeName = (type: string) => (type === '' ? 'Not given' : named(type));

/**
 * The coming parcels by points (F-540), as a table after Stripe's invoices (F-541): filters, an
 * order by any measure, the columns wanted, and each row's actions.
 */
export function Rankings({
  phase,
  list,
  cut,
  regions,
  region,
  picked,
  onRegion,
  onRetry,
  onOpen,
  onShow,
  onNotBuilt,
  note,
}: {
  phase: 'loading' | 'failed' | 'ready';
  /** The parcels of the sale and the region in view, the most points first. */
  list: readonly Ranked[];
  /** Some of the records near the parcels were left out of the answer. */
  cut: boolean;
  regions: readonly Region[];
  region: Region | null;
  picked: string | null;
  onRegion: (region: Region | null) => void;
  onRetry: () => void;
  /** Opens a parcel's notice, and the map at it. */
  onOpen: (id: string) => void;
  /** Goes to a parcel on the map. */
  onShow: (id: string) => void;
  onNotBuilt: (what: string) => void;
  /** The page's passing word, which the sheet would hide. */
  note: string | null;
}) {
  /** All of them, on a sheet over the page. */
  const [all, setAll] = useState(false);
  const section = useRef<HTMLElement>(null);
  const [from, setFrom] = useState<CSSProperties>();
  const [type, setType] = useState<string | null>(null);
  const [sort, setSort] = useState<{ by: SortKey; up: boolean }>({ by: 'points', up: false });
  const [off, setOff] = useState<readonly ColumnKey[]>([]);

  const typeOf = ({ parcel }: Ranked) => parcel.contractType ?? '';
  const types = [...new Set(list.map(typeOf))].sort();
  // A type the list no longer holds stays set and said, so an empty table explains itself.
  if (type !== null && !types.includes(type)) types.push(type);
  const found = sortRanked(
    type === null ? list : list.filter((r) => typeOf(r) === type),
    sort.by,
    sort.up,
  );
  const columns = COLUMNS.filter((c) => !off.includes(c.key));

  const shut = () => {
    setAll(false);
  };
  /** It rises from where the table stands, or from half way up when that is nearly at the top. */
  const rise = () => {
    const at = section.current?.getBoundingClientRect();
    const left = section.current?.closest('main')?.getBoundingClientRect().left ?? 0;
    const start = Math.max(at?.top ?? 0, window.innerHeight / 2);
    setFrom({
      '--sheet-left': `${String(left)}px`,
      '--sheet-from': `${String(start)}px`,
    } as CSSProperties);
    setAll(true);
  };
  const leaveTo = (go: (id: string) => void, id: string) => {
    shut();
    go(id);
  };

  /** The table with its title and tools: its best on the page, the whole of it on the sheet. */
  const table = (whole: boolean) => (
    <>
      <div className="home-head">
        <h2 className="home-title">Rankings</h2>
        <Info label="What the points mean">
          Points are the average share of the other coming parcels this one beats on three measures,
          counted equally: the middle price paid nearby, how many parcels sold nearby (both over the
          last {PAST_YEARS} years), and the well licences issued nearby in the last 30 days. Nearby
          is within {NEAR_KM} km, whatever the depth of the rights. With no sale nearby, the price
          is left out of the average. What is produced nearby earns no points. Points set the order.
          They are not a value or a forecast.
        </Info>
        {whole && <span className="quiet">{count(found.length, 'parcel')}</span>}
      </div>
      <div className="home-tools">
        <div className="home-filters">
          <Filter
            name="Region"
            value={region}
            options={regions.map((r) => ({ value: r, name: regionName(r) }))}
            onChoose={onRegion}
          />
          <Filter
            name="Type"
            value={type}
            options={types.map((t) => ({ value: t, name: typeName(t) }))}
            onChoose={setType}
          />
        </div>
        <button
          type="button"
          className="home-button home-button-small home-wide-only"
          onClick={() => {
            onNotBuilt('Export is not built yet.');
          }}
        >
          <Icon d={HOME_PATHS.export} size={14} />
          Export
        </button>
        <span className="home-wide-only">
          <Dropdown
            className="home-button home-button-small"
            group="Columns"
            list="home-list home-list-right"
            button={
              <>
                <Icon d={HOME_PATHS.settings} size={14} />
                Edit columns
              </>
            }
          >
            {() =>
              COLUMNS.map((c) => (
                <label key={c.key}>
                  <input
                    type="checkbox"
                    checked={!off.includes(c.key)}
                    onChange={(event) => {
                      setOff(
                        event.target.checked ? off.filter((k) => k !== c.key) : [...off, c.key],
                      );
                    }}
                  />
                  {c.name}
                </label>
              ))
            }
          </Dropdown>
        </span>
      </div>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : (
        <>
          {cut && <CutWarning />}
          <div className="home-table">
            <table>
              <thead>
                <tr>
                  <SortHead name="Points" by="points" sort={sort} onSort={setSort} />
                  <th scope="col" data-column="parcel">
                    Parcel
                  </th>
                  {columns.map((c) =>
                    c.sort ? (
                      <SortHead
                        key={c.key}
                        name={c.name}
                        by={c.sort}
                        className={classOf(c)}
                        sort={sort}
                        onSort={setSort}
                      />
                    ) : (
                      <th key={c.key} scope="col" className={classOf(c)} data-column={c.key}>
                        {c.name}
                      </th>
                    ),
                  )}
                  <th scope="col" data-column="actions">
                    <span className="home-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {(whole ? found : found.slice(0, TOP)).map((ranked) => {
                  const { id, contractNo } = ranked.parcel;
                  return (
                    <tr key={id} className={id === picked ? 'home-picked' : undefined}>
                      <td className="home-strong">
                        <span className="home-points">
                          <span>{ranked.points}</span>
                          <span className="home-bar home-wide-only" aria-hidden="true">
                            <span style={{ width: `${String(ranked.points)}%` }} />
                          </span>
                        </span>
                      </td>
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={id === picked}
                          onClick={() => {
                            leaveTo(onOpen, id);
                          }}
                        >
                          {contractNo}
                        </button>
                      </th>
                      {columns.map((c) => (
                        <td key={c.key} className={classOf(c)}>
                          {c.cell(ranked)}
                        </td>
                      ))}
                      <td className="home-actions">
                        <Dropdown
                          className="home-dots"
                          label={`Actions for ${contractNo}`}
                          title="Actions"
                          group={`Actions for ${contractNo}`}
                          list="home-list home-list-right"
                          button={<Icon d={HOME_PATHS.more} fill />}
                        >
                          {(close) => (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  leaveTo(onShow, id);
                                }}
                              >
                                Show on the map
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  onNotBuilt('My list is not built yet.');
                                }}
                              >
                                Save to My list
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  leaveTo(onOpen, id);
                                }}
                              >
                                Open the parcel
                              </button>
                            </>
                          )}
                        </Dropdown>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {found.length === 0 && <p className="home-empty">No coming parcel matches.</p>}
        </>
      )}
    </>
  );

  return (
    <section ref={section} className="home-rankings" aria-label="Rankings">
      {table(false)}
      {phase === 'ready' && found.length > TOP && (
        <button type="button" className="home-link home-more" aria-haspopup="dialog" onClick={rise}>
          View all rankings
        </button>
      )}
      <Sheet
        open={all && phase === 'ready'}
        side="foot"
        label="All rankings"
        style={from}
        onClose={shut}
      >
        <button type="button" className="home-sheet-tab" onClick={shut}>
          <span className="home-hidden">Back to the page</span>
          <Icon d={HOME_PATHS.down} />
        </button>
        <div className="home-sheet-body">{table(true)}</div>
        <p className="home-note" role="status" hidden={note === null}>
          {note}
        </p>
      </Sheet>
    </section>
  );
}
