// "Edit the layer" (F-456-6; the board's flyout): the wells layer's filters by spud date, status
// and operator. Every count is taken over the wells of the answer held, and withheld while there
// is none (F-456-6-D1-03); the filters stay editable all the same. Nothing here asks for anything.

import type { St37StatusClass } from '@grain/domain';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { WellRow } from './answer';

import {
  FILTER_FIELDS,
  applyFilters,
  SPUD_PRESETS,
  backwards,
  calendarDate,
  dateWords,
  emptyFilter,
  fieldName,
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
import {
  BOTTOMS_LOOKS,
  DEFAULT_HOLES_LOOK,
  DEFAULT_LATERALS_LOOK,
  HOLE_COLOURS,
  HOLE_SIZES,
  LATERAL_COLOURS,
  LINE_WIDTHS,
  bottomsLookOf,
} from './look';
import { LookSettings, Picker, colourName } from './LookSettings';
import { SymbolSwitches } from './SymbolSwitches';

/** A page of the editor: the layer's, the list of fields to filter by, or a filter's own. */
export type Page = 'layer' | 'add' | FilterKind;

export const NOT_READY = 'Counts show once the wells in view have loaded.';
export const CUT = 'Not every well in view is shown; counts are of the wells received.';

export function EditLayer({
  state,
  madeUp,
  filters,
  limit = null,
  onFilters,
  onClose,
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
  /**
   * Against the column's right edge, as the board draws it: opened by "Add & filter" in the place of
   * "Add a layer", or from the layer's row while the column is on show (F-505).
   */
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
  /** The workspace's date, for the presets and their counts (F-499-1-D1-01). */
  today?: string | undefined;
  /** Every operator of the whole layer, offered at 0 where the view holds none of its wells. */
  layerOperators?: readonly (string | null)[] | undefined;
  /** How the wells are drawn, and the way to change it (F-475-3). */
  display: WellsDisplay;
  onDisplay: (next: WellsDisplay) => void;
}) {
  const [page, setPage] = useState<Page>(startPage);
  const holesLook = display.holesLook ?? DEFAULT_HOLES_LOOK;
  const lateralsLook = display.lateralsLook ?? DEFAULT_LATERALS_LOOK;
  const bottomsLook = bottomsLookOf(display.bottomsLook);
  // The sections' folds, the editor's own (F-502-2a): open as on the board.
  const [open, setOpen] = useState({ holes: true, laterals: true, bottoms: true, zoom: false });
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
  // The display key counts what the map and the legend show: the wells past every filter and the
  // Formations layer's limit (F-502-2a-R1-01).
  const shownWells = ready ? applyFilters(applied, wells) : null;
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
            <Section
              title="Surface holes"
              hint={display.holes ? colourName(holesLook.colour) : 'Hidden'}
              open={open.holes}
              onFold={() => {
                setOpen({ ...open, holes: !open.holes });
              }}
              on={display.holes}
              switchName={display.holes ? 'Hide the surface holes' : 'Show the surface holes'}
              onSwitch={() => {
                onDisplay({ ...display, holes: !display.holes });
              }}
            >
              <LookSettings
                title="Surface holes"
                look={holesLook}
                fallback={DEFAULT_HOLES_LOOK}
                range={HOLE_SIZES}
                colours={HOLE_COLOURS}
                switches={
                  <SymbolSwitches
                    wells={shownWells}
                    hidden={display.hiddenSymbols ?? []}
                    onHidden={(hiddenSymbols) => {
                      onDisplay({ ...display, hiddenSymbols });
                    }}
                    label="Surface holes by symbol, in the editor"
                  />
                }
                sizeName="Size"
                wells={shownWells}
                status={status}
                onLook={(next) => {
                  onDisplay({ ...display, holesLook: next });
                }}
              />
            </Section>
            <Section
              title="Laterals"
              hint={display.laterals ? colourName(lateralsLook.colour) : 'Hidden'}
              open={open.laterals}
              onFold={() => {
                setOpen({ ...open, laterals: !open.laterals });
              }}
              on={display.laterals}
              switchName={display.laterals ? 'Hide the laterals' : 'Show the laterals'}
              onSwitch={() => {
                onDisplay({ ...display, laterals: !display.laterals });
              }}
            >
              <LookSettings
                title="Laterals"
                look={lateralsLook}
                fallback={DEFAULT_LATERALS_LOOK}
                range={LINE_WIDTHS}
                colours={LATERAL_COLOURS}
                sizeName="Line width"
                keyOnly
                onLook={(next) => {
                  onDisplay({ ...display, lateralsLook: next });
                }}
              />
              <label className="fly-check sec-check">
                <input
                  type="checkbox"
                  checked={display.planned}
                  onChange={() => {
                    onDisplay({ ...display, planned: !display.planned });
                  }}
                />
                <span className="fly-switch-text">
                  <span>Planned legs, dashed</span>
                  <span className="small quiet">
                    Dashed, from the surface hole to the planned bottom hole, where a well has no
                    drilled path.
                  </span>
                </span>
              </label>
            </Section>
            <Section
              title="Bottom holes"
              hint={
                display.laterals && display.bottoms === true
                  ? (BOTTOMS_LOOKS.find((b) => b.key === bottomsLook)?.name ?? '')
                  : 'Off'
              }
              open={open.bottoms}
              onFold={() => {
                setOpen({ ...open, bottoms: !open.bottoms });
              }}
              on={display.bottoms === true}
              switchName={
                display.bottoms === true ? 'Hide the bottom holes' : 'Show the bottom holes'
              }
              onSwitch={() => {
                onDisplay({ ...display, bottoms: display.bottoms !== true });
              }}
            >
              <div className="sec-setting">
                <span className="small quiet">Draw bottom holes as</span>
                <Picker
                  label="Draw bottom holes as"
                  groups={[{ name: 'Bottom hole', items: BOTTOMS_LOOKS }]}
                  value={bottomsLook}
                  onPick={(next) => {
                    // A look chosen is a look wanted: with the laterals on, the bottom holes come
                    // on with it, as on the board (F-512-R1-03).
                    onDisplay({
                      ...display,
                      bottomsLook: next,
                      bottoms: display.laterals ? true : display.bottoms === true,
                    });
                  }}
                />
                {!display.laterals && (
                  <span className="small quiet">Drawn only with the laterals.</span>
                )}
              </div>
            </Section>
            <Section
              title="Zoomed out"
              hint="Shading"
              open={open.zoom}
              onFold={() => {
                setOpen({ ...open, zoom: !open.zoom });
              }}
            >
              <label className="fly-check sec-check">
                <input
                  type="checkbox"
                  checked={display.shade}
                  onChange={() => {
                    onDisplay({ ...display, shade: !display.shade });
                  }}
                />
                <span className="fly-switch-text">
                  <span>Shade where wells are dense</span>
                  <span className="small quiet">
                    When zoomed out, the dots give way to shading.
                  </span>
                </span>
              </label>
            </Section>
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
          <span className={page === 'layer' ? 'small quiet sec-date' : 'small quiet'}>
            {wellsDate(state, madeUp)}
          </span>
        )}
      </div>
    </section>
  );
}

/** A section of the layer's page (F-502-2a; the board's): a fold, its title and hint, its switch. */
function Section({
  title,
  hint,
  open,
  onFold,
  on,
  switchName,
  onSwitch,
  children,
}: {
  title: string;
  hint: string;
  open: boolean;
  onFold: () => void;
  /** Its switch's state; a section without one is always on. */
  on?: boolean;
  switchName?: string;
  onSwitch?: () => void;
  children: ReactNode;
}) {
  const body = `sec-body-${title.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className={on === false ? 'sec off' : 'sec'}>
      <div className="sec-head">
        <button
          type="button"
          className="sec-fold"
          aria-expanded={open}
          aria-controls={open ? body : undefined}
          onClick={onFold}
        >
          <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M3 1.5 7.5 5 3 8.5z" fill="currentColor" />
          </svg>
          <span className="sec-title">{title}</span>
          <span className="small quiet sec-hint">{hint}</span>
        </button>
        {on !== undefined && onSwitch && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={switchName}
            title={switchName}
            className="switch"
            onClick={onSwitch}
          >
            <span className="track">
              <span className="knob" />
            </span>
          </button>
        )}
      </div>
      {open && (
        <div className="sec-body" id={body}>
          {children}
        </div>
      )}
    </div>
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
