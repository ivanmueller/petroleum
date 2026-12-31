// Follows: docs/design/references/macro/document-and-task-side-by-side.jpg
// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
//
// A source open at the right of a parcel's page (F-552; the board "A source, open", moved to the right
// by the owner, 2026-12-30), beside the table it is for, as Macro has a task beside its document. Its mark in a table is
// Macro's too, a small icon and an underlined name; a figure worked out has a dotted line.

import { useEffect, useRef, type ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { CHANGE_KINDS, HOME_PATHS } from '../home/icons';
import type { Source, SourceId } from './sources';

const WORKED = 'M3.5 5.5h9M3.5 10.5h9';

export function SourceMark({
  id,
  kind,
  open,
  onOpen,
  about,
  name = kind === 'notice' ? 'Notice' : 'Worked out',
}: {
  id: SourceId;
  kind: Source['kind'];
  open: SourceId | null;
  onOpen: (id: SourceId) => void;
  /** What it is the source of, for a screen reader. */
  about: string;
  /** What stands on the mark, when more than its kind is said. */
  name?: string;
}) {
  return (
    <button
      type="button"
      className={`source-mark${kind === 'worked' ? ' source-worked' : ''}`}
      aria-label={`${name}: ${about}`}
      aria-pressed={open === id}
      title={kind === 'notice' ? 'Shows the words it comes from' : 'Shows how it was worked out'}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(id);
      }}
    >
      <Icon d={kind === 'notice' ? CHANGE_KINDS[1].icon : WORKED} size={12} />
      <span>{name}</span>
    </button>
  );
}

function Notice({ source }: { source: Extract<Source, { kind: 'notice' }> }) {
  return (
    <>
      <div className="source-under">
        <span>{source.under ?? 'The words as loaded'}</span>
        {source.href !== null && (
          <a className="button button-small" href={source.href} target="_blank" rel="noreferrer">
            Open the PDF
          </a>
        )}
      </div>
      <dl className="source-page">
        {source.lines.map(({ name, words, marked }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {words.length === 0
                ? '– none given'
                : words.map((text, i) => (
                    <p key={`${String(i)}:${text}`}>{marked ? <mark>{text}</mark> : text}</p>
                  ))}
            </dd>
          </div>
        ))}
      </dl>
      <section aria-label="What we took from it">
        <h3>What we took from it</h3>
        <dl className="source-steps">
          {source.took.map(({ name, value }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {source.note !== undefined && <p className="source-note">{source.note}</p>}
      </section>
    </>
  );
}

function Worked({ source }: { source: Extract<Source, { kind: 'worked' }> }) {
  const { rows, href } = source;
  return (
    <>
      {href !== undefined && (
        <div className="source-under">
          <span>Printed in a public document</span>
          <a className="button button-small" href={href} target="_blank" rel="noreferrer">
            Open the PDF
          </a>
        </div>
      )}
      <section aria-label="Worked out like this">
        <h3>Worked out like this</h3>
        <dl className="source-steps">
          {source.steps.map(({ name, how, value }) => (
            <div key={name}>
              <dt>
                {name}
                {how !== undefined && <span>{how}</span>}
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {rows && (
        <section aria-label="The rows behind it">
          <h3>
            The rows behind it{' '}
            <span className="parcel-note">
              {rows.list.length < rows.of
                ? `${String(rows.list.length)} of ${String(rows.of)}`
                : String(rows.of)}
            </span>
          </h3>
          <div className="data-table source-rows">
            <table>
              <thead>
                <tr>
                  {rows.head.map((name, i) => (
                    <th
                      key={name}
                      scope="col"
                      className={i === rows.head.length - 1 ? 'number' : undefined}
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.list.map(([first, ...rest], at) => (
                  <tr key={`${String(at)}:${first ?? ''}`}>
                    <th scope="row">{first}</th>
                    {rest.map((cell, i) => (
                      <td
                        key={rows.head[i + 1]}
                        className={i === rest.length - 1 ? 'number' : undefined}
                        title={cell}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section aria-label="How">
        <h3>How</h3>
        <p className="quiet">{source.how}</p>
      </section>
    </>
  );
}

/** What slides in at the right: a source, or the value's figures to change. */
export function SidePanel({
  name,
  title: words,
  closing,
  onClose,
  children,
}: {
  name: string;
  title: string;
  /** What its cross does, in words. */
  closing: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  // Read from its top each time another is opened.
  useEffect(() => {
    // It is still sliding in: the page is not scrolled to it.
    title.current?.focus({ preventScroll: true });
  }, [words]);
  return (
    <section
      className="source"
      aria-label={name}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // Said to be dealt with: the page's own Escape makes the map smaller.
        e.preventDefault();
        onClose();
      }}
    >
      <div className="source-head">
        <button type="button" className="button button-small" onClick={onClose}>
          <Icon d="M10 3.5 5.5 8 10 12.5" size={14} />
          Map
        </button>
        <h2 ref={title} tabIndex={-1} title={words}>
          {words}
        </h2>
        <button
          type="button"
          className="ib ib-small"
          aria-label={closing}
          title={closing}
          onClick={onClose}
        >
          <Icon d={HOME_PATHS.close} size={14} />
        </button>
      </div>
      {children}
    </section>
  );
}

export function SourceView({ source, onClose }: { source: Source; onClose: () => void }) {
  return (
    <SidePanel
      name="Where this comes from"
      title={source.title}
      closing="Close the source"
      onClose={onClose}
    >
      {source.kind === 'notice' ? <Notice source={source} /> : <Worked source={source} />}
    </SidePanel>
  );
}
