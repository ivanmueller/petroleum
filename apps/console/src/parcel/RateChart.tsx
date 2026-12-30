// Follows: docs/design/references/novi/well-sticks-by-operator-with-decline-and-total-charts.jpg

import { useState, type KeyboardEvent, type PointerEvent } from 'react';

import type { NearWell } from './around';
import {
  linesOf,
  MIDDLE_OF,
  middleOfLines,
  PRODUCTS,
  shortUwi,
  type Line,
  type Product,
} from './around';
import { wellId } from './shown';
import type { ProductionAnswer } from '../wells/production';

const PRODUCT_KEYS = ['oil', 'gas', 'condensate'] as const satisfies readonly Product[];

/** A round number at or over the highest rate, in a step that makes four lines of it. */
function scaleOf(highest: number) {
  const rough = highest / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * size >= rough) ?? 10) * size;
  return { step, top: step * 4 };
}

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
 * grey, the middle of them in blue, the one picked in black, and a line that reads any month.
 */
export function RateChart({
  wells,
  production,
  picked,
}: {
  wells: readonly NearWell[];
  production: ReadonlyMap<string, ProductionAnswer>;
  /** What the map shows: a well of these is drawn in black. */
  picked: string | null;
}) {
  const [chosen, setChosen] = useState<Product | null>(null);
  const [month, setMonth] = useState<number | null>(null);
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
  // The middle at the first month, after a year, and the last month enough wells are known in.
  const figures = [...new Set([1, 12, middle.length])]
    .filter((n) => n <= middle.length)
    .sort((a, b) => a - b)
    .flatMap((n) => {
      const rate = middle[n - 1];
      const label = n === 1 ? 'First month' : `Month ${String(n)}`;
      return rate === undefined ? [] : [{ name: label, rate }];
    });
  const months = Math.max(13, ...lines.map((l) => l.rates.length));
  const { step, top } = scaleOf(
    Math.max(...lines.flatMap((l) => l.rates.map((rate) => rate ?? 0))),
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
    <section aria-label="Nearby well production decline">
      <div className="home-head">
        <h2>
          Nearby well production decline{' '}
          <span className="parcel-note">
            {name}, {unit}, by month on production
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
          {lines.length === 1 ? 'One well' : `${String(lines.length)} wells`} to draw. The middle
          shows from {MIDDLE_OF} wells.
        </p>
      ) : (
        <dl className="parcel-figures">
          {figures.map((f) => (
            <div key={f.name}>
              <dt>{f.name}</dt>
              <dd>
                {figure(f.rate)} {unit}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="parcel-key">
        {middle.length > 0 && (
          <span>
            <i className="parcel-key-middle" />
            Middle of {lines.length} wells
          </span>
        )}
        <span>
          <i className="parcel-key-each" />
          Each well
        </span>
        {own && (
          <span>
            <i className="parcel-key-own" />
            {shortUwi(own.uwi)}
          </span>
        )}
      </div>
      <div
        className="parcel-chart"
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
          {[0, 1, 2, 3, 4].map((n) => (
            <path key={n} className="parcel-chart-grid" d={`M0 ${String(n * 25)}H100`} />
          ))}
          {lines.map((l) => (
            <path key={l.uwi} className="parcel-chart-each" d={path(l)} />
          ))}
          {middle.length > 0 && (
            <path className="parcel-chart-middle" d={pathOf(middle, months, top)} />
          )}
          {own && <path className="parcel-chart-own" d={path(own)} />}
        </svg>
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n} className="parcel-chart-rate" style={{ top: `${String(100 - n * 25)}%` }}>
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
    <section aria-label="Nearby well production decline">
      <div className="home-head">
        <h2>Nearby well production decline</h2>
      </div>
      <div className="parcel-chart parcel-chart-waiting">
        <p role="status" className="parcel-note">
          Loading the production…
        </p>
      </div>
    </section>
  );
}
