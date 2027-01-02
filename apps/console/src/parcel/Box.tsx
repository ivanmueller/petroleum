// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
//
// docs/design/console/parcel-frame-overview-1798697908-3491.dc.html
// The two boxes over a parcel's page (F-558-3): the rows behind a figure, and the sale's notice.

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { HOME_PATHS } from '../home/icons';
import { Info } from '../home/Info';
import type { NoticeEntry, NoticePage, RowsBox as Rows } from './overviewBoxes';
import { focusQuietly, StandInPage, Tip } from './Pop';

const DOWN = 'M8 2.5v7M5 7l3 3 3-3M3 13h10';

/** Over the dimmed page: Escape, its cross or a press beside it shuts it, and the focus goes back. */
function Box({
  title,
  under,
  action,
  wide = false,
  onClose,
  children,
}: {
  title: string;
  under: ReactNode;
  action: ReactNode;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const cross = useRef<HTMLButtonElement>(null);
  /** What opened it. */
  const from = useRef<Element | null>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = box.current;
    from.current = document.activeElement;
    dialog?.showModal();
    cross.current?.focus();
    return () => {
      dialog?.close();
    };
  }, []);
  // After React has set the focus as it was before the box went.
  useEffect(
    () => () => {
      if (from.current instanceof HTMLElement) focusQuietly(from.current);
    },
    [],
  );
  return (
    <dialog
      ref={box}
      className={`box${wide ? ' box-wide' : ''}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        // The search's "/" is for the page behind.
        if (event.key === '/') event.preventDefault();
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        // Said to be dealt with: the page's own Escape makes the map smaller.
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === box.current) onClose();
      }}
    >
      <div className="box-in">
        <header className="box-head">
          <div>
            <h2 id={id}>{title}</h2>
            <div>{under}</div>
          </div>
          {action}
          <button ref={cross} type="button" className="ib" aria-label="Close" onClick={onClose}>
            <Icon d={HOME_PATHS.close} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** A figure's sum, and every row it was worked out from. */
export function RowsBox({ rows, onClose }: { rows: Rows; onClose: () => void }) {
  const { title, how, steps, rounded, of, note, about, head, list } = rows;
  return (
    <Box
      title={title}
      under={how}
      onClose={onClose}
      action={
        <Tip words="Not ready yet">
          {(id) => (
            <button type="button" className="button" aria-disabled="true" aria-describedby={id}>
              <Icon d={DOWN} size={14} />
              Export to Excel
            </button>
          )}
        </Tip>
      }
    >
      <div className="box-body">
        <dl className="box-steps">
          {steps.map(({ name, value }, i) => (
            <div key={name}>
              <dt>
                {name}
                {rounded !== null && i === steps.length - 1 && <span>{rounded}</span>}
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="box-rows">
          <h3>
            The rows behind it <span>{of}</span>
          </h3>
          <Info label="About these figures">{about}</Info>
        </div>
        {note !== null && <p className="home-warning">{note}</p>}
        {list.length > 0 && (
          <div className="data-table box-table" role="region" aria-label="The rows" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {head.map(({ name, number }) => (
                    <th
                      key={name}
                      scope="col"
                      className={number ? 'number' : undefined}
                      data-column={name === 'Well' ? 'well' : undefined}
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map(([first, ...rest], at) => (
                  <tr key={`${String(at)}:${first ?? ''}`}>
                    <th scope="row">{first}</th>
                    {rest.map((cell, i) => (
                      <td
                        key={head[i + 1]?.name}
                        className={head[i + 1]?.number ? 'number' : undefined}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Box>
  );
}

/** What the notice says of this parcel, and beside it what was read there. */
export function NoticeBox({
  page: { title, day, contractNo, hectares, href, entries },
  start,
  onClose,
}: {
  page: NoticePage;
  /** The entry it opens at; another once what the conditions mean is loaded. */
  start: string | null;
  onClose: () => void;
}) {
  const [chosen, setAt] = useState<string | null>(null);
  const read = entries.filter((e): e is NoticeEntry & { took: object } => e.took !== null);
  const kindOf = (id: string | null) => id?.split(':')[0];
  // The bare codes give way to a condition each: what was marked stays marked under its new name.
  const at = (
    read.find((e) => e.id === chosen) ??
    read.find((e) => chosen !== null && kindOf(e.id) === kindOf(chosen)) ??
    read.find((e) => e.id === start) ??
    read[0]
  )?.id;
  const paper = useRef<HTMLDivElement>(null);
  const readings = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // In both: what the notice does not say stands only beside its words.
    for (const list of [paper.current, readings.current])
      list?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  return (
    <Box
      wide
      title={title}
      onClose={onClose}
      under={
        <>
          <StandInPage />
          <Info label="About this page">
            The notice’s words as loaded, not a picture of its page. Rights worded the same are
            loaded once, and a long list may not be whole. The zones are our reading of those words:
            no geologist has checked it.
          </Info>
        </>
      }
      action={
        href !== null && (
          <a className="button" href={href} target="_blank" rel="noreferrer">
            <Icon d={DOWN} size={14} />
            Download PDF
          </a>
        )
      }
    >
      <div className="box-notice">
        <div className="box-desk" role="region" aria-label="The notice’s words" tabIndex={0}>
          <div ref={paper} className="box-paper">
            <p>
              SALE NOTICE, WORDS AS LOADED
              <br />
              {day}
            </p>
            <div className="box-entry">
              <p>
                {contractNo}
                {hectares !== null && (
                  <>
                    <br />
                    {hectares}
                  </>
                )}
              </p>
              <div>
                {entries.map(({ id, words, took }) =>
                  words === null ? null : took ? (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={at === id}
                      onClick={() => {
                        setAt(id);
                      }}
                    >
                      {words}
                    </button>
                  ) : (
                    <p key={id}>{words}</p>
                  ),
                )}
              </div>
            </div>
          </div>
        </div>
        <section className="box-read" aria-label="What we read here">
          <h3>What we read here</h3>
          <ul ref={readings}>
            {read.map(({ id, took }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={at === id}
                  onClick={() => {
                    setAt(id);
                  }}
                >
                  <b>{took.name}</b>
                  <span>{took.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Box>
  );
}
