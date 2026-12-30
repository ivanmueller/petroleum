// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg
// Follows: docs/design/references/linear/project-overview-with-progress-chart.jpg
//
// Page 1 of a parcel's page (F-552; as drawn for F-557, the board "1. Overview"): the bid first. What
// it could be worth, in two figures; what could stop a bid; what it would get; then what no record
// loaded can say. Every line has its source, and opens the part it comes from.

import type { ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { Folding } from './Folding';
import { isUnknown, type Figure, type Piece, type Said } from './glance';
import { SourceMark } from './SourceView';
import type { Source, SourceId } from './sources';

export type Part =
  'Overview' | 'Rights and geology' | 'Wells' | 'Land' | 'Access' | 'Value' | 'Documents';

const NOT_KNOWN = [
  ['Porosity and pressure', 'No survey of them is loaded'],
  ['Room in lines and plants', 'Not public. Ask the company that runs them'],
  ['Cost of a pad and pipe', 'No reliable public figure. Add your own under Value'],
  ['Who may use the roads', 'No road records are loaded'],
] as const;

const TAGS = { stop: 'tag-stop', limits: 'tag-review', oil: 'type-oil', gas: 'type-gas' } as const;
const words = (pieces: readonly Piece[]): ReactNode[] =>
  pieces.map((p, i) =>
    typeof p === 'string' ? (
      p
    ) : (
      <span key={i} className={`tag ${TAGS[p.tag]}`}>
        {p.text}
      </span>
    ),
  );
const unknown = ({ answer: [first] }: Said) => typeof first === 'string' && isUnknown(first);

function Section({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name}>
      <div className="home-head">
        <h2>{name}</h2>
      </div>
      {children}
    </section>
  );
}

export function Overview({
  worth,
  price,
  surface,
  held,
  zones,
  wells,
  sites,
  open,
  kindOf,
  onSource,
  onPart,
}: {
  worth: Figure;
  price: Figure;
  surface: Said;
  held: Said;
  zones: Said;
  wells: Said;
  sites: Said;
  /** The source open at the left. */
  open: SourceId | null;
  /** Null when there is nothing to show for it. */
  kindOf: (id: SourceId) => Source['kind'] | null;
  onSource: (id: SourceId) => void;
  onPart: (part: Part) => void;
}) {
  const mark = (source: SourceId, about: string) => {
    const kind = kindOf(source);
    return (
      kind && (
        <SourceMark
          id={source}
          {...{ kind, open, about }}
          onOpen={onSource}
          name={kind === 'notice' ? 'Notice' : 'How'}
        />
      )
    );
  };
  // A press anywhere on a line opens its part: the name's own goes up to it.
  const opens = (name: string, part: Part) => (
    <button type="button" title={`Opens ${part}`}>
      {name}
    </button>
  );
  const figure = (name: string, { answer, detail }: Figure, source: SourceId, part: Part) => (
    <div
      className={`glance-figure${isUnknown(answer) ? ' glance-unknown' : ''}`}
      onClick={() => {
        onPart(part);
      }}
    >
      <div className="glance-name">
        {opens(name, part)}
        {mark(source, name)}
      </div>
      <b>{answer}</b>
      {detail.map((line) => (
        <span key={line} className="quiet">
          {line}
        </span>
      ))}
    </div>
  );
  const line = (name: string, said: Said, source: SourceId, part: Part) => (
    <li
      className={unknown(said) ? 'glance-unknown' : undefined}
      onClick={() => {
        onPart(part);
      }}
    >
      <div className="glance-name">{opens(name, part)}</div>
      <div className="glance-said">
        <span className="glance-answer">{words(said.answer)}</span>
        {said.detail.length > 0 && <span className="quiet">{words(said.detail)}</span>}
      </div>
      <div className="glance-source">{mark(source, name)}</div>
      <Icon d="M6 3.5 10.5 8 6 12.5" size={12} />
    </li>
  );
  return (
    <>
      <Section name="What it could be worth">
        <div className="glance-figures">
          {figure('Most you could pay', worth, 'value', 'Value')}
          {figure('Past price nearby', price, 'price', 'Land')}
        </div>
      </Section>
      <Section name="What could stop a bid">
        <ul className="glance">
          {line('Surface', surface, 'restrictions', 'Access')}
          {line('Rights held', held, 'held', 'Rights and geology')}
        </ul>
      </Section>
      <Section name="What you would get">
        <ul className="glance">
          {line('Zones', zones, 'depth', 'Rights and geology')}
          {line('Wells nearby', wells, 'rate', 'Wells')}
          {line('Getting there', sites, 'site', 'Access')}
        </ul>
      </Section>
      <Folding
        title="Not known yet"
        noteFolded="Porosity and pressure, room in lines, pad costs, roads"
        folded
      >
        <dl className="glance-missing">
          {NOT_KNOWN.map(([what, why]) => (
            <div key={what}>
              <dt>{what}</dt>
              <dd>{why}</dd>
            </div>
          ))}
        </dl>
      </Folding>
    </>
  );
}
