import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { hiddenWhy, search, type OperatorHit } from '../search/search';
import type { WellRow, WellsAnswer } from '../wells/answer';
import { count } from '../wells/format';
import type { AppliedFilter } from '../wells/filters';
import { QUERY_MAX } from '../wells/table';
import { wellsDate } from '../wells/legendParts';
import { Icon, PATHS } from './icons';

/** One option of the list: a well or an operator. */
type Hit = { kind: 'well'; row: WellRow } | { kind: 'operator'; op: OperatorHit };

/** Is the key pressed while typing somewhere, so "/" belongs to that field? */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest('input, textarea, select, [contenteditable]') !== null
  );
}

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/**
 * The top bar's search (F8; F-456-9), an ARIA combobox over the whole Wells layer the page holds
 * (`layer`, the made-up records). Its query lives in this component's memory only and is never
 * sent anywhere. Without the whole layer (a source on the route) it is switched off: a search on
 * real data waits for its route (B-3). Place names are not searched.
 */
export function Search({
  layer,
  madeUp,
  filters,
  on,
  hiddenBy = null,
  mapMissing,
  onPickWell,
  onPickOperator,
}: {
  layer: WellsAnswer | null;
  madeUp: boolean;
  filters: readonly AppliedFilter[];
  on: boolean;
  /** The group hiding the Wells, their own eye on (F-495-D1-02). */
  hiddenBy?: string | null;
  mapMissing: boolean;
  onPickWell: (row: WellRow, from: WellsAnswer, opener: HTMLElement | null) => void;
  onPickOperator: (name: string) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLFormElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  // The option moved to with the arrows, or -1 for none yet (Enter then takes the first).
  const [active, setActive] = useState(-1);

  const found = useMemo(() => search(layer?.wells ?? [], query), [layer, query]);
  const hits: Hit[] = useMemo(
    () => [
      ...found.wells.map((row): Hit => ({ kind: 'well', row })),
      ...found.operators.map((op): Hit => ({ kind: 'operator', op })),
    ],
    [found],
  );
  const shown = open && layer !== null && query.trim() !== '';
  const optionId = (i: number) => `${id}-o${String(i)}`;
  const activeHit = shown && active >= 0 ? active : -1;

  // The option moved to with the arrows is scrolled into the list's view, since the focus stays
  // in the field (F-456-9-D1-03).
  useEffect(() => {
    if (activeHit < 0) return;
    const el = document.getElementById(`${id}-o${String(activeHit)}`);
    if (el && 'scrollIntoView' in el) el.scrollIntoView({ block: 'nearest' });
  }, [activeHit, id]);

  // "/" anywhere but a field being typed in takes the person to the search (the board's hint).
  useEffect(() => {
    if (!layer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (typing(e.target)) return;
      const el = input.current;
      if (!el || el.getClientRects().length === 0) return;
      e.preventDefault();
      el.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [layer]);

  const choose = (hit: Hit | undefined) => {
    if (!hit || !layer) return;
    setQuery('');
    setOpen(false);
    setActive(-1);
    if (hit.kind === 'well') onPickWell(hit.row, layer, input.current);
    else onPickOperator(hit.op.name);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!layer || query.trim() === '') return;
      e.preventDefault();
      setOpen(true);
      if (hits.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => {
        if (!shown || a < 0) return step === 1 ? 0 : hits.length - 1;
        return (a + step + hits.length) % hits.length;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (shown) choose(hits[active < 0 ? 0 : active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (shown) {
        setOpen(false);
        setActive(-1);
      } else {
        setQuery('');
      }
    }
  };

  let words = '';
  if (shown) {
    words =
      hits.length === 0
        ? 'No well, licence or operator matches. Place names are not searched.'
        : `${plural(found.wellTotal, 'well', 'wells')} and ${plural(found.operatorTotal, 'operator', 'operators')} found.`;
  }
  return (
    <form
      ref={box}
      className="field srch"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
      }}
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <Icon d={PATHS.search} size={14} />
      <input
        ref={input}
        role="combobox"
        aria-label="Search wells, licences and operators"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeHit >= 0 ? optionId(activeHit) : undefined}
        aria-describedby={layer ? undefined : `${id}-off`}
        placeholder="Search wells, licences, operators"
        maxLength={QUERY_MAX}
        autoComplete="off"
        spellCheck={false}
        disabled={!layer}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => {
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      <span className="kbd" aria-hidden="true">
        /
      </span>
      {!layer && (
        <span id={`${id}-off`} className="visually-hidden">
          Search waits for its route: it covers only the made-up records for now.
        </span>
      )}
      <span className="visually-hidden" aria-live="polite">
        {words}
      </span>
      <div className="search-list glass" hidden={!shown}>
        <div
          id={listId}
          role="listbox"
          aria-label="Search results"
          onMouseDown={(e) => {
            // The field keeps the focus while an option is clicked.
            e.preventDefault();
          }}
        >
          {found.wells.length > 0 && (
            <div role="group" aria-labelledby={`${id}-gw`}>
              <div id={`${id}-gw`} className="search-group" role="presentation">
                Wells
                <span className="search-total">
                  {found.wellTotal > found.wells.length
                    ? `${count(found.wells.length)} of ${count(found.wellTotal)}; type more to narrow`
                    : count(found.wellTotal)}
                </span>
              </div>
              {found.wells.map((row, i) => {
                const why = hiddenWhy(row, filters, on, mapMissing, hiddenBy);
                return (
                  <div
                    key={row.uwi}
                    id={optionId(i)}
                    role="option"
                    aria-selected={activeHit === i}
                    className="search-option"
                    onClick={() => {
                      choose({ kind: 'well', row });
                    }}
                  >
                    <span className="search-main">
                      <span className="mono">{row.uwi}</span>
                      <span>{row.wellName ?? 'No well name'}</span>
                    </span>
                    <span className="search-sub">
                      Licence <span className="mono">{row.licenceNumber}</span>,{' '}
                      {row.licensee ?? 'no operator named'}
                    </span>
                    {why && <span className="search-sub">{why}</span>}
                  </div>
                );
              })}
            </div>
          )}
          {found.operators.length > 0 && (
            <div role="group" aria-labelledby={`${id}-go`}>
              <div id={`${id}-go`} className="search-group" role="presentation">
                Operators
                <span className="search-total">
                  {found.operatorTotal > found.operators.length
                    ? `${count(found.operators.length)} of ${count(found.operatorTotal)}; type more to narrow`
                    : count(found.operatorTotal)}
                </span>
              </div>
              {found.operators.map((op, j) => {
                const i = found.wells.length + j;
                return (
                  <div
                    key={op.name}
                    id={optionId(i)}
                    role="option"
                    aria-selected={activeHit === i}
                    className="search-option"
                    onClick={() => {
                      choose({ kind: 'operator', op });
                    }}
                  >
                    <span className="search-main">{op.name}</span>
                    <span className="search-sub">
                      {plural(op.wells, 'well', 'wells')}; filters the Wells layer to it
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {hits.length === 0 && (
          <p className="search-empty">
            No well, licence or operator matches. Place names are not searched.
          </p>
        )}
        {layer && (
          <p className="search-date">
            {layer.source.name}:{' '}
            {wellsDate(
              {
                phase: 'ready',
                source: layer.source,
                truncated: layer.truncated,
                wells: [],
              },
              madeUp,
            )}
          </p>
        )}
      </div>
    </form>
  );
}
