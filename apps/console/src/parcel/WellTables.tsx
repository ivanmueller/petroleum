// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
//
// docs/design/console/parcel-frame-wells-1798700611-274d.dc.html and its -zones-
// The two tables of a parcel's Wells page (F-558-10): the closest wells of the zone compared, each found
// on the map by a press, and the wells on their way, as far along as the lists say.

import { useState } from 'react';

import type { DailyLists } from '../api/lists';
import { Info } from '../home/Info';
import { count, fullDay } from '../home/model';
import { NEAR_KM } from '../home/nearby';
import { Waiting } from '../home/sections';
import { TYPE_NAMES, type NearWell } from './around';
import { monthInFull } from './months';
import { Row } from './Nearby';
import { showMixed, showWell, type Shown } from './shown';
import type { WellsState } from './useAround';
import type { Asked } from './useGround';
import type { Production } from './useZoneWells';
import { gapsIn, gapsText, STAGES, type WayWell } from './way';
import { lastMonth, latestOf, type MixedWell, type Nearest } from './wellsPage';

/** As many as the board draws. */
const NEAREST = 6;
const ON_THE_WAY = 3;
const MIXED = 3;
const LOOSE = 3;
/** A list that may not be whole never says it is all of them. */
const viewAll = (n: number, whole: boolean) =>
  n === 1 ? 'View it' : `View all ${n.toLocaleString('en-CA')}${whole ? '' : ' listed'}`;

export function NearestWells({
  nearest: { name, wells, whole, note, others },
  production,
  asked,
  shown,
  onShow,
  onAll,
  onRetry,
}: {
  nearest: Nearest;
  /** Every well's of the zone, as the chart above has it; null where none makes oil or gas. */
  production: Asked<Production> | null;
  /** The wells it is asked for. */
  asked: ReadonlySet<string> | null;
  shown: string | null;
  onShow: (thing: Shown) => void;
  onAll: () => void;
  /** Null where the page offers it elsewhere. */
  onRetry: (() => void) | null;
}) {
  const last = production?.phase === 'ready' ? lastMonth(production.answer) : null;
  const title =
    name !== null
      ? `Nearest ${name} wells`
      : others
        ? 'Nearest wells in other zones'
        : 'Nearest wells';
  return (
    <section aria-label={title} className="over-section well-list">
      <div className="over-head">
        <h2>
          {title}
          <Info label="About this table">
            {note !== null && `${note} `}
            Choose a well to find it on the map.
            {last !== null && ` The rate is for ${monthInFull(last)}.`}
          </Info>
        </h2>
        <button type="button" className="link" aria-haspopup="dialog" onClick={onAll}>
          {viewAll(wells.length, whole)}
        </button>
      </div>
      {production?.phase === 'failed' && onRetry && <Waiting phase="failed" onRetry={onRetry} />}
      <div className="zone-table nearest-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Well</th>
              <th scope="col" className="zone-wide">
                Company
              </th>
              <th scope="col">Makes</th>
              <th scope="col" className="number">
                Latest rate
              </th>
              <th scope="col" className="number">
                Away
              </th>
            </tr>
          </thead>
          <tbody>
            {wells.slice(0, NEAREST).map((w) => {
              const { known, text } = latestOf(w, production, last, asked);
              const company = w.company ?? '– not given';
              return (
                <Row
                  key={w.uwi}
                  thing={showWell(w)}
                  title={w.uwi}
                  under={{ text: company, title: null }}
                  {...{ shown, onShow }}
                >
                  <td className="zone-wide" title={company}>
                    {company}
                  </td>
                  <td>
                    <span className={`well-makes well-makes-${w.type ?? 'other'}`}>
                      {w.type === null ? 'Other' : TYPE_NAMES[w.type]}
                    </span>
                  </td>
                  <td className="number">{known ? <b>{text}</b> : text}</td>
                  <td className="number">{w.km.toFixed(1)} km</td>
                </Row>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The wells that make from several zones in one volume (F-569-5c): apart, and in no figure. */
export function MixedWells({
  mixed,
  shown,
  onShow,
}: {
  mixed: readonly MixedWell[];
  shown: string | null;
  onShow: (thing: Shown) => void;
}) {
  const [all, setAll] = useState(false);
  return (
    <section aria-label="Wells that mix zones" className="over-section well-list">
      <div className="over-head">
        <h2>
          Wells that mix zones
          <Info label="About this table">
            The regulator calls these commingled. One volume is reported for all of a well’s zones
            together, so it can’t be shared out. They are in no zone’s count, middle well or chart.
            A few mix only pools of one zone. Choose a well to find it on the map.
          </Info>
        </h2>
        {mixed.length > MIXED && (
          <button
            type="button"
            className="link"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : viewAll(mixed.length, true)}
          </button>
        )}
      </div>
      <div className="zone-table nearest-table mixed-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Well</th>
              <th scope="col" className="zone-wide">
                Company
              </th>
              <th scope="col">Zones</th>
              <th scope="col" className="number">
                Away
              </th>
            </tr>
          </thead>
          <tbody>
            {(all ? mixed : mixed.slice(0, MIXED)).map(({ well: w, zones }) => {
              const company = w.company ?? '– not given';
              return (
                <Row
                  key={w.uwi}
                  thing={showMixed(w)}
                  title={w.uwi}
                  under={{ text: company, title: null }}
                  {...{ shown, onShow }}
                >
                  <td className="zone-wide" title={company}>
                    {company}
                  </td>
                  <td className="mixed-zones">{zones}</td>
                  <td className="number">{w.km.toFixed(1)} km</td>
                </Row>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The pool as the regulator names it, every word of it; its letters ("M3M") on the line before them. */
const poolNamed = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/(?:^|[\s-])\S/g, (first) => first.toUpperCase())
    .replace(/ (\S{1,3})$/, (letters) => `\u00a0${letters.trim().toUpperCase()}`);

/** The wells whose zone is not settled (F-576): what they make, and in no figure. */
export function LooseWells({
  wells,
  whole,
  production,
  asked,
  shown,
  onShow,
  onRetry,
}: {
  wells: readonly NearWell[];
  /** Every well nearby is loaded. */
  whole: boolean;
  /** Theirs alone; null where none makes oil or gas. */
  production: Asked<Production> | null;
  asked: ReadonlySet<string> | null;
  shown: string | null;
  onShow: (thing: Shown) => void;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const last = production?.phase === 'ready' ? lastMonth(production.answer) : null;
  return (
    <section aria-label="Zone not settled" className="over-section well-list">
      <div className="over-head">
        <h2>
          Zone not settled
          <Info label="About this table">
            The regulator gives no pool for these wells, or a name we can’t place in one zone. The
            rate is what the well makes, whichever zone it is from. They are in no zone’s count,
            middle well or chart. Choose a well to find it on the map.
            {last !== null && ` The rate is for ${monthInFull(last)}.`}
          </Info>
        </h2>
        {wells.length > LOOSE && (
          <button
            type="button"
            className="link"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : viewAll(wells.length, whole)}
          </button>
        )}
      </div>
      {production?.phase === 'failed' && <Waiting phase="failed" onRetry={onRetry} />}
      <div className="zone-table nearest-table loose-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Well</th>
              <th scope="col" className="zone-wide">
                Company
              </th>
              <th scope="col">Pool</th>
              <th scope="col" className="number">
                Latest rate
              </th>
              <th scope="col" className="number">
                Away
              </th>
            </tr>
          </thead>
          <tbody>
            {(all ? wells : wells.slice(0, LOOSE)).map((w) => {
              const { known, text } = latestOf(w, production, last, asked);
              const company = w.company ?? '– not given';
              return (
                <Row
                  key={w.uwi}
                  thing={showWell(w)}
                  title={w.uwi}
                  under={{ text: company, title: null }}
                  {...{ shown, onShow }}
                >
                  <td className="zone-wide" title={company}>
                    {company}
                  </td>
                  <td className="well-pool">
                    {w.poolName === null ? '– not given' : poolNamed(w.poolName)}
                  </td>
                  <td className="number">{known ? <b>{text}</b> : text}</td>
                  <td className="number">{w.km.toFixed(1)} km</td>
                </Row>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Filled so far: a quarter, a half, three quarters. */
const RINGS = [
  'M6 6V2.8A3.2 3.2 0 0 1 9.2 6Z',
  'M6 2.8A3.2 3.2 0 0 1 6 9.2Z',
  'M6 6V2.8A3.2 3.2 0 1 1 2.8 6Z',
];

export function OnTheWay({
  wells,
  lists,
  way,
  onRetry,
}: {
  wells: WellsState;
  lists: Asked<DailyLists>;
  /** Null until both are read. */
  way: readonly WayWell[] | null;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const read = lists.phase === 'ready' ? lists.answer : null;
  const answer = wells.phase === 'ready' ? wells.answer : null;
  const cut = (read?.truncated ?? false) || (answer?.truncated ?? false);
  const gaps = gapsText(gapsIn(read?.rigDays ?? []));
  const unplaced = read?.unplaced ?? 0;
  return (
    <section aria-label="Wells on the way" className="over-section well-list">
      <div className="over-head">
        <h2>
          Wells on the way
          <Info label="About this table">
            {[
              `Within ${String(NEAR_KM)} km, not producing yet. From the regulator’s lists, which are preliminary.`,
              ...(gaps === null ? [] : [`No drilling list is held for ${gaps}.`]),
              ...(unplaced === 0
                ? []
                : [
                    `${count(unplaced, 'row')} of the lists ${unplaced === 1 ? 'gives' : 'give'} no place, and may be here.`,
                  ]),
              ...(answer === null || answer.rectangle
                ? []
                : ['A drilled well is known only where its zone’s wells are loaded.']),
            ].join(' ')}
          </Info>
        </h2>
        {way !== null && way.length > ON_THE_WAY && (
          <button
            type="button"
            className="link"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : viewAll(way.length, !cut)}
          </button>
        )}
      </div>
      {way === null || !read ? (
        <Waiting
          phase={wells.phase === 'failed' || lists.phase === 'failed' ? 'failed' : 'loading'}
          onRetry={onRetry}
        />
      ) : (
        <>
          {cut && <p className="home-warning">Not every well could be listed.</p>}
          {way.length === 0 ? (
            <p className="home-empty">
              No well on its way is in the lists loaded within {NEAR_KM} km.
            </p>
          ) : (
            <div className="zone-table way-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Licence</th>
                    <th scope="col" className="zone-wide">
                      Company
                    </th>
                    <th scope="col">Stage</th>
                    <th scope="col" className="number">
                      Updated
                    </th>
                    <th scope="col" className="number zone-wide">
                      Away
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(all ? way : way.slice(0, ON_THE_WAY)).map((w) => {
                    const company = w.company ?? '– not given';
                    return (
                      <tr key={w.licence}>
                        <th scope="row">
                          <b>{w.licence}</b>
                          <span className="row-under">{company}</span>
                        </th>
                        <td className="zone-wide" title={company}>
                          {company}
                        </td>
                        <td>
                          <span className={`tag way-stage way-${String(w.stage)}`} title={w.why}>
                            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                              <circle cx="6" cy="6" r="4.6" />
                              <path d={RINGS[w.stage]} />
                            </svg>
                            {STAGES[w.stage]}
                          </span>
                        </td>
                        <td
                          className="number"
                          title={w.news ? `${w.news.what}, ${fullDay(w.news.day)}` : undefined}
                        >
                          {w.news ? fullDay(w.news.day) : '– not dated'}
                        </td>
                        <td className="number zone-wide">{w.km.toFixed(1)} km</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
