// The Wells layer's table (F16; F-456-7), under the map as the board draws it. It keeps nothing of
// its own: each render derives its rows from the one answer the wells layer holds for the view
// ("In view") or from the source's whole layer ("All", only where the source holds it all: the
// made-up records), then the layer's filters, then the search. The search and the mode live in
// this component's memory and go when the table closes; nothing is sent anywhere.
// "Download the rows" is an export, not built (AGENTS.md, rule 5): it is not drawn.

import { ST37_STATUS_LABELS } from '@grain/domain';
import { useRef, useState } from 'react';

import { Icon, PATHS } from '../frame/icons';
import { WELL_STATUS_COLOURS, WELL_STATUS_TAGS } from '../styles/tokens';
import type { OilMonth, WellRow, WellsAnswer } from './answer';
import type { AppliedFilter } from './filters';
import { count, day, month, unit } from './format';
import { wellsDate } from './legendParts';
import { depthText, oilOf, oilText, QUERY_MAX, ROW_CAP, tableRows } from './table';
import type { WellsState } from './useWells';

export type TableMode = 'all' | 'view';

/** Where the rows come from, or why there are none. */
type Body =
  | { kind: 'off' }
  | { kind: 'loading' }
  | { kind: 'no-map' }
  | { kind: 'no-view' }
  | { kind: 'failed' }
  | { kind: 'rows'; answer: Pick<WellsAnswer, 'source' | 'truncated' | 'wells'> };

function bodyOf(
  state: WellsState,
  on: boolean,
  mode: TableMode,
  all: WellsAnswer | null,
  mapMissing: boolean,
): Body {
  if (!on) return { kind: 'off' };
  if (mode === 'all' && all) return { kind: 'rows', answer: all };
  switch (state.phase) {
    case 'off':
      return { kind: 'off' };
    case 'no-map':
      return mapMissing ? { kind: 'no-map' } : { kind: 'loading' };
    case 'loading':
      return { kind: 'loading' };
    case 'no-view':
      return { kind: 'no-view' };
    case 'failed':
      return { kind: 'failed' };
    case 'ready':
      return { kind: 'rows', answer: state };
  }
}

const MESSAGES: Record<Exclude<Body['kind'], 'rows' | 'failed' | 'no-map'>, string> = {
  off: 'The Wells layer is off.',
  loading: 'Loading the wells in view…',
  'no-view': 'The map shows no area to list.',
};

export function WellsTable({
  state,
  on,
  madeUp,
  oilMonth,
  all,
  mapMissing = false,
  filters,
  onRetry,
  onClose,
  picked = null,
  onPick,
  hiddenBy = null,
}: {
  /** The group hiding the Wells, their own eye on (F-495-D1-02). */
  hiddenBy?: string | null;
  state: WellsState;
  on: boolean;
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
  /** The whole layer, only from a source that holds it all; null otherwise. */
  all: WellsAnswer | null;
  /** The map cannot be shown, so no view will come (F-456-7-R1-03). */
  mapMissing?: boolean;
  filters: readonly AppliedFilter[];
  onRetry: () => void;
  onClose: () => void;
  /** The UWI of the well whose panel is open, marked in its row (F-456-8). */
  picked?: string | null;
  /** Opens the well's panel; the answer the row came from goes with it (F-456-8-D1-03). */
  onPick?: (row: WellRow, from: Pick<WellsAnswer, 'source'>, opener: HTMLElement) => void;
}) {
  const [chosen, setMode] = useState<TableMode>(all ? 'all' : 'view');
  const mode: TableMode = all ? chosen : 'view';
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);

  const body = bodyOf(state, on, mode, all, mapMissing);
  const { layer, rows } =
    body.kind === 'rows' ? tableRows(body.answer.wells, filters, query) : { layer: [], rows: [] };
  const where = mode === 'all' ? 'rows' : 'in view';
  const countText =
    body.kind !== 'rows'
      ? ''
      : rows.length === layer.length
        ? `${count(layer.length)} ${where}`
        : `${count(rows.length)} of ${count(layer.length)} ${where}`;
  const dateLine =
    body.kind === 'rows'
      ? wellsDate({ phase: 'ready', ...body.answer }, madeUp) +
        (oilMonth ? `; oil loaded ${day(oilMonth.loadedOn)}` : '')
      : '';
  const drawn = rows.slice(0, ROW_CAP);

  const closeSearch = () => {
    setQuery('');
    setSearching(false);
    searchButton.current?.focus();
  };

  return (
    <section className="wells-table" aria-label="Table">
      <div className="table-head">
        <div className="table-head-start">
          <select
            aria-label="Layer shown in the table"
            className="table-layer"
            defaultValue="wells"
          >
            <option value="wells">Wells</option>
          </select>
          <span className="num quiet" aria-live="polite">
            {countText}
          </span>
        </div>
        <div role="group" aria-label="Rows to show" className="segmented">
          <button
            type="button"
            aria-pressed={mode === 'all'}
            disabled={!all}
            title={all ? undefined : 'Not available for this layer’s source'}
            onClick={() => {
              setMode('all');
            }}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={mode === 'view'}
            onClick={() => {
              setMode('view');
            }}
          >
            In view
          </button>
        </div>
        <div className="table-head-end">
          {searching && (
            <input
              ref={searchBox}
              type="search"
              className="table-search"
              aria-label="Search the table"
              placeholder="Well, licence or operator"
              maxLength={QUERY_MAX}
              value={query}
              autoFocus
              onChange={(e) => {
                setQuery(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  closeSearch();
                }
              }}
            />
          )}
          <button
            ref={searchButton}
            type="button"
            className="ib"
            aria-label={searching ? 'Close the search' : 'Search the table'}
            aria-pressed={searching}
            onClick={() => {
              if (searching) closeSearch();
              else setSearching(true);
            }}
          >
            <Icon d={PATHS.search} />
          </button>
          <button type="button" className="ib" aria-label="Close the table" onClick={onClose}>
            <Icon d={PATHS.close} size={14} box={10} />
          </button>
        </div>
      </div>
      {dateLine && <p className="small quiet table-date">{dateLine}</p>}
      {body.kind === 'rows' && body.answer.truncated && (
        <p className="small table-note">
          {mode === 'all'
            ? 'Not every well of the layer is listed: the answer was cut.'
            : 'Not every well in view is listed: the answer was cut. Zoom in to see them all.'}
        </p>
      )}
      {rows.length > ROW_CAP && (
        <p className="small table-note">
          Showing the first {count(ROW_CAP)} of {count(rows.length)} rows. Search or filter to
          narrow them.
        </p>
      )}
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Rows of the table">
        {body.kind === 'failed' ? (
          <p className="table-message quiet">
            The wells could not be loaded.{' '}
            <button type="button" className="link" onClick={onRetry}>
              Try again
            </button>
          </p>
        ) : body.kind === 'no-map' ? (
          <p className="table-message quiet">
            The map cannot be shown, so no well is in view.
            {all && ' Choose All to list the whole layer.'}
          </p>
        ) : body.kind !== 'rows' ? (
          <p className="table-message quiet">
            {body.kind === 'off' && hiddenBy !== null
              ? `The Wells are hidden with the group ${hiddenBy}.`
              : MESSAGES[body.kind]}
          </p>
        ) : (
          <table>
            <caption className="visually-hidden">Wells, {countText}</caption>
            <thead>
              <tr>
                <th scope="col">Well</th>
                <th scope="col">Status</th>
                <th scope="col">Operator</th>
                <th scope="col">Licence</th>
                <th scope="col">Spud date</th>
                <th scope="col" className="end">
                  Total depth, m
                </th>
                {oilMonth && (
                  <th scope="col" className="end">
                    Oil, {month(oilMonth.month)}, {unit(oilMonth.unit)}
                    {oilMonth.preliminary && (
                      <>
                        {' '}
                        <span className="tag-preliminary">Preliminary</span>
                      </>
                    )}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {drawn.map((w) => {
                const tag = WELL_STATUS_TAGS[w.statusClass];
                const oil = oilMonth ? oilOf(w, oilMonth) : null;
                return (
                  <tr key={w.uwi} aria-current={w.uwi === picked ? 'true' : undefined}>
                    <td className="mono">
                      {onPick ? (
                        <button
                          type="button"
                          className="uwi-button mono"
                          onClick={(e) => {
                            onPick(w, body.answer, e.currentTarget);
                          }}
                        >
                          {w.uwi}
                        </button>
                      ) : (
                        w.uwi
                      )}
                    </td>
                    <td>
                      <span
                        className="status-tag"
                        style={{ background: tag.ground, color: tag.text }}
                      >
                        <span
                          className="status-dot"
                          style={{ background: WELL_STATUS_COLOURS[w.statusClass] }}
                        />
                        {ST37_STATUS_LABELS[w.statusClass]}
                      </span>
                    </td>
                    <td>{w.licensee ?? '—'}</td>
                    <td className="mono">{w.licenceNumber}</td>
                    <td className="num">{w.spudDate ?? '—'}</td>
                    <td className="num end">{depthText(w.totalDepthM)}</td>
                    {oilMonth && (
                      <td className="num end">
                        {oil === null ? (
                          <span aria-label="Not known" title="Not known">
                            —
                          </span>
                        ) : (
                          oilText(oil)
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {body.kind === 'rows' && rows.length === 0 && (
          <p className="table-message quiet">
            {layer.length === 0 ? 'No well to list.' : 'No row matches the search.'}
          </p>
        )}
      </div>
    </section>
  );
}
