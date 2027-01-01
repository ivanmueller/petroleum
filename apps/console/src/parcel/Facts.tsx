// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
//
// docs/design/console/parcel-frame-overview-1798697908-3491.dc.html
// docs/design/console/parcel-frame-rights-1798699731-b763.dc.html
// What the parts of a parcel's page share (F-558): a figure across the page, one that says how it was
// worked out while the pointer is on it, and the chain icon that says where words come from.

import type { ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { isUnknown, type Figure } from './glance';
import type { NoticeWords, RowsBox } from './overviewBoxes';
import { NoticePop, Pop, StepsPop } from './Pop';

const CHAIN =
  'M6.8 9.2a2.8 2.8 0 0 0 4 0l2.2-2.2a2.8 2.8 0 0 0-4-4L8 4M9.2 6.8a2.8 2.8 0 0 0-4 0L3 9a2.8 2.8 0 0 0 4 4l1-1';

/** One figure of `parcel-facts`. */
export function Fact({
  name,
  figure: { answer, detail },
  beside,
  children,
}: {
  name: string;
  figure: Figure;
  /** Beside its name: an "i", or a chain icon. */
  beside?: ReactNode;
  /** In place of the bare answer. */
  children?: ReactNode;
}) {
  return (
    <div className={isUnknown(answer) && answer !== '–' ? 'fact-unknown' : undefined}>
      <dt>
        {name}
        {beside}
      </dt>
      <dd>{children ?? answer}</dd>
      {detail.map((line) => (
        <dd key={line} className="fact-under">
          {line}
        </dd>
      ))}
    </div>
  );
}

/** A figure with its steps behind it. */
export function Worked({
  answer,
  about,
  rows,
  onOpen,
}: {
  answer: string;
  /** What it is the figure of, where its own words do not say. */
  about?: string;
  rows: RowsBox;
  onOpen: () => void;
}) {
  return (
    <Pop
      label="How it was worked out"
      button={(at) => (
        <button
          ref={at}
          type="button"
          className="fact-worked"
          aria-label={`${answer}${about === undefined ? '' : ` ${about}`}, see how it was worked out`}
          data-opens
          onClick={onOpen}
        >
          {answer}
        </button>
      )}
    >
      <StepsPop {...rows} onOpen={onOpen} />
    </Pop>
  );
}

function Chain({
  label,
  onOpen,
  children,
}: {
  label: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <Pop
      label="Where this comes from"
      button={(at) => (
        <button
          ref={at}
          type="button"
          className="over-chain"
          aria-label={label}
          data-opens
          onClick={onOpen}
        >
          <Icon d={CHAIN} size={14} />
        </button>
      )}
    >
      {children}
    </Pop>
  );
}

/** The chain to the notice's own words; nothing where it has none. */
export function NoticeChain({
  about,
  title,
  contractNo,
  words,
  onNotice,
}: {
  about: string;
  title: string;
  contractNo: string;
  words: NoticeWords | null;
  onNotice: (entry: string) => void;
}) {
  if (words === null) return null;
  const open = () => {
    onNotice(words.entry);
  };
  return (
    <Chain label={`Read this in the sale notice: ${about}`} onOpen={open}>
      <NoticePop {...{ title, contractNo, words }} onOpen={open} />
    </Chain>
  );
}

/** The chain to the rows of a list; nothing while they are not known. */
export function RowsChain({
  about,
  rows,
  onOpen,
}: {
  about: string;
  rows: RowsBox | null;
  onOpen: () => void;
}) {
  return (
    rows && (
      <Chain label={`See where this comes from: ${about}`} onOpen={onOpen}>
        <StepsPop {...rows} onOpen={onOpen} />
      </Chain>
    )
  );
}
