// "Edit the layer" (F-456-6; the board's flyout): the wells layer's filters by spud date, status
// and operator. Every count is taken over the wells of the answer held, and withheld while there
// is none (F-456-6-D1-03); the filters stay editable all the same. Nothing here asks for anything.

import type { St37StatusClass } from '@grain/domain';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { WellRow } from './answer';

import {
  FILTER_FIELDS,
  SPUD_PRESETS,
  backwards,
  calendarDate,
  dateWords,
  emptyFilter,
  fieldName,
  filterText,
  isEmpty,
  isOff,
  albertaToday,
  operatorOptions,
  poolFor,
  removeFilter,
  resolveFilters,
  setFilter,
  spudCounts,
  spudRange,
  statusOptions,
  type AppliedFilter,
  type FilterKind,
  type FilterOption,
  type SpudFilter,
  type WellFilter,
} from './filters';
import type { LimitFilter } from '../formations/limit';
import { count } from './format';
import { StatusMark, wellsDate } from './legendParts';
import type { WellsDisplay } from './mapLayer';
import type { WellsState } from './useWells';

/** A page of the editor: the layer's, the list of fields to filter by, or a filter's own. */
export type Page = 'layer' | 'add' | FilterKind;

export const NOT_READY = 'Counts show once the wells in view have loaded.';
export const CUT = 'Not every well in view is shown; counts are of the wells received.';

function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="m3.5 2 3 3-3 3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function EditLayer({
  state,
  madeUp,
  filters,
  limit = null,
  onFilters,
  onClose,
  onNotBuilt,
  today = albertaToday(),
  layerOperators,
  display,
  onDisplay,
  startPage = 'layer',
  attached = false,
  onBack,
}: {
  /**
   * The page it opens on: "Add a filter" when opened by "Add & filter" (F-481-1), a filter's own when
   * opened from its row in the column (F-502-1).
   */
  startPage?: Page;
  /** Drawn in the place of "Add a layer", against the column, as the board's "Add & filter". */
  attached?: boolean;
  /** Back from the page it opened on, where that leads elsewhere (to "Add a layer"). */
  onBack?: (() => void) | undefined;
  state: WellsState;
  madeUp: boolean;
  filters: readonly WellFilter[];
  /** The limit the Formations layer's ticks make, counted with the filters, never edited here. */
  limit?: LimitFilter | null;
  onFilters: (next: WellFilter[]) => void;
  onClose: () => void;
  onNotBuilt: (text: string) => void;
  /** The workspace's date, for the presets and their counts (F-499-1-D1-01). */
  today?: string | undefined;
  /** Every operator of the whole layer, offered at 0 where the view holds none of its wells. */
  layerOperators?: readonly (string | null)[] | undefined;
  /** How the wells are drawn, and the way to change it (F-475-3). */
  display: WellsDisplay;
  onDisplay: (next: WellsDisplay) => void;
}) {
  const [page, setPage] = useState<Page>(startPage);
  const heading = useRef<HTMLHeadingElement>(null);
  // A page left because its filter went elsewhere (its row in the column) does not take the focus
  // from where that removal put it (F-502-1-D1-05).
  const quiet = useRef(false);
  useEffect(() => {
    if (quiet.current) {
      quiet.current = false;
      return;
    }
    heading.current?.focus();
  }, [page]);
  // A filter's page whose filter is gone leads back to the layer's page (F-502-1-D1-05).
  const gone = page !== 'layer' && page !== 'add' && !filters.some((f) => f.kind === page);
  useEffect(() => {
    if (!gone) return;
    quiet.current = true;
    setPage('layer');
  }, [gone]);

  const ready = state.phase === 'ready' ? state : null;
  const wells = useMemo(() => ready?.wells ?? [], [ready]);
  const filter = page === 'layer' || page === 'add' ? null : filters.find((f) => f.kind === page);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  const status = ready ? (ready.truncated ? CUT : null) : NOT_READY;
  /** True when another filter narrows the wells a page's counts are taken over. */
  // The limit the Formations layer's ticks make counts with the other filters (F-475-5b).
  const applied: readonly AppliedFilter[] = resolveFilters(
    limit ? [...filters, limit] : filters,
    today,
  );
  const others = (kind: FilterKind) => applied.some((f) => f.kind !== kind && !isEmpty(f));
  const title = page === 'layer' ? 'Wells' : page === 'add' ? 'Add a filter' : fieldName(page);

  return (
    <section
      className={attached ? 'edit-layer attached' : 'edit-layer glass'}
      aria-labelledby="edit-layer-title"
      onKeyDown={onKeyDown}
    >
      <div className="fly-head">
        {page !== 'layer' && (
          <button
            type="button"
            className="ib"
            aria-label={
              page !== 'add'
                ? 'Back to the filters'
                : startPage === 'add' && onBack
                  ? 'Back to Add a layer'
                  : 'Back to the layer'
            }
            onClick={() => {
              // A filter's settings lead back to the list of filters (F-499); the list, to where it
              // was opened from.
              if (page !== 'add') setPage('add');
              else if (startPage === 'add' && onBack) onBack();
              else setPage('layer');
            }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M8.5 3 4.5 7l4 4" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        )}
        <div className="fly-title">
          <span className="small quiet">{page === 'layer' ? 'Edit the layer' : 'Wells'}</span>
          <h2 id="edit-layer-title" ref={heading} tabIndex={-1}>
            {title}
          </h2>
        </div>
        <button type="button" className="ib" aria-label="Close" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="m3 3 8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      <div className="fly-body">
        {page === 'layer' && (
          <>
            <div className="fly-setting">
              <span className="small quiet" id="show-as-label">
                Show on the map as
              </span>
              <div role="group" aria-labelledby="show-as-label" className="seg">
                {(['dots', 'legs'] as const).map((way) => (
                  <button
                    key={way}
                    type="button"
                    aria-pressed={display.showAs === way}
                    onClick={() => {
                      if (display.showAs !== way) onDisplay({ ...display, showAs: way });
                    }}
                  >
                    {way === 'dots' ? 'Dots' : 'Legs'}
                  </button>
                ))}
              </div>
              <span className="small quiet">
                {display.showAs === 'dots'
                  ? 'One dot at each well’s surface hole.'
                  : 'Each leg’s line from the zoom where it can be seen, a dot at its surface hole.'}
              </span>
            </div>
            <div className="fly-setting fly-switch-row">
              <span className="fly-switch-text">
                <span>Shading when zoomed out</span>
                <span className="small quiet">
                  {display.shade
                    ? 'Zoomed out, a soft shading where wells are dense. It gives way to the wells as you zoom in.'
                    : 'Zoomed out, each well stays a small dot.'}
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={display.shade}
                aria-label="Shading when zoomed out"
                className="switch"
                onClick={() => {
                  onDisplay({ ...display, shade: !display.shade });
                }}
              >
                <span className="track">
                  <span className="knob" />
                </span>
              </button>
            </div>
            {display.showAs === 'legs' && (
              <div className="fly-setting fly-switch-row">
                <span className="fly-switch-text">
                  <span>Planned lines</span>
                  <span className="small quiet">
                    Dashed, from the surface hole to the planned bottom hole, where a well has no
                    drilled path.
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={display.planned}
                  aria-label="Planned lines"
                  className="switch"
                  onClick={() => {
                    onDisplay({ ...display, planned: !display.planned });
                  }}
                >
                  <span className="track">
                    <span className="knob" />
                  </span>
                </button>
              </div>
            )}
            <div className="fly-rows">
              {filters.map((f) => (
                <button
                  key={f.kind}
                  type="button"
                  className="fly-row"
                  onClick={() => {
                    setPage(f.kind);
                  }}
                >
                  <span className="fly-row-text">
                    <span className="small quiet">{fieldName(f.kind)}</span>
                    <span className="fly-row-value">
                      {isOff(f) ? `Off · ${filterText(f)}` : filterText(f)}
                    </span>
                  </span>
                  <Chevron />
                </button>
              ))}
              <button
                type="button"
                className="fly-row"
                onClick={() => {
                  onNotBuilt('Choosing a colour is not built yet.');
                }}
              >
                <span className="fly-row-text">
                  <span className="small quiet">Colour</span>
                  <span className="fly-row-value">By status</span>
                </span>
                <Chevron />
              </button>
              <button
                type="button"
                className="fly-add"
                onClick={() => {
                  setPage('add');
                }}
              >
                <svg width="11" height="11" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.7" />
                </svg>
                Add a filter
              </button>
            </div>
          </>
        )}

        {page === 'add' && (
          <FilterList
            group="Wells"
            onPick={(kind) => {
              // One in use opens its own settings; a new one is added, keeping every well, and opened.
              if (!filters.some((f) => f.kind === kind))
                onFilters(setFilter(filters, emptyFilter(kind)));
              setPage(kind);
            }}
          />
        )}

        {filter && (
          <>
            {isOff(filter) && (
              <p className="small quiet">
                This filter is off: its choices are kept, and it narrows nothing.
              </p>
            )}
            {status && <p className="small quiet">{status}</p>}
            {ready && others(filter.kind) && (
              <p className="small quiet">Counts are of the wells that pass the other filters.</p>
            )}
            {filter.kind === 'spud' ? (
              <SpudPage
                filter={filter}
                pool={ready ? poolFor('spud', applied, wells) : null}
                narrowed={others('spud')}
                off={isOff(filter)}
                today={today}
                onChange={(f) => {
                  onFilters(setFilter(filters, f));
                }}
              />
            ) : filter.kind === 'status' ? (
              <TickList<St37StatusClass>
                label="Status"
                search="Search statuses"
                options={statusOptions(ready ? poolFor('status', applied, wells) : [])}
                chosen={filter.values}
                counts={ready !== null}
                mark={(s) => <StatusMark status={s} />}
                onChange={(values) => {
                  onFilters(setFilter(filters, { kind: 'status', values }));
                }}
              />
            ) : (
              <TickList<string | null>
                label="Operator"
                search="Search operators"
                options={operatorOptions(ready ? poolFor('operator', applied, wells) : [], [
                  ...filter.values,
                  ...(layerOperators ?? []),
                ])}
                chosen={filter.values}
                counts={ready !== null}
                onChange={(values) => {
                  onFilters(setFilter(filters, { kind: 'operator', values }));
                }}
              />
            )}
            <button
              type="button"
              className="fly-remove"
              onClick={() => {
                onFilters(removeFilter(filters, filter.kind));
                setPage('layer');
              }}
            >
              Remove this filter
            </button>
          </>
        )}
        {/* The date and the made-up label stay beside every count (F-456-6-R1-02). */}
        {state.phase === 'ready' && page !== 'add' && (
          <span className="small quiet">{wellsDate(state, madeUp)}</span>
        )}
      </div>
    </section>
  );
}

function SpudPage({
  filter,
  pool,
  narrowed,
  off,
  today,
  onChange,
}: {
  /** Turned off by its eye: what it would do is said as what it would do (F-502-1-R1-01). */
  off: boolean;
  filter: SpudFilter;
  /** The wells the other filters let through, or null while no answer is held. */
  pool: readonly WellRow[] | null;
  /** Another filter narrows the pool, so it is not every well received (F-456-6-R1-01). */
  narrowed: boolean;
  today: string;
  onChange: (f: WellFilter) => void;
}) {
  // A date the filter cannot compare is not applied, and said, never taken for a cleared end
  // (F-499-1-D1-04).
  const [refused, setRefused] = useState<'From' | 'To' | null>(null);
  const shown = spudRange(filter, today);
  const preset = SPUD_PRESETS.find((p) => p.key === filter.preset) ?? null;
  const date = (label: 'From' | 'To') => (
    <input
      type="date"
      aria-label={label}
      className="num"
      value={(label === 'From' ? shown.from : shown.to) ?? ''}
      onChange={(e) => {
        const raw = e.target.value;
        // A browser gives an empty value for a date half typed: that is refused, not a cleared end.
        const v = raw === '' ? null : calendarDate(raw);
        if ((raw !== '' && v === null) || (raw === '' && e.target.validity.badInput)) {
          setRefused(label);
          return;
        }
        setRefused(null);
        // A date typed in turns a preset into its dates, the other end kept as shown.
        onChange({
          ...filter,
          preset: null,
          from: label === 'From' ? v : shown.from,
          to: label === 'To' ? v : shown.to,
        });
      }}
    />
  );
  const n = pool ? spudCounts(filter, pool, today) : null;
  const empty = isEmpty(filter);
  return (
    <>
      <div className="dates">
        {date('From')}
        <span className="quiet">to</span>
        {date('To')}
      </div>
      {preset && <p className="small quiet">{preset.name} moves with today’s date.</p>}
      {refused && (
        <p className="small" role="status">
          That {refused === 'From' ? 'start' : 'end'} date cannot be used: enter a day, a month and
          a four-digit year.
        </p>
      )}
      {backwards(filter) && filter.from && filter.to && (
        <p className="small" role="status">
          No day is both from {dateWords(filter.from)} and to {dateWords(filter.to)}, so no well
          {off ? ' would be kept once it is on.' : ' is kept.'}
        </p>
      )}
      <label className="fly-check">
        <input
          type="checkbox"
          checked={filter.noNull}
          disabled={empty}
          aria-describedby={empty ? 'spud-null-note' : undefined}
          onChange={() => {
            onChange({ ...filter, noNull: !filter.noNull });
          }}
        />
        Leave out wells with no spud date
      </label>
      {empty && (
        <p className="small quiet" id="spud-null-note">
          With no dates and no preset every well is kept; this applies once one is set.
        </p>
      )}
      <fieldset className="presets">
        <legend>Preset date ranges</legend>
        {SPUD_PRESETS.map((p) => (
          <label key={p.key} className="tick preset">
            <input
              type="radio"
              name="spud-preset"
              checked={filter.preset === p.key}
              onChange={() => {
                setRefused(null);
                onChange({ ...filter, preset: p.key, from: null, to: null });
              }}
            />
            <span>{p.name}</span>
          </label>
        ))}
      </fieldset>
      {n && (
        <p className="small quiet num">
          {off ? 'On, it would keep ' : ''}
          {count(n.kept)} of {count(n.of)}{' '}
          {narrowed ? 'wells that pass the other filters.' : 'wells received.'}{' '}
          {n.noDate > 0 &&
            !empty &&
            (filter.noNull || backwards(filter)
              ? `${count(n.noDate)} have no spud date (a well not yet drilled has none), so they ${off ? 'would be' : 'are'} left out.`
              : `${count(n.noDate)} have no spud date (a well not yet drilled has none) and are kept.`)}
        </p>
      )}
    </>
  );
}

/** "Add a filter" (F-499): a search, the layer's name, and its filters by name only. */
function FilterList({ group, onPick }: { group: string; onPick: (kind: FilterKind) => void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const found = FILTER_FIELDS.filter((x) => !q || x.name.toLowerCase().includes(q));
  return (
    <>
      <SearchBox label="Search for a filter" value={query} onChange={setQuery} />
      <div className="filter-list">
        <h3 className="filter-group">{group}</h3>
        <ul aria-label="Filters">
          {found.map((x) => (
            <li key={x.kind}>
              <button
                type="button"
                className="filter-row"
                onClick={() => {
                  onPick(x.kind);
                }}
              >
                {x.name}
              </button>
            </li>
          ))}
          {found.length === 0 && (
            <li className="add-row-none quiet">Nothing matches. Try another word.</li>
          )}
        </ul>
      </div>
    </>
  );
}

/** The longest search kept: the input refuses more. */
const SEARCH_MAX = 100;

function SearchBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="add-layer-search">
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="7" cy="7" r="4.5" />
        <path d="m10.5 10.5 3.5 3.5" />
      </svg>
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={SEARCH_MAX}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </label>
  );
}

function TickList<V extends string | null>({
  label,
  search,
  options,
  chosen,
  counts,
  mark,
  onChange,
}: {
  label: string;
  /** The search box's words, above the list (F-499). */
  search: string;
  options: FilterOption<V>[];
  chosen: readonly V[];
  counts: boolean;
  mark?: (v: NonNullable<V>) => ReactNode;
  onChange: (values: V[]) => void;
}) {
  // The search narrows the rows shown, never the filter: a value ticked stays ticked when hidden.
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options;
  return (
    <>
      <SearchBox label={search} value={query} onChange={setQuery} />
      <div className="tick-head">
        <span className="small quiet num">
          {chosen.length ? `${count(chosen.length)} chosen` : 'All shown'}
        </span>
        <button
          type="button"
          className="fly-text-button"
          disabled={chosen.length === 0}
          onClick={() => {
            onChange([]);
          }}
        >
          Clear
        </button>
      </div>
      <fieldset className="tick-list">
        <legend className="visually-hidden">{label}</legend>
        {counts && options.length === 0 && (
          <p className="small quiet">No operator among the wells received.</p>
        )}
        {options.length > 0 && shown.length === 0 && (
          <p className="small quiet">Nothing matches. Try another word.</p>
        )}
        {shown.map((o) => {
          const on = chosen.includes(o.value);
          return (
            <label key={o.value ?? '\u0000none'} className="tick">
              <input
                type="checkbox"
                checked={on}
                onChange={() => {
                  onChange(on ? chosen.filter((v) => v !== o.value) : [...chosen, o.value]);
                }}
              />
              {mark && o.value !== null ? mark(o.value) : <span />}
              <span>{o.name}</span>
              <span className="num quiet">{counts ? count(o.count) : ''}</span>
            </label>
          );
        })}
      </fieldset>
      <p className="small quiet">Nothing ticked means all of them.</p>
    </>
  );
}
