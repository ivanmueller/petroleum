// "Add a layer" (F-481-1; the board "Add a layer: search, scroll, a plus and Add & filter (made-up
// records)"): a panel that slides out from the layers column, full height, its right corners
// rounded. A search over the layers and their fields, and one list: the layers the console draws,
// then the data no layer draws yet, greyed. Each row's kind gives way, on hover or with the focus in
// the row, to "Add" and, on Wells, "Add & filter". The panel stays open after Add, so several can be
// added. Nothing here asks for anything: the list is fixed (catalogue.ts).

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { findLayers, CATALOGUE, SEARCH_MAX } from './catalogue';
import type { LayerKey } from './column';

export function AddLayerPanel({
  over,
  onCount,
  onAdd,
  onAddFilter,
  onClose,
  said,
}: {
  /** The workspace's name, over the title. */
  over: string;
  /** How many of a layer are in the column already, its eye on or not (F-481-1-D1-04). */
  onCount: (key: LayerKey) => number;
  onAdd: (key: LayerKey) => void;
  /** "Add & filter": offered where this is given for the layer (Wells only, today). */
  onAddFilter: Partial<Record<LayerKey, () => void>>;
  onClose: () => void;
  /** What was last done, announced politely. */
  said: string;
}) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    search.current?.focus();
  }, []);
  const found = findLayers(query);
  const counted =
    found.length === CATALOGUE.length
      ? `${String(CATALOGUE.length)} layers`
      : `${String(found.length)} of ${String(CATALOGUE.length)} layers`;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <section className="add-layer" aria-labelledby="add-layer-title" onKeyDown={onKeyDown}>
      <div className="fly-head">
        <div className="fly-title">
          <span className="small quiet">{over}</span>
          <h2 id="add-layer-title">Add a layer</h2>
        </div>
        <button type="button" className="ib" aria-label="Close" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
            <path d="m3 3 8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      <div className="add-layer-body">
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
            ref={search}
            type="search"
            aria-label="Search layers or their fields"
            placeholder="Search layers or their fields"
            maxLength={SEARCH_MAX}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
        </label>
        <span className="small quiet num add-layer-count" aria-live="polite">
          {counted}
        </span>
      </div>
      <ul className="add-layer-list" aria-label="Layers you can add">
        {found.map(({ entry, fieldHits }) => {
          const key = entry.key;
          const n = key ? onCount(key) : 0;
          const addFilter = key ? onAddFilter[key] : undefined;
          return (
            <li key={entry.name} className={key ? 'add-row' : 'add-row not-built'}>
              <span className="add-row-text">
                <span className="add-row-name">
                  <span className="add-row-label">{entry.name}</span>
                  {n > 0 && (
                    <span
                      className="small num add-row-count"
                      title={`${String(n)} already in your layers`}
                    >
                      <span aria-hidden="true">{n}</span>
                      <span className="visually-hidden">{`${String(n)} already in your layers`}</span>
                    </span>
                  )}
                </span>
                {fieldHits.length > 0 && (
                  <span className="small quiet add-row-hit">Field: {fieldHits.join(', ')}</span>
                )}
              </span>
              <span className="small quiet add-row-kind">{entry.kind}</span>
              {key ? (
                <span className="add-row-acts">
                  <button
                    type="button"
                    className="add-button"
                    aria-label={`Add ${entry.name} to your layers`}
                    onClick={() => {
                      onAdd(key);
                    }}
                  >
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 14 14"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.8" />
                    </svg>
                    Add
                  </button>
                  {addFilter && (
                    <button
                      type="button"
                      className="add-button"
                      aria-label={`Add ${entry.name} and choose its filters`}
                      onClick={addFilter}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        focusable="false"
                      >
                        <path d="M2 3h12l-4.5 5.5V13l-3 1.5V8.5z" />
                      </svg>
                      Add &amp; filter
                    </button>
                  )}
                </span>
              ) : (
                <span className="small quiet add-row-acts">Not built yet</span>
              )}
            </li>
          );
        })}
        {found.length === 0 && (
          <li className="add-row-none quiet">Nothing matches. Try another word.</li>
        )}
      </ul>
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
    </section>
  );
}
