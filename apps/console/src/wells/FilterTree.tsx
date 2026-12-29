// The Wells layer's filters as a tree under its row in the column (F-502-1; the board "The layer's
// editor, version 2: eyes on the filters, a blue selection"). Each filter the workspace holds is a
// row with its summary, its menu and its eye; Status folds open to its seven groups and Operator to
// its operators, each ticked where it stands. The counts and the choices are the editor's own
// (EditLayer), taken over the same wells, so the two never disagree. Nothing here asks for anything.

import type { St37StatusClass } from '@grain/domain';
import { useRef, type ReactNode, type RefObject } from 'react';

import { CUT, NOT_READY } from './EditLayer';

import {
  fieldName,
  filterText,
  isEmpty,
  operatorOptions,
  poolFor,
  removeFilter,
  resolveFilters,
  setFilter,
  setFilterOff,
  statusOptions,
  type AppliedFilter,
  type FilterKind,
  type FilterOption,
  type WellFilter,
} from './filters';
import type { LimitFilter } from '../formations/limit';
import { SelectName, toneClass, toneOf, useSelection, type SelPath } from '../layers/selection';
import { count } from './format';
import { StatusMark } from './legendParts';
import { LayerEye } from './LayerEye';
import { MoreIcon, PopMenu } from './LayerMenu';
import type { WellsState } from './useWells';

/** At most this many operators stand under Operator; the rest are in the editor (the board). */
export const OPERATOR_ROWS = 6;

/** Where the editor is asked to open: a filter's page, or the list of fields to add one. */
export type EditAt = FilterKind | 'add';

/**
 * The operators drawn under Operator: every one ticked, then the others in the editor's order, six
 * rows in all (more where more are ticked).
 */
export function operatorRows<V>(
  options: readonly FilterOption<V>[],
  chosen: readonly V[],
): FilterOption<V>[] {
  const ticked = options.filter((o) => chosen.includes(o.value));
  const rest = options.filter((o) => !chosen.includes(o.value));
  return [...ticked, ...rest.slice(0, Math.max(0, OPERATOR_ROWS - ticked.length))];
}

/**
 * What a group's counts are of, said under its choices as the editor says it (F-502-1-R1-02): the
 * wells received for the view, those that pass the other filters where another narrows them, and
 * not every well in view where the answer was cut.
 */
function CountNote({ ready, narrowed }: { ready: WellsState | null; narrowed: boolean }) {
  const lines =
    ready?.phase !== 'ready'
      ? [NOT_READY]
      : [
          narrowed
            ? 'Counts are of the wells in view that pass the other filters.'
            : 'Counts are of the wells in view.',
          ...(ready.truncated ? [CUT] : []),
        ];
  return (
    <div className="tree-row tree-note">
      {lines.map((l) => (
        <span key={l} className="small quiet">
          {l}
        </span>
      ))}
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? 'tree-chevron open' : 'tree-chevron'}
      width="9"
      height="9"
      viewBox="0 0 10 10"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 1.5 7.5 5 3 8.5z" />
    </svg>
  );
}

export function FilterTree({
  state,
  filters,
  limit,
  today,
  layerOperators,
  open,
  onFold,
  onFilters,
  onEdit,
  onSaid,
  foldButton,
}: {
  state: WellsState;
  filters: readonly WellFilter[];
  limit: LimitFilter | null;
  today: string;
  layerOperators?: readonly (string | null)[] | undefined;
  /** The filters unfolded, by kind (this page's memory). */
  open: ReadonlySet<FilterKind>;
  onFold: (kind: FilterKind) => void;
  onFilters: (next: WellFilter[]) => void;
  /** Opens the editor at a filter's page or at "Add a filter"; given the button to come back to. */
  onEdit: (at: EditAt, opener: HTMLElement | null) => void;
  /** A line for the column's live region. */
  onSaid: (line: string) => void;
  /** The Wells row's fold button: where the focus goes when a filter's row is removed. */
  foldButton: RefObject<HTMLButtonElement | null>;
}) {
  const sel = useSelection();
  const ready = state.phase === 'ready' ? state : null;
  const wells = ready?.wells ?? [];
  // The editor's own expression: the filters as applied, with the Formations limit.
  const resolved = resolveFilters(filters, today);
  const applied: readonly AppliedFilter[] = limit ? [...resolved, limit] : resolved;
  const pool = (kind: FilterKind) => (ready ? poolFor(kind, applied, wells) : []);
  const list = [...filters];
  // Whether another filter, or the Formations limit, narrows the wells a group's counts are of.
  const narrows = (kind: FilterKind) => applied.some((f) => f.kind !== kind && !isEmpty(f));
  const shade = (path: SelPath) => toneClass(toneOf(sel?.selected ?? null, path));

  // An operator picked, then no longer among the rows drawn, is let go: the column lets go of any
  // selection no row shows (ColumnTree; F-502-1-D1-02).
  const operator = filters.find((f) => f.kind === 'operator');
  const opRows =
    operator && open.has('operator')
      ? operatorRows(
          operatorOptions(pool('operator'), [...operator.values, ...(layerOperators ?? [])]),
          operator.values,
        )
      : [];

  return (
    <div className="filter-tree" role="group" aria-label="Filters of Wells">
      {list.map((f) => (
        <FilterRows
          key={f.kind}
          filter={f}
          filters={list}
          open={open.has(f.kind)}
          onFold={() => {
            onFold(f.kind);
          }}
          onFilters={onFilters}
          onEdit={onEdit}
          onSaid={onSaid}
          foldButton={foldButton}
          shade={shade}
          counts={ready !== null}
          note={<CountNote ready={ready} narrowed={narrows(f.kind)} />}
          statusRows={f.kind === 'status' ? statusOptions(pool('status')) : []}
          opRows={f.kind === 'operator' ? opRows : []}
          opTotal={
            f.kind === 'operator'
              ? operatorOptions(pool('operator'), [...f.values, ...(layerOperators ?? [])]).length
              : 0
          }
        />
      ))}
      <div className="tree-row tree-add">
        <button
          type="button"
          className="tree-add-button"
          onClick={(e) => {
            onEdit('add', e.currentTarget);
          }}
        >
          <svg width="11" height="11" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
            <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.7" />
          </svg>
          Add a filter
        </button>
      </div>
    </div>
  );
}

function FilterRows({
  filter,
  filters,
  open,
  onFold,
  onFilters,
  onEdit,
  onSaid,
  foldButton,
  shade,
  counts,
  statusRows,
  opRows,
  opTotal,
  note,
}: {
  /** What the counts under it are of (F-502-1-R1-02). */
  note: ReactNode;
  filter: WellFilter;
  filters: WellFilter[];
  open: boolean;
  onFold: () => void;
  onFilters: (next: WellFilter[]) => void;
  onEdit: (at: EditAt, opener: HTMLElement | null) => void;
  onSaid: (line: string) => void;
  foldButton: RefObject<HTMLButtonElement | null>;
  shade: (path: SelPath) => string;
  /** Whether the wells are loaded, so the counts can be given. */
  counts: boolean;
  statusRows: FilterOption<St37StatusClass>[];
  opRows: FilterOption<string | null>[];
  /** Every operator the editor offers, before the cap of six. */
  opTotal: number;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const name = fieldName(filter.kind);
  const on = filter.off !== true;
  const path: SelPath = ['wells', filter.kind];
  const foldable = filter.kind !== 'spud';
  const tick = <V,>(values: readonly V[], v: V): V[] =>
    values.includes(v) ? values.filter((x) => !Object.is(x, v)) : [...values, v];
  return (
    <>
      <div className={`tree-row tree-filter${on ? '' : ' off'}${shade(path)}`}>
        {foldable ? (
          <button
            type="button"
            className="ib ib-small tree-fold"
            aria-expanded={open}
            aria-label={open ? `Fold the choices of ${name}` : `Show the choices of ${name}`}
            onClick={onFold}
          >
            <Chevron open={open} />
          </button>
        ) : (
          <span className="tree-fold" />
        )}
        <SelectName path={path} className="tree-name">
          <span className="tree-title">{name}</span>
          <span className="small quiet tree-summary">
            {on ? filterText(filter) : `Off · ${filterText(filter)}`}
          </span>
        </SelectName>
        <PopMenu
          id={`filter-menu-${filter.kind}`}
          label={`More for the ${name} filter`}
          opener={opener}
          button={<MoreIcon />}
          items={() => [
            {
              name: 'Edit the filter',
              keepFocus: true,
              act: () => {
                onEdit(filter.kind, opener.current);
              },
            },
            {
              name: 'Remove the filter',
              danger: true,
              keepFocus: true,
              act: () => {
                onFilters(removeFilter(filters, filter.kind));
                onSaid(`${name} filter removed`);
                // Its own row goes: the focus goes to the Wells row's fold (F-502-1-D1-05).
                foldButton.current?.focus();
              },
            },
          ]}
        />
        <LayerEye
          name={`the ${name} filter`}
          label={`Apply the ${name} filter`}
          on={on}
          onToggle={() => {
            onFilters(setFilterOff(filters, filter.kind, on));
            onSaid(on ? `${name} filter off` : `${name} filter on`);
          }}
        />
      </div>
      {open &&
        filter.kind === 'status' &&
        statusRows.map((o) => (
          <div
            key={o.value}
            className={`tree-row tree-choice${shade(['wells', 'status', o.value])}`}
          >
            <input
              type="checkbox"
              aria-label={o.name}
              checked={filter.values.includes(o.value)}
              onChange={() => {
                onFilters(
                  setFilter(filters, { kind: 'status', values: tick(filter.values, o.value) }),
                );
              }}
            />
            <SelectName path={['wells', 'status', o.value]} className="tree-name tree-choice-name">
              <StatusMark status={o.value} />
              <span className="tree-title">{o.name}</span>
              {counts && <span className="small quiet num">{count(o.count)}</span>}
            </SelectName>
          </div>
        ))}
      {open && filter.kind === 'status' && note}
      {open && filter.kind === 'operator' && (
        <>
          {opRows.map((o, i) => (
            <div
              key={o.value ?? `none-${String(i)}`}
              className={`tree-row tree-choice${shade(['wells', 'operator', o.value])}`}
            >
              <input
                type="checkbox"
                aria-label={o.name}
                checked={filter.values.includes(o.value)}
                onChange={() => {
                  onFilters(
                    setFilter(filters, { kind: 'operator', values: tick(filter.values, o.value) }),
                  );
                }}
              />
              <SelectName
                path={['wells', 'operator', o.value]}
                className="tree-name tree-choice-name"
              >
                <span className="tree-title" title={o.name}>
                  {o.name}
                </span>
                {counts && <span className="small quiet num">{count(o.count)}</span>}
              </SelectName>
            </div>
          ))}
          {opTotal > opRows.length && (
            <div className="tree-row tree-more">
              <button
                type="button"
                className="tree-more-button"
                onClick={(e) => {
                  onEdit('operator', e.currentTarget);
                }}
              >
                All {count(opTotal)} operators
              </button>
            </div>
          )}
          {note}
        </>
      )}
    </>
  );
}
