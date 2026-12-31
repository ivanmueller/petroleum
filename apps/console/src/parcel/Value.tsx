// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg
// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/novi/basins-by-inventory-with-ranked-stacked-bars.jpg
//
// What the parcel could be worth (F-552-6; redrawn in F-557-7): the answer beside what the same land
// sold for, after Stripe's figures; the figures it starts from, read here and changed in a panel that
// slides in (FiguresForm.tsx); then what moves it and where the money goes, after Novi's ranked bars
// and its bar cut into parts over a legend.

import type { ReactNode } from 'react';

import { DISCOUNT_PCT, VALUE_YEARS, type ParcelValue } from '@grain/domain';

import type { OilPrices } from '../api/prices';
import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { count, fullDay } from '../home/model';
import { median, perHectare } from '../home/nearby';
import { MIDDLE_OF } from './around';
import type { FirstYear } from './firstYear';
import { monthName } from './months';
import { BESIDE, DUVERNAY_FIGURES } from './slides';
import { pricesOf, type Source, type SoldNear, type SourceId } from './sources';
import { SourceMark } from './SourceView';
import type { WellsState } from './useAround';
import type { Asked } from './useGround';
import {
  FIGURES,
  hectareText,
  isDuvernay,
  mostTenths,
  mostText,
  newestPrice,
  tenths,
  type FigureKey,
  type Typed,
  type Worked,
} from './figures';

const CASES = ['low', 'middle', 'high'] as const;

const CASE_NAMES = { low: 'Weak', middle: 'Middle', high: 'Strong' } as const;
const PENCIL = 'M10.5 3 13 5.5 5.5 13H3v-2.5L10.5 3Z';
const FIGURE_OF = Object.fromEntries(FIGURES.map((f) => [f.key, f])) as Record<
  FigureKey,
  (typeof FIGURES)[number]
>;

/** What stands at the source of a figure with none. */
function whyNone(
  key: FigureKey,
  placed: boolean,
  wells: WellsState,
  first: FirstYear | null,
  prices: Asked<OilPrices | 'none'>,
): string {
  switch (key) {
    case 'price':
      return prices.phase === 'loading'
        ? '…'
        : prices.phase === 'failed'
          ? '– could not be loaded'
          : '– no price is loaded';
    case 'oil':
    case 'fallSecond':
    case 'fallAfter':
      if (!placed) return '– no shape to look around';
      if (wells.phase === 'loading' || (wells.phase === 'ready' && wells.production === null))
        return '…';
      if (wells.phase === 'failed') return '– could not be loaded';
      if (first === null) return '– the zones offered are not settled';
      return first.failed > 0 ? '– not every well could be loaded' : '– too few wells nearby';
    case 'royalty':
      return '– follows the others';
    case 'road':
      return 'Road, pad and pipe';
    default:
      return '– none loaded for these zones';
  }
}

const NAMES: Partial<Record<FigureKey, { id: SourceId; name: string }>> = {
  fallSecond: { id: 'first', name: 'Nearby wells' },
  fallAfter: { id: 'first', name: 'Nearby wells' },
  well: { id: 'wellcost', name: `Company slides, p. ${String(DUVERNAY_FIGURES.well.slide.page)}` },
  running: {
    id: 'running',
    name: `Company slides, p. ${String(DUVERNAY_FIGURES.running.slide.page)}`,
  },
  royalty: { id: 'royalty', name: 'Worked out' },
  landPerWell: { id: 'spacing', name: 'Worked out' },
};

/** One middle well's sales, cut into what each cost takes, over its own legend. */
function MoneyGoes({ value, road }: { value: ParcelValue; road: string | null }) {
  const sales = Number(value.sales);
  const [left, today, most] = [value.left, value.oneWell, value.most].map(Number) as [
    number,
    number,
    number,
  ];
  const costs = [
    ['royalty', 'Royalty', Number(value.royalty)],
    ['running', 'Running cost', Number(value.running)],
    ['well', 'The well', Number(value.well)],
  ] as const;
  const share = (n: number) => Math.round((n / sales) * 100);
  const all = Math.max(sales, sales - left);
  // The last share is what the others leave, so that they come to 100.
  const rest = 100 - costs.reduce((sum, [, , n]) => sum + share(n), 0);
  const pct = (n: number) => `${n < 0 ? '–' : ''}${String(Math.abs(n))}%`;
  return (
    <section aria-label="Where the money goes">
      <div className="home-head">
        <h2>
          Where the money goes{' '}
          <span className="parcel-note">one middle well over {VALUE_YEARS} years</span>
        </h2>
      </div>
      <div className="value-stack" aria-hidden="true">
        {costs.map(([key, , n]) => (
          <i key={key} className={`value-${key}`} style={{ flexGrow: n / all }} />
        ))}
        {left > 0 && <i className="value-left" style={{ flexGrow: left / all }} />}
        {/* Where the sales end, when they do not pay for it all. */}
        {left < 0 && <u style={{ left: `${String((sales / all) * 100)}%` }} />}
      </div>
      <div className="data-table parcel-table parcel-two value-table value-parts">
        <table>
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col" className="number">
                Share of sales
              </th>
              <th scope="col" className="number">
                C$ million
              </th>
            </tr>
          </thead>
          <tbody>
            {costs.map(([key, name, n]) => (
              <tr key={key}>
                <th scope="row">
                  <i className={`holder-swatch value-${key}`} aria-hidden="true" />
                  {name}
                </th>
                <td className="number">{pct(share(n))}</td>
                <td className="number">{tenths(n)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">
                {left > 0 && <i className="holder-swatch value-left" aria-hidden="true" />}
                Left over
              </th>
              <td className="number">{pct(rest)}</td>
              <td className="number home-strong">{tenths(left)}</td>
            </tr>
            <tr className="value-sum">
              <th scope="row">Oil sales</th>
              <td className="number">100%</td>
              <td className="number">{tenths(sales)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="parcel-sources">
        {most < 0.05
          ? `At ${DISCOUNT_PCT}% a year that is worth ${tenths(today)} today${road === null ? '' : `, before ${tenths(Number(road))} for the road, pad and pipe`}: nothing could be paid.`
          : `The ${tenths(left)} comes in over ${String(VALUE_YEARS)} years. At ${DISCOUNT_PCT}% a year it is worth ${tenths(today)} today, and ${Number(value.wells).toFixed(2)} wells fit${road === null ? '' : `, less ${tenths(Number(road))} for the road, pad and pipe`}: ${tenths(most)}.`}
      </p>
    </section>
  );
}

/** What could be paid if one figure were 20% worse or better: the one that moves it most first. */
function Moves({ moves, most }: { moves: Worked['moves']; most: number }) {
  const list = [...moves].sort(
    (a, b) => Math.abs(b.better - b.worse) - Math.abs(a.better - a.worse),
  );
  // Nothing could be paid either way: the bars would say so of each figure twice.
  const none = [most, ...list.flatMap((m) => [most + m.worse, most + m.better])].every(
    (n) => n < 0.05,
  );
  const paid = (n: number) => (n < 0.05 ? '0' : tenths(n));
  const ends = list.flatMap((m) => [m.worse, m.better]);
  const [low, high] = [Math.min(0, ...ends), Math.max(0, ...ends)];
  const at = (n: number) => (high === low ? 50 : ((n - low) / (high - low)) * 100);
  // To the left for less, to the right for more: a stronger well that sells at a loss loses more.
  const bar = (move: number, kind: 'worse' | 'better') => {
    const [from, to] = [at(Math.min(0, move)), at(Math.max(0, move))];
    const left = move < 0 || (move === 0 && kind === 'worse');
    return (
      <>
        <i
          className={`value-${kind}`}
          style={{ left: `${String(from)}%`, width: `${String(to - from)}%` }}
        />
        <b style={left ? { right: `${String(100 - from)}%` } : { left: `${String(to)}%` }}>
          <span className="home-hidden">{kind === 'worse' ? 'Worse: ' : 'Better: '}</span>
          {paid(most + move)}
        </b>
      </>
    );
  };
  return (
    <section aria-label="What moves the answer">
      <div className="home-head">
        <h2>
          What moves the answer{' '}
          <span className="parcel-note">
            what you could pay if a figure is 20% worse or better, C$ million
          </span>
        </h2>
      </div>
      {none ? (
        <p className="value-says value-none">
          Nothing could be paid, even with any one of the figures 20% better.
        </p>
      ) : (
        <div className="value-moves">
          <dl>
            {list.map(({ name, worse, better }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <span className="value-track">
                    {bar(worse, 'worse')}
                    {bar(better, 'better')}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          <div className="value-now" aria-hidden="true">
            <span className="value-track">
              <u style={{ left: `${String(at(0))}%` }}>
                <em>{paid(most)}</em>
              </u>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

/** The figures in rows of three: what it earns, how it falls and the land it needs, what it costs. */
const SHOWN: readonly FigureKey[] = [
  ...(['price', 'oil', 'royalty'] as const),
  ...(['fallSecond', 'fallAfter', 'landPerWell'] as const),
  ...(['well', 'running', 'road'] as const),
];

export function Value({
  parcel,
  placed,
  waiting,
  worked,
  typed,
  editing,
  onEdit,
  onPutBack,
  wells,
  first,
  prices,
  sold,
  took,
  open,
  sources,
  onSource,
  onRetry,
}: {
  parcel: SaleParcel;
  /** It has a shape, so the wells near it can be found. */
  placed: boolean;
  /** The wells or the price are still asked for. */
  waiting: boolean;
  worked: Worked;
  typed: Typed;
  /** The figures are open at the right, to be changed. */
  editing: boolean;
  onEdit: () => void;
  onPutBack: () => void;
  wells: WellsState;
  first: FirstYear | null;
  prices: Asked<OilPrices | 'none'>;
  sold: SoldNear;
  /** Whether each of those took in the zones offered. */
  took: readonly (string | null)[];
  open: SourceId | null;
  sources: Partial<Record<SourceId, Source | null>>;
  onSource: (id: SourceId) => void;
  onRetry: () => void;
}) {
  const mark = (id: SourceId, name: string, about: string) => {
    const kind = sources[id]?.kind;
    return kind && <SourceMark {...{ id, kind, open, about, name }} onOpen={onSource} />;
  };
  const unread = first?.failed ?? 0;
  const failed = prices.phase === 'failed' || wells.phase === 'failed' || unread > 0;
  const price = newestPrice(
    prices.phase === 'ready' && prices.answer !== 'none' ? prices.answer : null,
  );
  const wellsName = first && `${String(first.wells.length)} wells`;
  const sourceOf = (key: FigureKey): ReactNode => {
    if (typed[key] !== undefined) return <span className="quiet">Your own figure</span>;
    if (worked.shown[key] !== '') {
      const { id, name } =
        key === 'price' && price
          ? { id: 'oilprice' as const, name: `Price bulletin, ${monthName(price.month)}` }
          : key === 'oil'
            ? { id: 'first' as const, name: wellsName ?? '' }
            : (NAMES[key] ?? { id: null, name: '' });
      const about = FIGURE_OF[key].name;
      if (id !== null) return mark(id, name, about);
    }
    return <span className="quiet">{whyNone(key, placed, wells, first, prices)}</span>;
  };
  const { middle, missing } = worked;
  const cell = (say: (value: ParcelValue) => string) =>
    CASES.map((c) => {
      const value = worked[c];
      return (
        <td key={c} className="number">
          {value ? say(value) : '–'}
        </td>
      );
    });
  const paidIn = (v: ParcelValue) =>
    v.paidIn === null ? `Over ${String(VALUE_YEARS)}` : Number(v.paidIn).toFixed(1);
  const same = pricesOf(sold.filter((_, i) => took[i] === 'all' || took[i] === 'part'));
  const middlePaid = median(same);
  const paid = middlePaid === null ? null : Math.round(middlePaid * 100) / 100;
  const fits = middle === null ? null : Number(middle.wells);
  const own = Object.keys(typed).length > 0;
  return (
    <>
      <section aria-label="What the parcel could be worth">
        <div className="home-head">
          <h2>
            What the parcel could be worth{' '}
            <span className="parcel-note">a calculator, not an appraisal</span>
          </h2>
        </div>
        <dl className="parcel-figures value-lead">
          <div>
            <dt>Most you could pay</dt>
            <dd>
              {middle ? mostText(middle) : '–'}
              {middle && hectareText(middle) !== '–' && <span>{hectareText(middle)}/ha</span>}
            </dd>
          </div>
          <div>
            <dt>Same zones sold for</dt>
            <dd>
              {paid === null ? '–' : perHectare(paid)}
              <span>
                {same.length === 0
                  ? 'no sale known nearby'
                  : same.length === 1
                    ? 'the one sale nearby'
                    : `middle of ${String(same.length)} sales nearby`}
              </span>
            </dd>
          </div>
          <div>
            <dt>Wells that fit</dt>
            <dd>
              {fits === null ? '–' : fits.toFixed(2)}
              {fits !== null && fits < 1 && (
                <span>
                  <span className="tag tag-review">Needs land beside it</span>
                </span>
              )}
            </dd>
          </div>
        </dl>
        <div role="status">
          {middle === null && (
            <p className="value-missing">
              {waiting
                ? 'Reading the nearby wells and the price of oil.'
                : missing.length > 0
                  ? `Nothing can be worked out yet. These have no standard figure here, so add your own under Your figures: ${missing.join(', ').toLowerCase()}.`
                  : 'The notice gives no size for this parcel, so nothing can be worked out.'}
            </p>
          )}
        </div>
        {failed && (
          <p className="value-missing">
            {unread > 0
              ? `The production of ${count(unread, 'nearby well')} could not be loaded, so the figures from nearby wells leave ${unread === 1 ? 'it' : 'them'} out.`
              : 'Some of what this starts from could not be loaded.'}{' '}
            <button type="button" className="link" onClick={onRetry}>
              Try again
            </button>
          </p>
        )}
        {middle && (
          <p className="value-says">
            {Number(middle.most) < 0.05
              ? `Nothing could be paid and still earn ${DISCOUNT_PCT}% a year. It counts oil only, not the gas sold with it.`
              : `Paying that much, you would earn ${DISCOUNT_PCT}% a year and nothing more. It takes the wells to work, and counts oil only, not the gas sold with it.`}
          </p>
        )}
        <div className="data-table parcel-table parcel-two value-table value-cases">
          <table>
            <thead>
              <tr>
                <th scope="col">If the well is</th>
                {CASES.map((c) => (
                  <th key={c} scope="col" className="number">
                    {CASE_NAMES[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">First-year oil, bbl/d</th>
                {CASES.map((c) => (
                  <td key={c} className="number">
                    {worked.oil[c] === null
                      ? '–'
                      : Math.round(Number(worked.oil[c])).toLocaleString('en-CA')}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">Pays for itself in, years</th>
                {cell(paidIn)}
              </tr>
              <tr>
                <th scope="row">One well after its cost, C$ million</th>
                {cell((v) => tenths(Number(v.oneWell)))}
              </tr>
              <tr className="value-sum">
                <th scope="row">Most you could pay, C$ million</th>
                {cell((v) => mostTenths(Number(v.most)))}
              </tr>
            </tbody>
          </table>
        </div>
        {middle && worked.low === null && (
          <p className="parcel-sources">
            Weak and Strong need {MIDDLE_OF} nearby wells with a whole first year.
          </p>
        )}
        <p className="parcel-sources">
          {typed.oil === undefined && worked.shown.oil !== '' && (
            <span>{mark('first', `${wellsName ?? ''} nearby`, 'First-year oil')}</span>
          )}
          <span>{mark('value', 'How it is worked out', 'Most you could pay')}</span>
        </p>
      </section>
      <section aria-label="Your figures">
        <div className="home-head">
          <h2>
            Your figures{' '}
            <span className="parcel-note">
              {own ? 'with your own among them' : 'the standard ones, until you change them'}
            </span>
          </h2>
          <div className="value-acts">
            {own && (
              <button type="button" className="link" onClick={onPutBack}>
                Put them back
              </button>
            )}
            <button
              type="button"
              className="button button-small"
              aria-pressed={editing}
              onClick={onEdit}
            >
              <Icon d={PENCIL} size={12} />
              Edit
            </button>
          </div>
        </div>
        <dl className="value-figures">
          {SHOWN.map((key) => {
            const { name, unit } = FIGURE_OF[key];
            const value = worked.shown[key];
            return (
              <div key={key}>
                <dt>{name}</dt>
                <dd>
                  {value === '' ? '–' : value} {value !== '' && <span>{unit}</span>}
                </dd>
                <dd className="value-from">{sourceOf(key)}</dd>
              </div>
            );
          })}
        </dl>
        {price?.keptFrom && typed.price === undefined && (
          <p className="parcel-sources">
            The oil price of {monthName(price.month)} was last read on {fullDay(price.keptFrom)}.
            The latest load did not read it again.
          </p>
        )}
      </section>
      {middle && <Moves moves={worked.moves} most={Number(middle.most)} />}
      {middle && <MoneyGoes value={middle} road={worked.road} />}
      {isDuvernay(parcel) && (
        <section aria-label="Does it look right?">
          <div className="home-head">
            <h2>
              Does it look right?{' '}
              <span className="parcel-note">our middle case beside what a company says</span>
            </h2>
          </div>
          <div className="data-table parcel-table parcel-two value-table value-beside">
            <table>
              <thead>
                <tr>
                  <th scope="col">Figure</th>
                  <th scope="col" className="number">
                    Ours
                  </th>
                  <th scope="col" className="number">
                    {BESIDE.company}’s
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Cost of one well, C$ million</th>
                  <td className="number">{middle ? tenths(Number(middle.well)) : '–'}</td>
                  <td className="number">{BESIDE.well}</td>
                </tr>
                <tr>
                  <th scope="row">Pays for itself in, years</th>
                  <td className="number">{middle ? paidIn(middle) : '–'}</td>
                  <td className="number">{BESIDE.paidIn}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="parcel-sources">
            Theirs are paid by their gas as well, at US$60 oil, in the Montney and the Duvernay.
          </p>
          <p className="parcel-sources">
            <span>
              {mark(
                'beside',
                `Company slides, p. ${String(BESIDE.slide.page)}`,
                'What a company says',
              )}
            </span>
          </p>
        </section>
      )}
    </>
  );
}
