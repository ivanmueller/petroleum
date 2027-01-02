// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg
//
// docs/design/console/parcel-frame-overview-1798697908-3491.dc.html
// Page 1 of a parcel's page (F-558, its approved board): three figures across the page, then what could
// stop a bid, what it would get and what changed. Each line's arrow goes to the part it comes
// from; no source slides in here (the owner, 2026-12-31). A figure and a chain icon say how they were
// come by while the pointer is on them, and a press opens the whole of it over the page (F-558-3).

import type { ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { Info } from '../home/Info';
import { hectares, named, regionName, regionOf } from '../home/model';
import { Fact, NoticeChain, RowsChain, Worked } from './Facts';
import { isUnknown, type Figure, type Said } from './glance';
import type { NoticeWords, RowsBox } from './overviewBoxes';

/** The boxes of rows, by what they are the rows of. */
export type RowsOf =
  | ('pay' | 'price' | 'held' | 'wells' | 'sites')
  /** Under Rights and geology: the wells in every zone offered, or in one. */
  | ('offered' | 'depth' | 'rock')
  /** On Wells: those of the zone compared. */
  | 'nearest'
  | `zone:${number}`
  /** In the zones of a fold, from its first to its last. */
  | `zones:${number}-${number}`;

export type Part =
  'Overview' | 'Rights and geology' | 'Wells' | 'Land' | 'Access' | 'Value' | 'Documents';

const MARKS = {
  bad: 'M4 4l8 8M12 4l-8 8',
  good: 'M3.5 8.5l3 3 6-7',
  flat: 'M4 8h8',
} as const;

/** Across the page, over the map and the lists. */
export function OverviewFacts({
  worth,
  price,
  bids,
  pay,
  sold,
  onBox,
}: {
  worth: Figure;
  price: Figure;
  /** How each was worked out; null when it is not known. */
  pay: RowsBox | null;
  sold: RowsBox | null;
  onBox: (box: 'pay' | 'price') => void;
  bids: Figure & { name: string };
}) {
  const worked = (box: 'pay' | 'price', { answer }: Figure, rows: RowsBox | null) =>
    rows && (
      <Worked
        answer={answer}
        rows={rows}
        onOpen={() => {
          onBox(box);
        }}
      />
    );
  return (
    <dl className="parcel-facts" aria-label="At a glance">
      <Fact
        name="Most you could pay"
        figure={worth}
        beside={<Info label="About this figure">A calculator, not an appraisal.</Info>}
      >
        {worked('pay', worth, pay)}
      </Fact>
      <Fact name="At the price land nearby sold for" figure={price}>
        {worked('price', price, sold)}
      </Fact>
      <Fact name={bids.name} figure={bids} />
    </dl>
  );
}

/** Under the map: the rest of what the notice says stands under the other parts. */
export function ShortDetails({ parcel }: { parcel: SaleParcel }) {
  return (
    <section aria-label="Details" className="over-details">
      <h2>Details</h2>
      <dl>
        <div>
          <dt>Type</dt>
          <dd>{parcel.contractType === null ? '– not given' : named(parcel.contractType)}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{parcel.hectares === null ? '– not given' : `${hectares(parcel.hectares)} ha`}</dd>
        </div>
        <div>
          <dt>Region</dt>
          <dd>{regionName(regionOf(parcel))}</dd>
        </div>
      </dl>
    </section>
  );
}

export function Overview({
  surface,
  held,
  zones,
  wells,
  sites,
  notice,
  rows,
  onPart,
  onNotice,
  onBox,
  children,
}: {
  surface: Said;
  held: Said;
  zones: Said;
  wells: Said;
  sites: Said;
  /** The notice's own words behind the lines that come from it. */
  notice: {
    title: string;
    contractNo: string;
    surface: NoticeWords | null;
    rights: NoticeWords | null;
  };
  /** The rows behind the lines that come from a list; null while it is not known. */
  rows: Record<'held' | 'wells' | 'sites', RowsBox | null>;
  onPart: (part: Part) => void;
  onBox: (box: RowsOf) => void;
  /** Opens the notice at one of its entries. */
  onNotice: (entry: string) => void;
  /** What changed. */
  children: ReactNode;
}) {
  const fromNotice = (about: string, words: NoticeWords | null) => (
    <NoticeChain
      {...{ about, words, onNotice }}
      title={notice.title}
      contractNo={notice.contractNo}
    />
  );
  const fromRows = (about: string, box: 'held' | 'wells' | 'sites') => (
    <RowsChain
      about={about}
      rows={rows[box]}
      onOpen={() => {
        onBox(box);
      }}
    />
  );
  const line = (
    about: string,
    { answer, detail, mark = 'flat' }: Said,
    part: Part,
    from: ReactNode,
    marked = false,
  ) => (
    <li className={isUnknown(answer) ? 'over-unknown' : undefined}>
      {marked && (
        <span className={`over-mark over-${mark}`}>
          <Icon d={MARKS[mark]} size={12} />
        </span>
      )}
      <div>
        <div className="over-answer">
          {answer}
          {from}
        </div>
        {detail !== '' && <p>{detail}</p>}
      </div>
      <button
        type="button"
        className="ib over-go"
        aria-label={`More about ${about}, under ${part}`}
        title={`Opens ${part}`}
        onClick={() => {
          onPart(part);
        }}
      >
        <Icon d="M6 3.5 10.5 8 6 12.5" size={14} />
      </button>
    </li>
  );
  return (
    <div className="over">
      <section aria-label="What could stop a bid" className="over-section">
        <div className="over-head">
          <h2>What could stop a bid</h2>
        </div>
        <ul className="over-lines">
          {line('the surface', surface, 'Access', fromNotice('the surface', notice.surface), true)}
          {line('who holds it', held, 'Land', fromRows('who holds it', 'held'), true)}
        </ul>
      </section>
      <section aria-label="What you would get" className="over-section">
        <div className="over-head">
          <h2>What you would get</h2>
          <Info label="About this list">
            Not known yet: porosity and pressure, room in the lines, pad costs.
          </Info>
        </div>
        <ul className="over-lines">
          {line('the zones', zones, 'Rights and geology', fromNotice('the zones', notice.rights))}
          {line('the wells nearby', wells, 'Wells', fromRows('the wells nearby', 'wells'))}
          {line('getting there', sites, 'Access', fromRows('getting there', 'sites'))}
        </ul>
      </section>
      {children}
    </div>
  );
}
