// Follows: docs/design/references/stripe/full-page-form-with-choices.jpg
// Follows: docs/design/references/novi/basins-by-inventory-with-ranked-stacked-bars.jpg
//
// What the parcel could be worth (F-552-6; the board "6. Value"): a calculator whose every figure can be
// typed over, after Stripe's form, its answer above it; then what it is made of and what moves it, after
// Novi's bars, each with its figure beside it.

import type { CSSProperties, ReactNode } from 'react';

import { DISCOUNT_PCT, VALUE_YEARS, type ParcelValue } from '@grain/domain';

import type { OilPrices } from '../api/prices';
import type { SaleParcel } from '../api/landSales';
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
  millions,
  mostText,
  newestPrice,
  paidText,
  type FigureKey,
  type Typed,
  type Worked,
} from './figures';

const CASES = ['low', 'middle', 'high'] as const;

const oilText = (bbl: string | null) =>
  bbl === null ? '–' : `${Math.round(Number(bbl)).toLocaleString('en-CA')} bbl/d`;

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
      return 'Your own figure';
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

function Bar({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return (
    <div className="value-bar">
      <dt>{name}</dt>
      <dd>
        <span className="value-track" aria-hidden="true">
          {children}
        </span>
        <span className="value-amount">{value}</span>
      </dd>
    </div>
  );
}
const across = (left: number, width: number): CSSProperties => ({
  left: `${String(Math.max(0, Math.min(100, left)))}%`,
  width: `${String(Math.max(0, Math.min(100, width)))}%`,
});

/** One middle well: each cost takes its piece off the sales, from the right. */
function MoneyGoes({ value }: { value: ParcelValue }) {
  const sales = Number(value.sales);
  const left = Number(value.left);
  let at = sales;
  const taken = [
    ['Royalty', Number(value.royalty)],
    ['Running cost', Number(value.running)],
    ['The well', Number(value.well)],
  ].map(([name, cost]) => {
    const [from, to] = [Math.max(0, at - Number(cost)), Math.max(0, at)];
    at -= Number(cost);
    return { name: String(name), cost: Number(cost), from, to };
  });
  const share = (n: number) => (sales > 0 ? (n / sales) * 100 : 0);
  const one = (n: number) => `${n < 0 ? '–' : ''}${Math.abs(n).toFixed(1)}`;
  return (
    <section aria-label="Where the money goes">
      <div className="home-head">
        <h2>Where the money goes</h2>
      </div>
      <p className="parcel-note value-under">
        One middle well over {VALUE_YEARS} years, C$ million
      </p>
      <dl className="value-bars">
        <Bar name="Oil sales" value={one(sales)}>
          <i style={across(0, 100)} />
        </Bar>
        {taken.map(({ name, cost, from, to }) => (
          <Bar key={name} name={name} value={one(cost)}>
            <i style={across(share(from), share(to - from))} />
          </Bar>
        ))}
        <Bar name={left < 0 ? 'Short by' : 'Left over'} value={one(Math.abs(left))}>
          <i className="value-good" style={across(0, share(left))} />
        </Bar>
      </dl>
    </section>
  );
}

const signed = (n: number) => {
  const size = Math.abs(n).toFixed(1);
  return size === '0.0' ? size : `${n < 0 ? '–' : '+'}${size}`;
};

/** To the left of the middle for less, to the right for more: a stronger well that sells at a loss
 *  loses more. */
const side = (share: number) => across(50 + Math.min(0, share) * 48, Math.abs(share) * 48);

function Moves({ moves }: { moves: Worked['moves'] }) {
  const most = Math.max(...moves.flatMap((m) => [Math.abs(m.worse), Math.abs(m.better)]), 0.01);
  return (
    <section aria-label="What moves the answer">
      <div className="home-head">
        <h2>What moves the answer</h2>
      </div>
      <p className="parcel-note value-under">
        Each figure 20% worse (grey) or better (blue), C$ million
      </p>
      <dl className="value-bars value-moves">
        {moves.map(({ name, worse, better }) => (
          <Bar key={name} name={name} value={`${signed(worse)} / ${signed(better)}`}>
            <i className="value-bad" style={side(worse / most)} />
            <i className="value-good" style={side(better / most)} />
            <u />
          </Bar>
        ))}
      </dl>
    </section>
  );
}

export function Value({
  parcel,
  placed,
  waiting,
  worked,
  typed,
  onTyped,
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
  onTyped: (typed: Typed) => void;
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
      const about = FIGURES.find((f) => f.key === key)?.name ?? '';
      if (id !== null) return mark(id, name, about);
    }
    return <span className="quiet">{whyNone(key, placed, wells, first, prices)}</span>;
  };
  const { middle, missing, wrong } = worked;
  const cell = (say: (value: ParcelValue) => string) =>
    CASES.map((c) => {
      const value = worked[c];
      return (
        <td key={c} className="number">
          {value ? say(value) : '–'}
        </td>
      );
    });
  const same = sold.filter((_, i) => took[i] === 'all' || took[i] === 'part');
  const middlePaid = median(pricesOf(same));
  const paid = middlePaid === null ? null : Math.round(middlePaid * 100) / 100;
  const fits = middle === null ? null : Number(middle.wells);
  const beside = isDuvernay(parcel);
  return (
    <>
      <section aria-label="What the parcel could be worth">
        <div className="home-head">
          <h2>
            What the parcel could be worth{' '}
            <span className="parcel-note">a calculator, not an appraisal</span>
          </h2>
        </div>
        <div className="data-table value-answer">
          <table>
            <thead>
              <tr>
                <th scope="col" aria-label="Figure" />
                <th scope="col" className="number">
                  Low
                </th>
                <th scope="col" className="number">
                  Middle
                </th>
                <th scope="col" className="number">
                  High
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  First-year oil, one well{' '}
                  {typed.oil === undefined &&
                    worked.shown.oil !== '' &&
                    mark('first', wellsName ?? '', 'First-year oil, one well')}
                </th>
                {CASES.map((c) => (
                  <td key={c} className="number">
                    {oilText(worked.oil[c])}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">One well, after its cost</th>
                {cell((v) => millions(v.oneWell))}
              </tr>
              <tr>
                <th scope="row">Pays for itself in</th>
                {cell((v) => paidText(v, VALUE_YEARS))}
              </tr>
              <tr>
                <th scope="row">Wells that fit</th>
                {cell((v) => Number(v.wells).toFixed(1))}
              </tr>
              <tr className="value-top">
                <th scope="row">
                  Most you could pay {mark('value', 'Worked out', 'Most you could pay')}
                </th>
                {cell(mostText)}
              </tr>
              <tr>
                <th scope="row">For each hectare</th>
                {cell(hectareText)}
              </tr>
            </tbody>
          </table>
        </div>
        <div role="status">
          {middle === null && (
            <p className="value-missing">
              {waiting
                ? 'Reading the nearby wells and the price of oil.'
                : missing.length > 0
                  ? `A figure below is ${wrong.size > 0 ? 'not a number it can be' : 'empty'}, so nothing can be worked out yet: ${missing.join(', ').toLowerCase()}.`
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
        {middle && worked.low === null && (
          <p className="parcel-note value-note">
            Low and High need {MIDDLE_OF} nearby wells with a whole first year.
          </p>
        )}
        {fits !== null && fits < 1 && (
          <p className="parcel-note value-note">
            Less than one whole well fits: it would need land beside this parcel too.
          </p>
        )}
        <p className="parcel-note value-note">
          {middle &&
            `At these prices you would earn ${DISCOUNT_PCT}% a year and nothing more. It assumes the wells work, and counts oil only, not the gas sold with it. `}
          {paid !== null &&
            (pricesOf(same).length === 1
              ? `The one nearby sale that took in these zones went for ${perHectare(paid)}.`
              : `The middle of ${String(pricesOf(same).length)} nearby sales that took in these zones is ${perHectare(paid)}.`)}
        </p>
      </section>
      <section aria-label="Your figures">
        <div className="home-head">
          <h2>
            Your figures <span className="parcel-note">change any, everything here follows</span>
          </h2>
          {Object.keys(typed).length > 0 && (
            <button
              type="button"
              className="link"
              onClick={() => {
                onTyped({});
              }}
            >
              Put them back
            </button>
          )}
        </div>
        <div className="data-table value-figures">
          <table>
            <thead>
              <tr>
                <th scope="col">Figure</th>
                <th scope="col" className="number" data-column="figure">
                  Value
                </th>
                <th scope="col" data-column="unit">
                  Unit
                </th>
                <th scope="col" data-column="from">
                  Source
                </th>
              </tr>
            </thead>
            <tbody>
              {FIGURES.map(({ key, name, unit }) => (
                <tr key={key}>
                  <th scope="row">
                    <label htmlFor={`value-${key}`}>{name}</label>
                  </th>
                  <td className="number">
                    <input
                      id={`value-${key}`}
                      className="value-input"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="–"
                      maxLength={12}
                      value={worked.shown[key]}
                      aria-invalid={wrong.has(key)}
                      onChange={(e) => {
                        onTyped({ ...typed, [key]: e.target.value });
                      }}
                    />
                  </td>
                  <td>{unit}</td>
                  <td>{sourceOf(key)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {price?.keptFrom && typed.price === undefined && (
          <p className="parcel-note value-note">
            The oil price of {monthName(price.month)} was last read on {fullDay(price.keptFrom)}.
            The latest load did not read it again.
          </p>
        )}
      </section>
      {middle && (
        <div className="value-two">
          <MoneyGoes value={middle} />
          <Moves moves={worked.moves} />
        </div>
      )}
      {beside && (
        <section aria-label="Does it look right?">
          <div className="home-head">
            <h2>
              Does it look right?{' '}
              <span className="parcel-note">our middle case beside what a company says</span>
            </h2>
          </div>
          <div className="data-table value-beside">
            <table>
              <thead>
                <tr>
                  <th scope="col" aria-label="Figure" />
                  <th scope="col" className="number">
                    Ours
                  </th>
                  <th scope="col" className="number">
                    {BESIDE.company} says
                  </th>
                  <th scope="col" data-column="from">
                    Source
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    'First-year oil, one well',
                    worked.oil.middle && oilText(worked.oil.middle),
                    '– 90 days only',
                  ],
                  ['Cost of one well', middle && millions(middle.well), `C$${BESIDE.well} million`],
                  [
                    'Pays for itself in',
                    middle && paidText(middle, VALUE_YEARS),
                    `${BESIDE.paidIn} years`,
                  ],
                ].map(([name, ours, theirs]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td className="number">{ours ?? '–'}</td>
                    <td className="number">{theirs}</td>
                    <td>
                      {mark(
                        'beside',
                        `Company slides, p. ${String(BESIDE.slide.page)}`,
                        name ?? '',
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="parcel-note value-note">
            Its wells are in the Montney and the Duvernay, are paid by their gas as well, and are
            worked out at US$60 oil.
          </p>
        </section>
      )}
    </>
  );
}
