// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/tradingview/three-series-compared-in-percent.jpg
//
// docs/design/console/parcel-frame-wells-1798700611-274d.dc.html and its -zones-
// docs/design/console/parcel-frame-wells-other-zone-1798840177-bafd.dc.html and its -none-
// docs/design/console/parcel-frame-wells-near-zones-1798866164-9a23.dc.html, its -mixed- and -none-
// A parcel's Wells page (F-558-9): what a middle well of one zone makes, across the page; the zones to
// choose from and the key, under the map; and how the wells decline, by month on production.

import { useCallback, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import type { WellType } from '@grain/domain';

import { Icon } from '../frame/icons';
import { Info } from '../home/Info';
import { Waiting } from '../home/sections';
import { useDismiss } from '../home/useDismiss';
import { AROUND_COLOURS, WELL_LEFT } from '../styles/tokens';
import { MIDDLE_OF, PRODUCTS, scaleOf, TYPE_NAMES } from './around';
import { Fact } from './Facts';
import { FAILED, WAITING } from './glance';
import { KeyRow } from './MapKey';
import type { Compared } from './useZoneWells';
import {
  declineAbout,
  noneDrawn,
  highestOf,
  middleFigures,
  rate,
  SPREAD_OF,
  type Decline,
  type KeyLine,
  type MonthHere,
  type WellsPage,
  type ZoneWells,
} from './wellsPage';

const MIDDLE = 'The middle well: half made more, half made less.';
const DOT = 'The dot is the wellhead, the line is where the well runs.';
const EVERY = 'Every producing well within 10 km is counted.';
const AT_LEAST =
  '“At least” is said where a well that mixes zones, or whose zone is not settled, may make from this one too.';
const spaced = (...words: string[]) => words.filter((w) => w !== '').join(' ');

/** Across the page: the middle well, or why there is none and what produces nearby all the same. */
export function WellsFacts({
  page,
  zone,
  decline,
  type,
  waits,
  loaded,
}: {
  page: WellsPage;
  zone: ZoneWells | null;
  decline: Decline | null;
  type: WellType | null;
  /** The zone's production is being asked for. */
  waits: boolean;
  /** Which plays' wells are loaded, in words. */
  loaded: string;
}) {
  if (page.kind === 'none' || !zone) {
    const { name, figure, near } = page.kind === 'none' ? page : NO_PAGE;
    return (
      <dl className="parcel-facts" aria-label="The middle well here">
        <Fact
          name={name}
          figure={figure}
          beside={
            <Info label="About this figure">
              {spaced(
                'A middle well is shown only for a zone this parcel offers, from three wells or more.',
                loaded,
              )}
            </Info>
          }
        />
        {near && <Fact name={near.name ?? 'Producing within 10 km'} figure={near} />}
      </dl>
    );
  }
  const figures = decline
    ? middleFigures(zone.name, decline)
    : [
        {
          name:
            type === null
              ? `What a middle ${zone.name} well makes at its peak`
              : `What a middle ${zone.name} ${type} well makes at its peak`,
          value: null,
          answer: type === null ? 'Not known' : waits ? WAITING : FAILED,
          detail: type === null ? ['No well here is listed as making oil or gas'] : [],
        },
      ];
  return (
    <dl className="parcel-facts" aria-label="The middle well here">
      {figures.map((f, i) => (
        <Fact
          key={f.name}
          name={f.name}
          figure={f}
          beside={i === 0 && <Info label="About this figure">{MIDDLE}</Info>}
        >
          {f.value !== null && type !== null ? (
            <>
              {f.answer}
              <span className="fact-unit"> {PRODUCTS[type].unit}</span>
            </>
          ) : undefined}
        </Fact>
      ))}
    </dl>
  );
}
const NO_PAGE = { name: '', figure: { answer: FAILED, detail: [] }, near: null };

/** More zones than this, and only the first two have a button of their own. */
const BUTTONS = 3;

function ZoneSwitch({
  zones,
  zone,
  onZone,
}: {
  zones: readonly ZoneWells[];
  zone: ZoneWells;
  onZone: (zone: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const shut = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, button, shut);
  if (zones.length < 2) return null;
  const shown = zones.length > BUTTONS ? zones.slice(0, BUTTONS - 1) : zones;
  const more = zones.slice(shown.length);
  const other = more.find((z) => z.zone === zone.zone);
  return (
    <div className="switcher" role="group" aria-label="Zone to compare">
      {shown.map((z) => (
        <button
          key={z.zone}
          type="button"
          aria-pressed={z.zone === zone.zone}
          onClick={() => {
            onZone(z.zone);
            shut();
          }}
        >
          {z.name}
        </button>
      ))}
      {more.length > 0 && (
        <div ref={box} className="zone-more">
          <button
            ref={button}
            type="button"
            aria-pressed={other !== undefined}
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={() => {
              setOpen(!open);
            }}
          >
            <span>{other?.name ?? `${String(more.length)} more`}</span>
            <Icon d="M4 6l4 4 4-4" size={12} />
          </button>
          {open && (
            <div id={id} className="zone-menu">
              <p>Producing wells within 10 km</p>
              {more.map((z) => (
                <button
                  key={z.zone}
                  type="button"
                  aria-pressed={z.zone === zone.zone}
                  onClick={() => {
                    onZone(z.zone);
                    button.current?.focus();
                    shut();
                  }}
                >
                  <span>{z.name}</span>
                  <b>{z.count}</b>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const MARKS = {
  oil: AROUND_COLOURS.oil,
  gas: AROUND_COLOURS.gas,
  other: AROUND_COLOURS.other,
  left: WELL_LEFT,
} as const;
const markOf = (mark: KeyLine['mark']) =>
  mark === null
    ? { mark: null }
    : mark === 'mixed'
      ? { mark: 'well-ring' }
      : { colour: MARKS[mark] };

/** Under the map: the zones to choose from, and what each colour is. */
export function WellsKey({
  page,
  zone,
  onZone,
  loaded,
  every,
  cut,
}: {
  page: WellsPage;
  zone: ZoneWells | null;
  onZone: (zone: number) => void;
  loaded: string;
  /** Every producing well nearby is loaded. */
  every: boolean;
  /** The list of wells was cut short. */
  cut: boolean;
}) {
  const key = page.kind === 'none' ? page.key : zone ? page.keyOf(zone) : [];
  if (key.length === 0) return null;
  const drawn = key.some((k) => k.mark !== null);
  return (
    <section className="under-map" aria-label="Map key">
      {page.kind === 'zones' && zone && <ZoneSwitch zones={page.zones} {...{ zone, onZone }} />}
      <h2>
        Producing {zone ? `${zone.name} ` : ''}wells within 10 km
        <Info label="About this map">
          {zone
            ? spaced(
                'Only wells in the same zone are compared.',
                every ? EVERY : '',
                every && key.some((k) => k.count.startsWith('At least')) ? AT_LEAST : '',
                DOT,
              )
            : spaced(every ? EVERY : loaded, drawn ? DOT : '') || 'No list of wells is loaded.'}
        </Info>
      </h2>
      <ul>
        {key.map((k) => (
          <KeyRow
            key={k.name}
            {...markOf(k.mark)}
            total={k.total === true}
            name={k.name}
            count={k.count}
          />
        ))}
      </ul>
      {cut && <p>Not every well is drawn.</p>}
    </section>
  );
}

/** The stretches of months known one after the other: a month not known is a gap, never joined. */
function stretches(rates: readonly (number | null)[]): { from: number; rates: number[] }[] {
  const found: { from: number; rates: number[] }[] = [];
  rates.forEach((r, i) => {
    if (r === null) return;
    const last = found.at(-1);
    if (last && last.from + last.rates.length === i) last.rates.push(r);
    else found.push({ from: i, rates: [r] });
  });
  return found;
}
/** In a box of `months` by `top`, 100 each way; a month alone is a dot, not nothing. */
function pathsOf(rates: readonly (number | null)[], months: number, top: number) {
  const x = (i: number) => ((100 * i) / (months - 1)).toFixed(2);
  const drawn = stretches(rates).map(({ from, rates: some }) => ({
    line: `M${some
      .map((r, i) => `${x(from + i)} ${(100 - (100 * r) / top).toFixed(2)}`)
      .join('L')}${some.length === 1 ? 'h0.01' : ''}`,
    foot: `L${x(from + some.length - 1)} 100L${x(from)} 100Z`,
  }));
  return {
    line: drawn.map((d) => d.line).join(''),
    area: drawn.map((d) => d.line + d.foot).join(''),
  };
}

/** What the box at the pointer says of a month. */
function readingOf(
  zone: string,
  { wells, middle, high, low }: MonthHere,
  across: number | null,
  dashed: boolean,
) {
  const wide = wells >= SPREAD_OF;
  const row = (name: string, sub: string, value: number | null, is = '') => ({
    ...{ name, sub, value, is },
  });
  return {
    rows: [
      ...(wells > 1 ? [row(wide ? 'P10' : 'Best', '', high)] : []),
      row('P50', '', middle, 'decline-middle'),
      ...(wells > 1 ? [row(wide ? 'P90' : 'Weakest', '', low)] : []),
      ...(dashed ? [row(`All ${zone}`, 'P50', across, 'decline-all')] : []),
    ],
    few: wide
      ? null
      : wells < MIDDLE_OF
        ? 'Too few wells for a middle'
        : 'Too few wells for P10 and P90',
  };
}

function Chart({ zone, decline }: { zone: string; decline: Decline }) {
  const { type, lines, months: here, play, marks } = decline;
  const [chosen, setChosen] = useState<number | null>(null);
  const fade = useId();
  const { unit } = PRODUCTS[type];
  const months = Math.max(2, here.length);
  const dashed = (play?.months ?? []).slice(0, marks?.last ?? months).map((m) => m.middle);
  const highest = highestOf([...lines.map((l) => l.rates), dashed]);
  const { step, steps, top } = scaleOf(highest > 0 ? highest : 1);
  const across = (month: number) => `${String((100 * (month - 1)) / (months - 1))}%`;
  const down = (value: number) => `${String(100 - (100 * value) / top)}%`;
  const middleAt = (month: number) => here[month - 1]?.middle ?? null;
  const last = marks && middleAt(marks.last);
  const middle = pathsOf(
    here.map((m) => m.middle),
    months,
    top,
  );
  const at = Math.min(chosen ?? 1, months);
  const now = here[at - 1] ?? { wells: 0, middle: null, high: null, low: null };
  const reading = readingOf(zone, now, dashed[at - 1] ?? null, dashed.length > 0);
  const said = (value: number | null) => (value === null ? '–' : `${rate(value)} ${unit}`);
  const wells = `${String(now.wells)} ${now.wells === 1 ? 'well' : 'wells'}`;
  const text = `Month ${String(at)}, ${wells}: ${reading.rows
    .map((r) => `${r.name} ${r.value === null ? 'not known' : said(r.value)}`)
    .join(', ')}${reading.few === null ? '' : `. ${reading.few}`}`;
  const point = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width > 0)
      setChosen(
        Math.min(
          months,
          Math.max(1, Math.round(((event.clientX - left) / width) * (months - 1)) + 1),
        ),
      );
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && chosen !== null) {
      event.preventDefault();
      setChosen(null);
      return;
    }
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    setChosen(Math.min(months, Math.max(1, (chosen ?? 0) + by)));
  };
  const clear = () => {
    setChosen(null);
  };
  const share = (at - 1) / (months - 1);
  return (
    <div
      className={`parcel-chart decline-chart parcel-series-${type}`}
      role="slider"
      tabIndex={0}
      aria-label="Month on production"
      aria-valuemin={1}
      aria-valuemax={months}
      aria-valuenow={at}
      aria-valuetext={text}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={clear}
      onBlur={clear}
      onKeyDown={onKey}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
          <stop className="parcel-chart-fade-top" offset="0" />
          <stop className="parcel-chart-fade-foot" offset="1" />
        </linearGradient>
        {lines.map((l) => (
          <path key={l.uwi} className="parcel-chart-each" d={pathsOf(l.rates, months, top).line} />
        ))}
        {marks && <path className="parcel-chart-fade" fill={`url(#${fade})`} d={middle.area} />}
        {dashed.length > 0 && (
          <path className="decline-play" d={pathsOf(dashed, months, top).line} />
        )}
        {marks && <path className="parcel-chart-middle" d={middle.line} />}
      </svg>
      {marks &&
        [...new Set([marks.peak, 12, marks.last])].map((month) => {
          const value = middleAt(month);
          return (
            value !== null && (
              <i
                key={month}
                className="parcel-chart-dot"
                style={{ left: across(month), top: down(value) }}
              />
            )
          );
        })}
      {Array.from({ length: steps }, (_, n) => (n + 1) * step)
        // One the last figure's tag would cover is left out.
        .filter((n) => last === null || Math.abs(n - last) / top > 0.08)
        .map((n) => (
          <span key={n} className="parcel-chart-rate" style={{ top: down(n) }}>
            {n.toLocaleString('en-CA', { maximumFractionDigits: 3 })}
          </span>
        ))}
      {last !== null && (
        <span className="parcel-chart-tag" style={{ top: down(last) }}>
          {rate(last)}
        </span>
      )}
      {[1, ...Array.from({ length: Math.floor(months / 12) }, (_, n) => (n + 1) * 12)].map((n) => (
        <span
          key={n}
          className={`parcel-chart-month${n === 1 ? ' parcel-chart-month-first' : ''}`}
          style={{ left: across(n) }}
        >
          {n === 1 ? 'Month 1' : n}
        </span>
      ))}
      {chosen !== null && (
        <>
          <i className="decline-now" style={{ left: across(at) }} />
          {[now.wells > 1 ? now.high : null, now.middle, now.wells > 1 ? now.low : null].map(
            (value, i) =>
              value !== null && (
                <i
                  key={i}
                  className={`decline-dot${i === 1 ? ' decline-dot-middle' : ''}`}
                  style={{ left: across(at), top: down(value) }}
                />
              ),
          )}
          <div
            className="decline-box"
            aria-hidden="true"
            style={
              share < 0.5
                ? { left: `calc(${String(100 * share)}% + 12px)` }
                : { right: `calc(${String(100 * (1 - share))}% + 12px)` }
            }
          >
            <p>
              <b>Month {at}</b> <span>{wells}</span>
            </p>
            <dl>
              {reading.rows.map((r) => (
                <div key={r.name} className={r.is}>
                  <dt>
                    {r.name}
                    {r.sub !== '' && <span>{r.sub}</span>}
                  </dt>
                  <dd>{said(r.value)}</dd>
                </div>
              ))}
            </dl>
            {reading.few !== null && <p>{reading.few}</p>}
          </div>
        </>
      )}
    </div>
  );
}

/** How the chosen zone's wells decline. */
export function DeclineChart({
  zone,
  type,
  onType,
  compared,
  decline,
  from,
}: {
  zone: ZoneWells;
  type: WellType;
  onType: (type: WellType) => void;
  compared: Compared;
  decline: Decline | null;
  /** The first month of production loaded. */
  from: string | null;
}) {
  const { production, play, retry } = compared;
  const both = (['oil', 'gas'] as const).every((t) => zone.wells.some((w) => w.type === t));
  const ready = production?.phase === 'ready' ? production.answer : null;
  const dashed = (decline?.play?.months.length ?? 0) > 0;
  return (
    <section className={`decline parcel-series-${type}`} aria-label="How a well declines">
      <div className="decline-head">
        <h2>How a well declines</h2>
        {decline && ready && (
          <Info label="About this chart">{declineAbout(zone.name, decline, ready, from)}</Info>
        )}
        {both && (
          <div className="switcher" role="group" aria-label="Oil or gas">
            {(['oil', 'gas'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === type}
                onClick={() => {
                  onType(t);
                }}
              >
                {TYPE_NAMES[t]}
              </button>
            ))}
          </div>
        )}
      </div>
      {!decline || production?.phase !== 'ready' ? (
        <div className="decline-waiting">
          <Waiting phase={production?.phase === 'failed' ? 'failed' : 'loading'} onRetry={retry} />
        </div>
      ) : decline.lines.length === 0 ? (
        <p className="home-empty">{noneDrawn(decline)}</p>
      ) : (
        <>
          <p className="decline-key">
            {decline.marks && (
              <span>
                <i className="decline-key-middle" />
                Middle well here
              </span>
            )}
            <span>
              <i />
              Each well here
            </span>
            {dashed && (
              <span>
                <i className="decline-key-play" />
                Middle of all {zone.name}
              </span>
            )}
            {/* With a middle, the figures over the page give the unit. */}
            {!decline.marks && <span>Rates are in {PRODUCTS[type].unit}</span>}
          </p>
          <Chart key={`${String(zone.zone)}:${type}`} zone={zone.name} decline={decline} />
          {play?.phase === 'failed' && (
            <p className="decline-note" role="alert">
              The middle of all {zone.name} could not be loaded.{' '}
              <button type="button" className="link" onClick={retry}>
                Try again
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}
