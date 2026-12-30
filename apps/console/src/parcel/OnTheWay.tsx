// Follows: docs/design/references/linear/projects-list-with-lead-date-and-status.jpg
//
// The wells licensed or being drilled beside a parcel (F-552-3), after Linear's list of projects: one
// line each, who leads it, how far along it is in a column of its own, and its newest date.

import { useState, type ReactNode } from 'react';

import type { DailyLists } from '../api/lists';
import { fullDay, shortDay } from '../home/model';
import { Waiting } from '../home/sections';
import { All, FEW, NEARBY, Row } from './Nearby';
import { showWay, type Shown } from './shown';
import type { Asked } from './useGround';
import type { WellsState } from './useAround';
import { gapsIn, STAGES, type WayWell } from './way';

export function OnTheWay({
  wells,
  lists,
  way,
  source,
  shown,
  onShow,
  onRetry,
}: {
  wells: WellsState;
  lists: Asked<DailyLists>;
  /** Null until both are read. */
  way: readonly WayWell[] | null;
  /** The mark that opens where they come from. */
  source: ReactNode;
  shown: string | null;
  onShow: (thing: Shown) => void;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const read = lists.phase === 'ready' ? lists.answer : null;
  const gaps = gapsIn(read?.rigDays ?? []).map(
    ({ from, to }) => `${shortDay(from)} to ${shortDay(to)}`,
  );
  return (
    <section aria-label="Wells on the way">
      <div className="home-head">
        <h2>
          Wells on the way{' '}
          {way !== null && way.length > 0 && (
            <span className="parcel-note">
              {way.length} {NEARBY}, not yet producing
            </span>
          )}
        </h2>
        {way !== null && way.length > FEW && <All all={all} onAll={setAll} />}
      </div>
      {way === null || !read ? (
        <Waiting
          phase={wells.phase === 'failed' || lists.phase === 'failed' ? 'failed' : 'loading'}
          onRetry={onRetry}
        />
      ) : (
        <>
          {(read.truncated || (wells.phase === 'ready' && wells.answer.truncated)) && (
            <p className="home-warning">Not every well could be listed.</p>
          )}
          {way.length === 0 ? (
            <p className="home-empty">No well on its way is in the lists loaded {NEARBY}.</p>
          ) : (
            <div className="data-table parcel-table parcel-way">
              <table>
                <thead>
                  <tr>
                    <th scope="col" data-column="licence">
                      Licence
                    </th>
                    <th scope="col">Company</th>
                    <th scope="col">Zone</th>
                    <th scope="col" data-column="stage">
                      How far along
                    </th>
                    <th scope="col" className="number" data-column="news">
                      Last news
                    </th>
                    <th scope="col" className="number" data-column="away">
                      Away
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(all ? way : way.slice(0, FEW)).map((w) => (
                    <Row key={w.licence} thing={showWay(w)} shown={shown} onShow={onShow}>
                      <td title={w.company ?? undefined}>{w.company ?? '– not given'}</td>
                      <td title={w.zone ?? undefined}>{w.zone ?? '– not given'}</td>
                      <td>
                        <span className="way-stage">
                          <span aria-hidden="true">
                            {STAGES.map((name, i) => (
                              <i
                                key={name}
                                data-step={i === w.stage ? 'now' : i < w.stage ? 'done' : undefined}
                              />
                            ))}
                          </span>
                          <span className={`tag way-${String(w.stage)}`}>{STAGES[w.stage]}</span>
                        </span>
                      </td>
                      <td
                        className="number"
                        title={w.news ? `${w.news.what}, ${fullDay(w.news.day)}` : undefined}
                      >
                        {w.news ? shortDay(w.news.day) : '– not dated'}
                      </td>
                      <td className="number" data-column="away">
                        {w.km.toFixed(1)} km
                      </td>
                    </Row>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="parcel-sources">
            {source}
            <span>
              The lists are preliminary.
              {gaps.length > 0 && ` No drilling list is held from ${gaps.join(' and from ')}.`}
            </span>
          </p>
        </>
      )}
    </section>
  );
}
