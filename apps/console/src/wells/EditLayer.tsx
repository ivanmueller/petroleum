// "Edit the layer" (F-456-6; the board's flyout): the wells layer's filters by spud date, status
// and operator. Every count is taken over the wells of the answer held, and withheld while there
// is none (F-456-6-D1-03); the filters stay editable all the same. Nothing here asks for anything.

import type { St37StatusClass } from '@grain/domain';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { WellRow } from './answer';

import {
  FILTER_FIELDS,
  backwards,
  emptyFilter,
  fieldName,
  filterText,
  isEmpty,
  operatorOptions,
  poolFor,
  removeFilter,
  setFilter,
  spudCounts,
  statusOptions,
  yearOptions,
  type AppliedFilter,
  type FilterKind,
  type FilterOption,
  type WellFilter,
} from './filters';
import type { LimitFilter } from '../formations/limit';
import { count } from './format';
import { StatusMark, wellsDate } from './legendParts';
import type { WellsDisplay } from './mapLayer';
import type { WellsState } from './useWells';

type Page = 'layer' | 'add' | FilterKind;

const NOT_READY = 'Counts show once the wells in view have loaded.';
const CUT = 'Not every well in view is shown; counts are of the wells received.';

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
  thisYear = new Date().getFullYear(),
  layerOperators,
  display,
  onDisplay,
  startPage = 'layer',
  attached = false,
  onBack,
}: {
  /** The page it opens on: "Add a filter" when opened by "Add & filter" (F-481-1). */
  startPage?: 'layer' | 'add';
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
  thisYear?: number;
  /** Every operator of the whole layer, offered at 0 where the view holds none of its wells. */
  layerOperators?: readonly (string | null)[] | undefined;
  /** How the wells are drawn, and the way to change it (F-475-3). */
  display: WellsDisplay;
  onDisplay: (next: WellsDisplay) => void;
}) {
  const [page, setPage] = useState<Page>(startPage);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [page]);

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
  const applied: readonly AppliedFilter[] = limit ? [...filters, limit] : filters;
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
            aria-label={page === startPage && onBack ? 'Back to Add a layer' : 'Back to the layer'}
            onClick={() => {
              if (page === startPage && onBack) onBack();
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
                    <span className="fly-row-value">{filterText(f)}</span>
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
          <div className="fly-rows">
            {FILTER_FIELDS.filter((x) => !filters.some((f) => f.kind === x.kind)).map((x) => (
              <button
                key={x.kind}
                type="button"
                className="fly-field"
                onClick={() => {
                  onFilters(setFilter(filters, emptyFilter(x.kind)));
                  setPage(x.kind);
                }}
              >
                <span className="fly-field-name">{x.name}</span>
                <span className="small quiet">{x.what}</span>
              </button>
            ))}
            {filters.length >= FILTER_FIELDS.length && (
              <p className="quiet fly-pad">Every filter is in use.</p>
            )}
          </div>
        )}

        {filter && (
          <>
            {status && <p className="small quiet">{status}</p>}
            {ready && others(filter.kind) && (
              <p className="small quiet">Counts are of the wells that pass the other filters.</p>
            )}
            {filter.kind === 'spud' ? (
              <SpudPage
                filter={filter}
                pool={ready ? poolFor('spud', applied, wells) : null}
                narrowed={others('spud')}
                years={yearOptions(thisYear, wells, [filter.from, filter.to])}
                onChange={(f) => {
                  onFilters(setFilter(filters, f));
                }}
              />
            ) : filter.kind === 'status' ? (
              <TickList<St37StatusClass>
                label="Status"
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
  years,
  onChange,
}: {
  filter: Extract<WellFilter, { kind: 'spud' }>;
  /** The wells the other filters let through, or null while no answer is held. */
  pool: readonly WellRow[] | null;
  /** Another filter narrows the pool, so it is not every well received (F-456-6-R1-01). */
  narrowed: boolean;
  years: number[];
  onChange: (f: WellFilter) => void;
}) {
  const year = (v: string): number | null => (v === 'any' ? null : Number(v));
  const select = (label: 'From' | 'To', value: number | null, set: (v: number | null) => void) => (
    <select
      aria-label={label}
      value={value === null ? 'any' : String(value)}
      onChange={(e) => {
        set(year(e.target.value));
      }}
    >
      <option value="any">Any</option>
      {years.map((y) => (
        <option key={y} value={String(y)}>
          {y}
        </option>
      ))}
    </select>
  );
  const n = pool ? spudCounts(filter, pool) : null;
  return (
    <>
      <div className="years">
        {select('From', filter.from, (from) => {
          onChange({ ...filter, from });
        })}
        <span className="quiet">to</span>
        {select('To', filter.to, (to) => {
          onChange({ ...filter, to });
        })}
      </div>
      {backwards(filter) && (
        <p className="small" role="status">
          No year is both from {filter.from} and to {filter.to}, so no well is kept.
        </p>
      )}
      {n && (
        <p className="small quiet num">
          {count(n.kept)} of {count(n.of)}{' '}
          {narrowed ? 'wells that pass the other filters.' : 'wells received.'}{' '}
          {n.noYear > 0 &&
            `${count(n.noYear)} have no spud date (a well not yet drilled has none), so a year leaves them out.`}
        </p>
      )}
    </>
  );
}

function TickList<V extends string | null>({
  label,
  options,
  chosen,
  counts,
  mark,
  onChange,
}: {
  label: string;
  options: FilterOption<V>[];
  chosen: readonly V[];
  counts: boolean;
  mark?: (v: NonNullable<V>) => ReactNode;
  onChange: (values: V[]) => void;
}) {
  return (
    <>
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
        {options.map((o) => {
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
