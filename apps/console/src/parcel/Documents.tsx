// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/stripe/invoices-table-with-status-tabs-and-row-menu.jpg
// Follows: docs/design/references/macro/tasks-in-groups-with-sidebar-and-saved-views.jpg
//
// Page 7 of a parcel's page (F-552-9; redrawn in F-557-8): each document with its mark and what is used
// of it under its name, as Stripe's payment methods, the parcel's own notice on a solid mark, and the
// PDF at the end of the row, as in Stripe's invoices. A press on a row opens the words or figures used.
// The lists and models stand in groups, after Macro's tasks, by the part they are used on, with their age.

import { useState } from 'react';

import { Icon } from '../frame/icons';
import { CHANGE_KINDS } from '../home/icons';
import { All } from './Nearby';
import { ageText, anyFailed, PARTS, type Paper, type Records } from './papers';
import type { SourceId } from './sources';

/** As many as the board draws. */
const SHOWN = 8;

export function Documents({
  papers,
  records,
  today,
  cut,
  pdfOf,
  onPart,
  open,
  onSource,
  onRetry,
}: {
  papers: readonly Paper[];
  /** Null when the parcel has no shape to look around. */
  records: readonly Records[] | null;
  /** The list of past sales was cut short. */
  cut: boolean;
  today: string;
  /** Where the document itself is, when that is known. */
  pdfOf: (id: SourceId) => string | null;
  /** Goes to the part a group is used on. */
  onPart: (part: (typeof PARTS)[number]) => void;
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
                <th scope="col" data-column="date" className="number">
                  Date
                </th>
                <th scope="col" data-column="pdf">
                  <span className="home-hidden">The document</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {papers
                .filter((p) => !folded.has(p))
                .map(({ kind, own, name, date, from, used, source }) => {
                  const pdf = source === null ? null : pdfOf(source);
                  const which = <span className="home-hidden">, {date}</span>;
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
                        <div className="paper-row">
                          <i className={`paper-mark paper-${own ? 'own' : kind}`}>
                            <Icon d={CHANGE_KINDS[1].icon} size={16} />
                          </i>
                          <div>
                            <div className="paper-name">
                              {source === null ? (
                                <span className="row-name">{name}</span>
                              ) : (
                                // Its press goes up to the row.
                                <button type="button" aria-pressed={source === open}>
                                  {name}
                                  {which}
                                </button>
                              )}
                              {own && <span className="tag tag-good">This parcel</span>}
                              {from === 'Company' && <span className="tag">Company</span>}
                            </div>
                            <span className="row-under">{used}</span>
                          </div>
                        </div>
                      </th>
                      <td className="number">{date}</td>
                      <td>
                        {pdf !== null && (
                          <a
                            className="button button-small"
                            href={pdf}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                            }}
                          >
                            PDF
                            <span className="home-hidden">
                              : {name}, {date}
                            </span>
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
      {records === null ? (
        <p className="home-warning">This parcel has no shape, so nothing near it can be found.</p>
      ) : (
        <section aria-label="Records behind this page">
          <div className="home-head">
            <h2>
              Records behind this page{' '}
              <span className="parcel-note">lists and models, by the page they are used on</span>
            </h2>
          </div>
          <div className="data-table parcel-table parcel-records">
            <table>
              <thead>
                <tr>
                  <th scope="col">Record</th>
                  <th scope="col" data-column="from">
                    From
                  </th>
                  <th scope="col" data-column="upto" className="number">
                    Date
                  </th>
                  <th scope="col" data-column="age" className="number">
                    Age
                  </th>
                </tr>
              </thead>
              {PARTS.map((part) => (
                <tbody key={part}>
                  <tr className="records-part">
                    <th scope="rowgroup" colSpan={4}>
                      <button
                        type="button"
                        title={`Opens ${part}`}
                        onClick={() => {
                          onPart(part);
                        }}
                      >
                        {part}
                      </button>
                    </th>
                  </tr>
                  {records
                    .filter((r) => r.on === part)
                    .map(({ name, preliminary, from, upTo, day }) => (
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
                        <td data-column="from">{from}</td>
                        <td className="number">{upTo}</td>
                        <td className="number">{day === null ? '–' : ageText(day, today)}</td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          </div>
        </section>
      )}
    </>
  );
}
