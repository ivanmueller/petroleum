// Follows: docs/design/references/tradingview/order-lines-with-price-tags-on-a-chart.jpg
// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg
// Follows: docs/design/references/novi/well-sticks-by-operator-with-decline-and-total-charts.jpg

import { useState, type KeyboardEvent } from 'react';

import { count, fullDay, type Day } from '../home/model';
import { dollars, PAST_YEARS, perHectare } from '../home/nearby';
import { yearsBefore } from '../home/useNearby';
import type { PricedSale, Prices } from './prices';
import { showSold, type Shown } from './shown';
import { tookText } from './sources';

/** The prices off the scale that are written out; more are counted. */
const OVER_SHOWN = 3;

const PriceFigure = ({ name, price }: { name: string; price: number | null }) => (
  <div>
    <dt>{name}</dt>
    <dd>
      {price === null ? '–' : dollars(price)} <span>C$/ha</span>
    </dd>
  </div>
);

/** Every sale near a parcel by its day and its price, and the middle price as a line (F-557-4). */
export function PriceChart({
  prices: { sales, middle, same, latest, scale, over },
  today,
  shown,
  onShow,
}: {
  prices: Prices;
  today: Day;
  shown: string | null;
  onShow: (thing: Shown) => void;
}) {
  // One dot is reached by Tab, and the arrows go from it to the others.
  const [reached, setReached] = useState(sales.length - 1);
  const { step, steps, top } = scale;
  const from = yearsBefore(today, PAST_YEARS);
  const share = (day: Day) =>
    (100 * (Date.parse(day) - Date.parse(from))) / (Date.parse(today) - Date.parse(from));
  const across = (day: Day) => `${String(Math.min(100, Math.max(0, share(day))))}%`;
  const down = (price: number) => `${String(price > top ? 0 : 100 - (100 * price) / top)}%`;
  const years = Array.from(
    { length: PAST_YEARS + 1 },
    (_, i) => `${String(Number(from.slice(0, 4)) + i)}-01-01`,
  ).filter((day) => day >= from && day <= today);
  const off = (s: PricedSale) => over.includes(s.price);
  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const next = Math.min(sales.length - 1, Math.max(0, reached + by));
    setReached(next);
    event.currentTarget.querySelectorAll('button')[next]?.focus();
  };
  return (
    <>
      <dl className="parcel-figures">
        <PriceFigure name={`Middle price, ${count(sales.length, 'sale')}`} price={middle} />
        <PriceFigure
          name={
            same.many > 0
              ? `With your zones, ${count(same.many, 'sale')}`
              : `With your zones, ${same.unsettled ? 'none known' : 'no sale'}`
          }
          price={same.middle}
        />
        <PriceFigure
          name={`Latest, ${fullDay(latest.day)}${latest.many > 1 ? `, middle of ${String(latest.many)}` : ''}`}
          price={latest.middle}
        />
      </dl>
      <div
        className="parcel-chart parcel-prices"
        role="group"
        aria-label="Prices by the day of the sale, C$/ha"
        onKeyDown={onKey}
      >
        {Array.from({ length: steps + 1 }, (_, n) => n)
          // A number of the scale the middle price's tag would cover is left out.
          .filter((n) => Math.abs(n * step - middle) / top > 0.1)
          .map((n) => (
            <span
              key={n}
              className="parcel-chart-rate"
              style={{ top: `${String(100 - (100 * n) / steps)}%` }}
            >
              {(n * step).toLocaleString('en-CA', { maximumFractionDigits: 2 })}
            </span>
          ))}
        {years.map((day) => (
          <span
            key={day}
            className={`parcel-chart-month${share(day) < 4 ? ' parcel-chart-month-first' : ''}`}
            style={{ left: across(day) }}
          >
            {day.slice(0, 4)}
          </span>
        ))}
        <i className="price-middle" style={{ top: down(middle) }} />
        <span className="parcel-chart-tag" style={{ top: down(middle) }}>
          {middle.toLocaleString('en-CA', { maximumFractionDigits: middle < 10 ? 2 : 0 })}
        </span>
        {sales.map((s, i) => {
          const thing = showSold(s.sold, s.km);
          const says = `${s.sold.contractNo}, ${fullDay(s.sold.saleDate)}, ${perHectare(s.price)}, same zones: ${tookText(s.took).replace('– ', '').toLowerCase()}`;
          return (
            <button
              key={s.sold.id}
              type="button"
              className={`price-dot${s.took === 'all' ? ' price-same' : ''}${off(s) ? ' price-over' : ''}`}
              style={{ left: across(s.sold.saleDate), top: down(s.price) }}
              aria-label={says}
              title={says}
              aria-pressed={thing.id === shown}
              tabIndex={i === reached ? 0 : -1}
              onFocus={() => {
                setReached(i);
              }}
              onClick={() => {
                onShow(thing);
              }}
            >
              <i />
            </button>
          );
        })}
      </div>
      <div className="parcel-key parcel-chart-key price-key">
        {same.many > 0 && (
          <span>
            <i className="price-same" />
            Your zones included
          </span>
        )}
        {same.many < sales.length && (
          <span>
            <i />
            Other sales
          </span>
        )}
        <span>
          <i className="price-middle" />
          Middle price
        </span>
        {over.length > 0 && (
          <span>
            <i className="price-over" />
            Off the scale: {over.slice(0, OVER_SHOWN).map(dollars).join('; ')}
            {over.length > OVER_SHOWN && ` and ${String(over.length - OVER_SHOWN)} more`}
          </span>
        )}
      </div>
    </>
  );
}
