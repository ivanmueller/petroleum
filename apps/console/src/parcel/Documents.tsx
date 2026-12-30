// Follows: docs/design/references/stripe/invoices-table-with-status-tabs-and-row-menu.jpg
//
// Page 7 of a parcel's page (F-552-9; the board "7. Documents"), after Stripe's list of invoices: thin
// rows, the name first in the text's own black, a tag beside it. A document's row opens the words or
// figures used from it; a list or a model has no page to open, and its row only says its date.

import { useState } from 'react';

import { Icon } from '../frame/icons';
import { CHANGE_KINDS } from '../home/icons';
import { All } from './Nearby';
import { anyFailed, type Paper, type Records } from './papers';
import type { SourceId } from './sources';

/** As many as the board draws. */
const SHOWN = 8;

export function Documents({
  papers,
  records,
  cut,
  open,
  onSource,
  onRetry,
}: {
  papers: readonly Paper[];
  /** Null when the parcel has no shape to look around. */
  records: readonly Records[] | null;
  /** The list of past sales was cut short. */
  cut: boolean;
  open: SourceId | null;
  onSource: (id: SourceId) => void;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  // What is folded away is the older sales' results, never another document.
  const results = papers.filter((p) => p.kind === 'results');
  const room = Math.max(1, SHOWN - (papers.length - results.length));
  const folded = new Set(all || papers.length <= SHOWN ? [] : results.slice(room));
  return (
    <>
      {anyFailed(papers, records ?? []) && (
        <p className="home-warning" role="alert">
          Not everything behind this page could be loaded.{' '}
          <button type="button" className="link" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      <section aria-label="Documents behind this page">
        <div className="home-head">
          <h2>
            Documents behind this page{' '}
            <span className="parcel-note">press one to read what we used</span>
          </h2>
          {papers.length > SHOWN && <All all={all} onAll={setAll} />}
        </div>
        {cut && <p className="home-warning">Not every past sale could be listed.</p>}
        <div className="data-table parcel-table parcel-papers">
          <table>
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col" data-column="from">
                  From
                </th>
                <th scope="col" data-column="pages">
                  Pages
                </th>
                <th scope="col" data-column="backs">
                  Backs up
                </th>
              </tr>
            </thead>
            <tbody>
              {papers
                .filter((p) => !folded.has(p))
                .map(({ kind, name, date, from, pages, backs, source }) => {
                  const label = (
                    <>
                      <i className={`paper-kind paper-${kind}`}>
                        <Icon d={CHANGE_KINDS[1].icon} size={12} />
                      </i>
                      <span>
                        {name}, {date}
                      </span>
                    </>
                  );
                  return (
                    <tr
                      key={source ?? name}
                      className={
                        source === null ? 'parcel-none' : source === open ? 'picked' : undefined
                      }
                      onClick={() => {
                        if (source !== null) onSource(source);
                      }}
                    >
                      <th scope="row">
                        {source === null ? (
                          <span className="paper-name">{label}</span>
                        ) : (
                          // Its press goes up to the row.
                          <button
                            type="button"
                            className="paper-name"
                            aria-pressed={source === open}
                          >
                            {label}
                          </button>
                        )}
                      </th>
                      <td>{from}</td>
                      <td>{pages ?? '–'}</td>
                      <td>{backs}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        <p className="parcel-sources">
          Sales are by their day. The pages used of the province’s documents are not kept.
        </p>
      </section>
      {records === null ? (
        <p className="home-warning">This parcel has no shape, so nothing near it can be found.</p>
      ) : (
        <section aria-label="Records behind this page">
          <div className="home-head">
            <h2>
              Records behind this page{' '}
              <span className="parcel-note">lists and models, not pages to read</span>
            </h2>
          </div>
          <div className="data-table parcel-table parcel-papers parcel-records">
            <table>
              <thead>
                <tr>
                  <th scope="col">Record</th>
                  <th scope="col" data-column="from">
                    From
                  </th>
                  <th scope="col" data-column="upto">
                    Up to
                  </th>
                  <th scope="col" data-column="backs">
                    Backs up
                  </th>
                </tr>
              </thead>
              <tbody>
                {records.map(({ name, preliminary, from, upTo, backs }) => (
                  <tr key={name} className="parcel-none">
                    <th scope="row">
                      {name}
                      {preliminary && (
                        <>
                          {' '}
                          <span className="tag tag-review">Preliminary</span>
                        </>
                      )}
                    </th>
                    <td>{from}</td>
                    <td>{upTo}</td>
                    <td>{backs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
