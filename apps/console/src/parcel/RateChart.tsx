// Follows: docs/design/references/novi/well-sticks-by-operator-with-decline-and-total-charts.jpg
// Follows: docs/design/references/linear/project-overview-with-progress-chart.jpg
// Follows: docs/design/references/tradingview/three-series-compared-in-percent.jpg
// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg

import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';

import type { NearWell } from './around';
import {
  figuresOf,
  linesOf,
  MIDDLE_OF,
  middleOfLines,
  PRODUCTS,
  scaleOf,
  shortUwi,
  type Line,
  type Product,
} from './around';
import { NEARBY } from './Nearby';
import { wellId } from './shown';
import type { ProductionAnswer } from '../wells/production';

const PRODUCT_KEYS = ['oil', 'gas', 'condensate'] as const satisfies readonly Product[];

const figure = (rate: number) =>
  rate.toLocaleString('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A line's pieces between the months not known, in a box of `months` by `top`. */
function pathOf(rates: Line['rates'], months: number, top: number): string {
  let pen = 'M';
  let path = '';
  rates.forEach((rate, i) => {
    if (rate === null) {
      pen = 'M';
      return;
    }
    const x = (100 * i) / (months - 1);
    path += `${pen}${x.toFixed(2)} ${(100 - (100 * rate) / top).toFixed(2)}`;
    // A month alone between two not known is a dot, not nothing.
    if (pen === 'M' && (rates[i + 1] ?? null) === null) path += 'h0.01';
    pen = 'L';
  });
  return path;
}

/**
 * The wells near a parcel by month on production (F-550), after TradingView's chart: each well in
 * grey, the middle of them in black, the one picked in blue, and a line that reads any month.
 */
export function RateChart({
  wells,
  production,
  picked,
}: {
  wells: readonly NearWell[];
  production: ReadonlyMap<string, ProductionAnswer>;
  /** What the map shows: a well of these is drawn over the rest. */
  picked: string | null;
}) {
  const [chosen, setChosen] = useState<Product | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const fade = useId();
  const drawn = PRODUCT_KEYS.map((product) => ({
    product,
    lines: linesOf(wells, production, product),
  })).filter(({ lines }) => lines.length > 0);
  // The product with the most wells, until another is chosen.
  const most = drawn.reduce<(typeof drawn)[number] | undefined>(
    (a, d) => (a && a.lines.length >= d.lines.length ? a : d),
    undefined,
  );
  const shown = drawn.find((d) => d.product === chosen) ?? most;
  if (!shown) return null;
  const { product, lines } = shown;
  const { name, unit, of } = PRODUCTS[product];
  const middle = middleOfLines(lines);
  const figures = figuresOf(middle);
  const last = middle.at(-1);
  const months = Math.max(13, ...lines.map((l) => l.rates.length));
  const { step, steps, top } = scaleOf(
    Math.max(...lines.flatMap((l) => l.rates.map((rate) => rate ?? 0))),
  );
  const across = (month: number) => `${String((100 * (month - 1)) / (months - 1))}%`;
  const down = (rate: number) => `${String(100 - (100 * rate) / top)}%`;
  // A number of the scale the last figure's tag would cover is left out.
  const scale = Array.from({ length: steps + 1 }, (_, n) => n).filter(
    (n) => last === undefined || Math.abs(n * step - last) / top > 0.08,
  );
  const own = lines.find((l) => wellId(l.uwi) === picked);
  const left = [...production].filter(
    ([uwi]) =>
      wells.some((w) => w.uwi === uwi && w.type === of) && !lines.some((l) => l.uwi === uwi),
  ).length;
  const at = month === null ? null : Math.min(month, months - 1);
  const read = (rate: number | null | undefined) =>
    rate === null || rate === undefined ? '– not known' : `${figure(rate)} ${unit}`;
  const told =
    at === null
      ? []
      : [
          ...(middle.length > 0
            ? [
                {
                  name: 'Middle',
                  text:
                    at < middle.length
                      ? read(middle[at])
                      : `– under ${String(MIDDLE_OF)} wells this old`,
                },
              ]
            : []),
          ...(own ? [{ name: shortUwi(own.uwi), text: read(own.rates[at]) }] : []),
          {
            name: 'Wells',
            text: String(lines.filter((l) => (l.rates[at] ?? null) !== null).length),
          },
        ];
  const point = (event: PointerEvent<HTMLElement>) => {
    const { left: from, width } = event.currentTarget.getBoundingClientRect();
    if (width > 0)
      setMonth(
        Math.min(
          months - 1,
          Math.max(0, Math.round(((event.clientX - from) / width) * (months - 1))),
        ),
      );
  };
  const onKey = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    setMonth(Math.min(months - 1, Math.max(0, at === null ? 0 : at + by)));
  };
  const path = (line: Line) => pathOf(line.rates, months, top);
  return (
    <section aria-label="Production decline">
      <div className="home-head">
        <h2>
          Production decline{' '}
          <span className="parcel-note">
            {middle.length > 0 && `the middle of ${String(lines.length)} `}
            {name.toLowerCase()} wells {NEARBY}
          </span>
        </h2>
        {drawn.length > 1 && (
          <div className="switcher" role="group" aria-label="Product">
            {drawn.map((d) => (
              <button
                key={d.product}
                type="button"
                aria-pressed={d.product === product}
                onClick={() => {
                  setChosen(d.product);
                }}
              >
                {PRODUCTS[d.product].name}
              </button>
            ))}
          </div>
        )}
      </div>
      {figures.length === 0 ? (
        <p className="parcel-note parcel-under">
          {lines.length === 1 ? 'One well' : `${String(lines.length)} wells`} to draw. Rates are in{' '}
          {unit}. The middle shows from {MIDDLE_OF} wells.
        </p>
      ) : (
        <dl className="parcel-figures">
          {figures.map((f) => (
            <div key={f.name}>
              <dt>{f.name}</dt>
              <dd>
                {figure(f.rate)} <span>{unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div
        className={`parcel-chart parcel-series-${of}`}
        role="slider"
        tabIndex={0}
        aria-label="Month on production"
        aria-valuemin={1}
        aria-valuemax={months}
        aria-valuenow={(at ?? 0) + 1}
        aria-valuetext={`Month ${String((at ?? 0) + 1)}${told.map((t) => `, ${t.name} ${t.text}`).join('')}`}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => {
          setMonth(null);
        }}
        onFocus={() => {
          setMonth((m) => m ?? 0);
        }}
        onBlur={() => {
          setMonth(null);
        }}
        onKeyDown={onKey}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {middle.length > 0 && (
            <>
              <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
                <stop className="parcel-chart-fade-top" offset="0" />
                <stop className="parcel-chart-fade-foot" offset="1" />
              </linearGradient>
              <path
                className="parcel-chart-fade"
                fill={`url(#${fade})`}
                d={`${pathOf(middle, months, top)}V100H0Z`}
              />
            </>
          )}
          {lines.map((l) => (
            <path key={l.uwi} className="parcel-chart-each" d={path(l)} />
          ))}
          {middle.length > 0 && (
            <path className="parcel-chart-middle" d={pathOf(middle, months, top)} />
          )}
          {own && <path className="parcel-chart-own" d={path(own)} />}
        </svg>
        {/* How many wells each month is read from. */}
        {Array.from({ length: months }, (_, i) => {
          const n = lines.filter((l) => (l.rates[i] ?? null) !== null).length;
          return (
            n > 0 && (
              <i
                key={i}
                className="parcel-chart-count"
                style={{ left: across(i + 1), height: `${String((24 * n) / lines.length)}px` }}
              />
            )
          );
        })}
        {figures.map((f) => (
          <i
            key={f.name}
            className="parcel-chart-dot"
            style={{ left: across(f.month), top: down(f.rate) }}
          />
        ))}
        {last !== undefined && (
          <span className="parcel-chart-tag" style={{ top: down(last) }}>
            {figure(last)}
          </span>
        )}
        {scale.map((n) => (
          <span
            key={n}
            className="parcel-chart-rate"
            style={{ top: `${String(100 - (100 * n) / steps)}%` }}
          >
            {(n * step).toLocaleString('en-CA', { maximumFractionDigits: 3 })}
          </span>
        ))}
        {Array.from({ length: Math.floor(months / 12) + 1 }, (_, n) => Math.max(1, n * 12)).map(
          (n) => (
            <span
              key={n}
              className={`parcel-chart-month${n === 1 ? ' parcel-chart-month-first' : ''}`}
              style={{ left: `${String((100 * (n - 1)) / (months - 1))}%` }}
            >
              {n === 1 ? 'Month 1' : n}
            </span>
          ),
        )}
        {at !== null && (
          <>
            <span
              className="parcel-chart-line"
              style={{ left: `${String((100 * at) / (months - 1))}%` }}
            />
            <div
              className="parcel-chart-tip"
              style={
                at > (months - 1) / 2
                  ? { right: `calc(${String(100 - (100 * at) / (months - 1))}% + 8px)` }
                  : { left: `calc(${String((100 * at) / (months - 1))}% + 8px)` }
              }
            >
              <p className="home-strong">Month {at + 1}</p>
              {told.map((t) => (
                <p key={t.name}>
                  {t.name}: {t.text}
                </p>
              ))}
            </div>
          </>
        )}
      </div>
      <div className={`parcel-key parcel-chart-key parcel-series-${of}`}>
        {middle.length > 0 && (
          <span>
            <i className="parcel-key-middle" />
            Middle well
          </span>
        )}
        <span>
          <i className="parcel-key-each" />
          Each well
        </span>
        <span>
          <i className="parcel-key-count" />
          Wells counted in the month, {lines.length} at most
        </span>
        {own && (
          <span>
            <i className="parcel-key-own" />
            {shortUwi(own.uwi)}
          </span>
        )}
      </div>
      {left > 0 && (
        <p className="parcel-note">
          {left} more {left === 1 ? 'well is' : 'wells are'} not drawn: when{' '}
          {left === 1 ? 'it' : 'they'} started is not in the months loaded.
        </p>
      )}
    </section>
  );
}

/** Its place, held while the wells' production is read, so nothing below it moves. */
export function RateChartWaiting() {
  return (
    <section aria-label="Production decline">
      <div className="home-head">
        <h2>Production decline</h2>
      </div>
      <div className="parcel-chart parcel-chart-waiting">
        <p role="status" className="parcel-note">
          Loading the production…
        </p>
      </div>
    </section>
  );
}
