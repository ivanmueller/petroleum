// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg
//
// docs/design/console/parcel-frame-overview-1798697908-3491.dc.html
// Page 1 of a parcel's page (F-558, its approved board): three figures across the page, then what could
// stop a bid, what it would get and what changed. Each line opens the part it comes from.

import type { ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { Info } from '../home/Info';
import { hectares, named, regionName, regionOf } from '../home/model';
import { isUnknown, type Figure, type Said } from './glance';
import type { SourceId } from './sources';

export type Part =
  'Overview' | 'Rights and geology' | 'Wells' | 'Land' | 'Access' | 'Value' | 'Documents';

const CHAIN =
  'M6.8 9.2a2.8 2.8 0 0 0 4 0l2.2-2.2a2.8 2.8 0 0 0-4-4L8 4M9.2 6.8a2.8 2.8 0 0 0-4 0L3 9a2.8 2.8 0 0 0 4 4l1-1';
const MARKS = {
  bad: 'M4 4l8 8M12 4l-8 8',
  good: 'M3.5 8.5l3 3 6-7',
  flat: 'M4 8h8',
} as const;

interface Sources {
  /** The source open at the left. */
  open: SourceId | null;
  /** There is something to show for it. */
  has: (id: SourceId) => boolean;
  onSource: (id: SourceId) => void;
}

/** Across the page, over the map and the lists. */
export function OverviewFacts({
  worth,
  price,
  bids,
  open,
  has,
  onSource,
}: {
  worth: Figure;
  price: Figure;
  bids: Figure & { name: string };
} & Sources) {
  const fact = (
    name: string,
    { answer, detail }: Figure,
    source: SourceId | null,
    about?: ReactNode,
  ) => (
    <div className={isUnknown(answer) ? 'fact-unknown' : undefined}>
      <dt>
        {name}
        {about}
      </dt>
      <dd>
        {source !== null && !isUnknown(answer) && has(source) ? (
          <button
            type="button"
            className="fact-worked"
            aria-label={`${answer}, see how it was worked out`}
            aria-pressed={open === source}
            onClick={() => {
              onSource(source);
            }}
          >
            {answer}
          </button>
        ) : (
          answer
        )}
      </dd>
      {detail.map((line) => (
        <dd key={line} className="fact-under">
          {line}
        </dd>
      ))}
    </div>
  );
  return (
    <dl className="parcel-facts" aria-label="At a glance">
      {fact(
        'Most you could pay',
        worth,
        'value',
        <Info label="About this figure">A calculator, not an appraisal.</Info>,
      )}
      {fact('At the price land nearby sold for', price, 'price')}
      {fact(bids.name, bids, null)}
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
  open,
  has,
  onSource,
  onPart,
  children,
}: {
  surface: Said;
  held: Said;
  zones: Said;
  wells: Said;
  sites: Said;
  onPart: (part: Part) => void;
  /** What changed. */
  children: ReactNode;
} & Sources) {
  const line = (
    about: string,
    { answer, detail, mark = 'flat' }: Said,
    part: Part,
    { source = null, marked = false }: { source?: SourceId | null; marked?: boolean } = {},
  ) => {
    const last = answer.lastIndexOf(' ') + 1;
    return (
      <li className={isUnknown(answer) ? 'over-unknown' : undefined}>
        {marked && (
          <span className={`over-mark over-${mark}`}>
            <Icon d={MARKS[mark]} size={12} />
          </span>
        )}
        <div>
          <p className="over-answer">
            {source !== null && has(source) ? (
              <>
                {/* The chain stays by the last word. */}
                {answer.slice(0, last)}
                <span className="over-last">
                  {answer.slice(last)}
                  <button
                    type="button"
                    className="over-chain"
                    aria-label={`Read this in the sale notice: ${about}`}
                    title="Read this in the sale notice"
                    aria-pressed={open === source}
                    onClick={() => {
                      onSource(source);
                    }}
                  >
                    <Icon d={CHAIN} size={14} />
                  </button>
                </span>
              </>
            ) : (
              answer
            )}
          </p>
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
  };
  return (
    <div className="over">
      <section aria-label="What could stop a bid" className="over-section">
        <div className="over-head">
          <h2>What could stop a bid</h2>
        </div>
        <ul className="over-lines">
          {line('the surface', surface, 'Access', { source: 'restrictions', marked: true })}
          {line('who holds it', held, 'Land', { marked: true })}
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
          {line('the zones', zones, 'Rights and geology', { source: 'notice' })}
          {line('the wells nearby', wells, 'Wells')}
          {line('getting there', sites, 'Access')}
        </ul>
      </section>
      {children}
    </div>
  );
}
