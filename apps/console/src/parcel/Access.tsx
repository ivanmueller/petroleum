// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg
// Follows: docs/design/references/felt/satellite-map-with-zones-roads-and-icons.jpg
// Follows: docs/design/references/felt/detail-panel-beside-the-map.jpg
//
// How a parcel is reached and what is already there (F-552-5; drawn again in F-557-6, the board "5.
// Access"): what closes the surface first, then the roads and the cleared sites the picture shows, the
// First Nations reserves, the pipelines and the plants. Stripe's rows of two lines, a mark as the map
// draws the thing before its name. A row picked is marked on the picture beside it, as Felt's panel is
// about what its map shows.

import { useState, type ReactNode } from 'react';

import type { ParcelConditions } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import { count, fullDay } from '../home/model';
import { companyName } from '../home/names';
import { GROUND_KM } from '@grain/domain';
import { NEAR_KM } from '../home/nearby';
import { Waiting } from '../home/sections';
import { SATELLITE_PIPES } from '../styles/tokens';
import { SITE_KINDS } from './around';
import { accessUnknown, closedCover, conditionRows } from './conditions';
import { MAP_KM } from './landView';
import { lineAway, lineSays, type LinesNear } from './lines';
import { All, FEW, NEARBY, Row } from './Nearby';
import {
  allRead,
  noneSeen,
  RESERVES_KM,
  seenText,
  wasRead,
  type FoundRoad,
  type FoundSite,
  type GroundNear,
} from './onGround';
import { showCleared, showLine, showReserve, showRoad, showSite, type Shown } from './shown';
import type { SitesState } from './useAround';
import type { Asked } from './useGround';

type OnShow = (thing: Shown) => void;

type Phase = 'loading' | 'failed' | 'ready';
const NOT_KNOWN = '– not known';

function Figure({ name, answer, detail }: { name: string; answer: string; detail: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        {answer} {detail !== '' && <span>{detail}</span>}
      </dd>
    </div>
  );
}

/** The three answers first (F-557-6): what is closed, how far a road is, and a gas line. */
export function Reach({
  parcel,
  conditions,
  ground,
  lines,
}: {
  parcel: SaleParcel;
  conditions: Asked<ParcelConditions>;
  ground: { phase: Phase; near: GroundNear | null };
  lines: { phase: Phase; near: LinesNear | null };
}) {
  const waits = (phase: Phase) => ({ answer: '–', detail: phase === 'loading' ? 'loading' : '' });
  const closed = () => {
    if (parcel.restrictions === null) return { answer: 'None', detail: 'listed' };
    if (conditions.phase !== 'ready') return waits(conditions.phase);
    if (conditions.answer.conditions === null) return { answer: NOT_KNOWN, detail: '' };
    const cover = closedCover(parcel, conditions.answer.conditions);
    // A restriction not explained may close the surface too: none, or no more, is not said beside it.
    const unknown = conditions.answer.conditions.some(accessUnknown);
    if (cover === null)
      return unknown ? { answer: NOT_KNOWN, detail: '' } : { answer: 'None', detail: 'listed' };
    const [, first, rest] = /^(.*\d) (sections)$/.exec(cover) ?? [];
    const more = unknown && cover !== 'All of it' ? 'or more' : '';
    return { answer: first ?? cover, detail: [rest, more].filter(Boolean).join(' ') };
  };
  const road = () => {
    if (ground.phase !== 'ready') return waits(ground.phase);
    const { near } = ground;
    if (!near) return { answer: NOT_KNOWN, detail: '' };
    const { mapped, unmapped } = near;
    if (unmapped && (!mapped || unmapped.km < mapped.km))
      return { answer: lineAway(unmapped.km), detail: 'picture only' };
    if (mapped) return { answer: lineAway(mapped.km), detail: '' };
    return near.whole && !near.truncated && wasRead(near.around)
      ? {
          answer: noneSeen(near.around) === 'None' ? 'None' : 'None seen',
          detail: `within ${String(GROUND_KM)} km`,
        }
      : { answer: NOT_KNOWN, detail: '' };
  };
  const gas = () => {
    if (lines.phase !== 'ready') return waits(lines.phase);
    const nearest = lines.near?.rows[0]?.nearest;
    if (nearest) return { answer: lineAway(nearest.km), detail: '' };
    return lines.near?.whole
      ? { answer: 'None', detail: `within ${String(MAP_KM)} km` }
      : { answer: NOT_KNOWN, detail: '' };
  };
  return (
    <dl className="parcel-figures">
      <Figure name="No surface access" {...closed()} />
      <Figure name="Nearest road" {...road()} />
      <Figure name="Nearest gas line" {...gas()} />
    </dl>
  );
}

/** The notice's conditions on using the land, and how much of it each covers. */
export function Conditions({
  parcel,
  state,
  source,
  onRetry,
}: {
  parcel: SaleParcel;
  /** Asked for only when the parcel has any. */
  state: Asked<ParcelConditions>;
  source: ReactNode;
  onRetry: () => void;
}) {
  const codes = parcel.restrictions?.split(' ').filter((c) => c !== '') ?? [];
  const known = state.phase === 'ready' ? state.answer.conditions : null;
  const rows = known && conditionRows(parcel, known);
  const loaded = rows !== null && rows.length > 0;
  return (
    <section aria-label="What the notice says about the surface">
      <div className="home-head">
        <h2>
          What the notice says about the surface{' '}
          {codes.length > 0 && (
            <span className="parcel-note">
              {count(loaded ? rows.length : codes.length, 'condition')}
            </span>
          )}
        </h2>
      </div>
      {codes.length === 0 ? (
        <p className="home-empty">The notice lists no condition on this land.</p>
      ) : state.phase === 'loading' ? (
        <Waiting phase="loading" onRetry={onRetry} />
      ) : loaded ? (
        <div className="data-table parcel-table parcel-two parcel-conditions">
          <table>
            <thead>
              <tr>
                <th scope="col">Condition</th>
                <th scope="col" className="number" data-column="covers">
                  Applies to
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.codes.join(' ')} className="parcel-none">
                  <th scope="row" title={row.codes.join(' ')}>
                    {row.surface === 'closed' && (
                      <i className="holder-swatch condition-closed" aria-hidden="true" />
                    )}
                    <span className="condition-name">{row.name ?? row.codes.join(' ')}</span>{' '}
                    <span
                      className={`tag${row.surface === 'closed' ? ' tag-stop' : row.surface === 'limited' ? ' tag-review' : ''}`}
                    >
                      {row.means}
                    </span>
                    {row.name === null && (
                      <span className="row-under">– the notice does not explain it</span>
                    )}
                    {row.more !== null && <span className="row-under">{row.more}</span>}
                  </th>
                  <td className="number">{row.covers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p className="parcel-codes">
            {codes.map((code) => (
              <span key={code} className="tag">
                {code}
              </span>
            ))}
          </p>
          {state.phase === 'failed' ? (
            <Waiting phase="failed" onRetry={onRetry} />
          ) : (
            <p className="parcel-sources">
              What each code means, and which of the land it covers, is in the notice and is not
              loaded yet.
            </p>
          )}
        </>
      )}
      {codes.length > 0 && (
        <p className="parcel-sources">
          <span>{source}</span>
        </p>
      )}
    </section>
  );
}

const siteCount = (sites: readonly FoundSite[]) =>
  `${String(sites.length)} ${sites.length === 1 ? 'site' : 'sites'}`;
const NEAR_IT = `within ${String(GROUND_KM)} km`;

/** What the picture shows of roads and cleared sites, beside what is on Alberta's map (F-557-6). */
export function OnTheGround({
  phase,
  near,
  loaded,
  source,
  shown,
  onShow,
  onRetry,
}: {
  phase: Phase;
  /** Null when nothing has been loaded. */
  near: GroundNear | null;
  /** The day Alberta's roads were loaded. */
  loaded: string | null;
  source: ReactNode;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const row = ({
    mark,
    thing,
    name,
    under,
    on,
    away,
    none,
  }: {
    mark: string;
    thing: Shown | null;
    name: string;
    under: string;
    /** What of it is on the parcel; null when nothing is. */
    on: string | null;
    away: number | null;
    /** What nothing found means, on the parcel and around it. */
    none: readonly [string, string];
  }) => {
    const icon = <i className={`ground-mark ${mark}`} aria-hidden="true" />;
    const cells = (
      <>
        <td className={`number${on === null ? '' : ' home-strong'}`}>{on ?? none[0]}</td>
        <td className="number">{away === null ? none[1] : lineAway(away)}</td>
      </>
    );
    return thing === null ? (
      <tr key={name} className="parcel-none">
        <th scope="row">
          {icon}
          <span className="condition-name">{name}</span>
          <span className="row-under">{under}</span>
        </th>
        {cells}
      </tr>
    ) : (
      <Row
        key={name}
        thing={{ ...thing, name }}
        mark={icon}
        under={{ text: under, title: null }}
        shown={shown}
        onShow={onShow}
      >
        {cells}
      </Row>
    );
  };
  const rows = () => {
    if (!near) return null;
    const { mapped, unmapped, sites, here, around } = near;
    const known = near.whole && !near.truncated ? 'None' : '–';
    const seen = [noneSeen(here), noneSeen(around)] as const;
    const long = (road: FoundRoad | null) =>
      road?.km === 0 ? `${Math.max(road.inside, 0.1).toFixed(1)} km` : null;
    const cleared = (found: readonly FoundSite[]) => {
      const inside = found.filter((s) => s.km === 0);
      return inside.length === 0
        ? null
        : `${siteCount(inside)}, ${inside.reduce((sum, s) => sum + s.hectares, 0).toFixed(1)} ha`;
    };
    const [fresh, old] = [sites.unlisted[0], sites.listed[0]];
    const wells = sites.listed.reduce((sum, s) => sum + s.wells, 0);
    return [
      row({
        mark: '',
        name: 'Road on Alberta’s map',
        under: 'All-weather road, or a trail where it is dashed',
        thing: mapped && showRoad('map', mapped),
        on: long(mapped),
        away: mapped?.km ?? null,
        none: [known, known],
      }),
      row({
        mark: 'ground-seen',
        name: 'Road, picture only',
        under: 'Not on Alberta’s map, so it may be newer',
        thing: unmapped && showRoad('picture', unmapped),
        on: long(unmapped),
        away: unmapped?.km ?? null,
        none: seen,
      }),
      row({
        mark: 'ground-site ground-seen',
        name: 'Cleared site, no well listed',
        under: `${sites.unlisted.length > 1 ? `${siteCount(sites.unlisted)} ${NEAR_IT}. ` : ''}A new site, a camp or storage: the picture cannot say`,
        thing: fresh ? showCleared(fresh) : null,
        on: cleared(sites.unlisted),
        away: fresh?.km ?? null,
        none: seen,
      }),
      row({
        mark: 'ground-site',
        name: 'Cleared site with wells',
        under: old
          ? `${siteCount(sites.listed)} ${NEAR_IT}, with ${count(wells, 'well')}`
          : `Matched with the regulator’s list of wells`,
        thing: old ? showCleared(old) : null,
        on: cleared(sites.listed),
        away: old?.km ?? null,
        none: seen,
      }),
    ];
  };
  return (
    <section aria-label="Roads and cleared sites">
      <div className="home-head">
        <h2>
          Roads and cleared sites{' '}
          {near?.seen && <span className="parcel-note">seen on {seenText(near.seen)}</span>}
        </h2>
      </div>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : near === null ? (
        <p className="home-empty">
          Roads and cleared sites have not been loaded yet: look at the map.
        </p>
      ) : (
        <>
          {!near.whole ? (
            <p className="home-warning">
              Not all of the land {NEAR_IT} was in the last load of roads and cleared sites: others
              may be here.
            </p>
          ) : !wasRead(near.here) ? (
            <p className="home-warning">
              {!near.clear
                ? 'No clear picture of this land was found: cleared sites and new roads are not known.'
                : 'This land could not be read from the picture. It is mostly farmland, or lay under cloud: cleared sites and new roads are not known.'}
            </p>
          ) : (
            !allRead(near.around) && (
              <p className="home-warning">
                {Math.round((1 - near.around) * 100)}% of the land {NEAR_IT} could not be read
                (farmland, cloud or shadow): cleared sites and new roads may be missing there.
              </p>
            )
          )}
          {near.truncated && (
            <p className="home-warning">
              There are more roads here than could be read: a nearer one may be missing.
            </p>
          )}
          <div className="data-table parcel-table parcel-two parcel-ground">
            <table>
              <thead>
                <tr>
                  <th scope="col">What is there</th>
                  <th scope="col" className="number" data-column="on">
                    On the parcel
                  </th>
                  <th scope="col" className="number" data-column="away">
                    Nearest
                  </th>
                </tr>
              </thead>
              <tbody>{rows()}</tbody>
            </table>
          </div>
          <p className="parcel-sources">
            Read from a satellite picture: a narrow, overgrown or winter road can be missed.
            {loaded !== null && ` Alberta’s roads loaded ${loaded}.`}
          </p>
          <p className="parcel-sources">
            <span>{source}</span>
          </p>
        </>
      )}
    </section>
  );
}

/** The First Nations reserves near the parcel (the owner, 2026-12-31). */
export function Reserves({
  phase,
  near,
  loaded,
  shown,
  onShow,
  onRetry,
}: {
  phase: Phase;
  near: GroundNear | null;
  loaded: string | null;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const found = near?.reserves ?? [];
  return (
    <section aria-label="First Nations reserves">
      <div className="home-head">
        <h2>
          First Nations reserves{' '}
          {near && (
            <span className="parcel-note">
              {found.length > 0 && `${String(found.length)} `}within {RESERVES_KM} km
            </span>
          )}
        </h2>
        {found.length > FEW && <All all={all} onAll={setAll} />}
      </div>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : near === null ? (
        <p className="home-empty">First Nations reserves have not been loaded yet.</p>
      ) : found.length === 0 ? (
        <p className="home-empty">No First Nations reserve within {RESERVES_KM} km.</p>
      ) : (
        <div className="data-table parcel-table parcel-two parcel-reserves">
          <table>
            <thead>
              <tr>
                <th scope="col">Reserve and First Nation</th>
                <th scope="col" className="number" data-column="away">
                  Away
                </th>
              </tr>
            </thead>
            <tbody>
              {(all ? found : found.slice(0, FEW)).map((reserve) => (
                <Row
                  key={reserve.id}
                  thing={showReserve(reserve)}
                  mark={<i className="ground-mark ground-reserve" aria-hidden="true" />}
                  under={{ text: reserve.nation, title: null }}
                  shown={shown}
                  onShow={onShow}
                >
                  <td className={`number${reserve.km === 0 ? ' home-strong' : ''}`}>
                    {lineAway(reserve.km)}
                  </td>
                </Row>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {phase === 'ready' && near !== null && loaded !== null && (
        <p className="parcel-sources">
          Alberta’s map of reserves, loaded {loaded}. Land a First Nation uses or claims outside a
          reserve is not on it.
        </p>
      )}
    </section>
  );
}

export function AlreadyThere({
  phase,
  lines,
  source,
  shown,
  onShow,
  onRetry,
}: {
  phase: 'loading' | 'failed' | 'ready';
  /** Null when no pipelines have been loaded. */
  lines: LinesNear | null;
  source: ReactNode;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  return (
    <section aria-label="Nearest pipelines">
      <div className="home-head">
        <h2>
          Nearest pipelines <span className="parcel-note">in use, within {MAP_KM} km</span>
        </h2>
      </div>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : lines === null ? (
        <p className="home-empty">No pipelines have been loaded.</p>
      ) : (
        <>
          {!lines.whole && (
            <p className="home-warning">
              {lines.truncated
                ? 'There are more pipelines here than could be read: a nearer one may be missing.'
                : `The pipelines loaded do not reach all of the ${String(MAP_KM)} km: others may be here.`}
            </p>
          )}
          <div className="data-table parcel-table parcel-two parcel-lines">
            <table>
              <thead>
                <tr>
                  <th scope="col">Line, what it carries and its company</th>
                  <th scope="col" className="number" data-column="away">
                    Away
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.rows.map(({ name, nearest }) =>
                  nearest === null ? (
                    <tr key={name} className="parcel-none">
                      <th scope="row">{name}</th>
                      <td className="number">{lines.whole ? 'None' : '–'}</td>
                    </tr>
                  ) : (
                    <Row
                      key={name}
                      thing={showLine(name, nearest)}
                      title={`Licence ${nearest.pipe.line}`}
                      shown={shown}
                      onShow={onShow}
                      mark={
                        <i
                          className="row-line"
                          style={{ background: SATELLITE_PIPES[nearest.pipe.carries] }}
                          aria-hidden="true"
                        />
                      }
                      under={{
                        text: `${lineSays(nearest.pipe)}, ${nearest.pipe.licensee === null ? 'company not given' : companyName(nearest.pipe.licensee)}`,
                        title: nearest.pipe.licensee,
                      }}
                    >
                      <td className="number">{lineAway(nearest.km)}</td>
                    </Row>
                  ),
                )}
              </tbody>
            </table>
          </div>
          <p className="parcel-sources">
            {lines.fileDate === null
              ? 'The pipelines’ file came undated.'
              : `Pipelines of ${fullDay(lines.fileDate)}.`}
          </p>
          <p className="parcel-sources">
            <span>{source}</span>
          </p>
        </>
      )}
    </section>
  );
}

export function Sites({
  state,
  source,
  shown,
  onShow,
  onRetry,
}: {
  state: SitesState;
  source: ReactNode;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const found = state.phase === 'ready' ? state.found : null;
  const near = found?.all ?? [];
  return (
    <section aria-label="Plants and batteries nearby">
      <div className="home-head">
        <h2>
          Plants and batteries nearby{' '}
          <span className="parcel-note">
            {near.length > 0 && `${String(near.length)} ${NEARBY}`}
          </span>
        </h2>
        {near.length > FEW && <All all={all} onAll={setAll} />}
      </div>
      {state.phase !== 'ready' ? (
        <Waiting phase={state.phase} onRetry={onRetry} />
      ) : (
        <>
          {found?.whole === false && (
            <p className="home-warning">
              The list of sites loaded does not reach all of the {NEAR_KM} km: others may be here.
            </p>
          )}
          {near.length === 0 ? (
            <p className="home-empty">
              {found === null
                ? 'No list of sites has been loaded.'
                : `No plant or battery in use ${NEARBY} in the list loaded.`}
            </p>
          ) : (
            <>
              <div className="data-table parcel-table parcel-two parcel-sites">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Site and company</th>
                      <th scope="col" data-column="gathers">
                        What it is
                      </th>
                      <th scope="col" className="number" data-column="away">
                        Away
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(all ? near : near.slice(0, FEW)).map(({ site, km }) => (
                      <Row
                        key={site.id}
                        thing={showSite(site, km)}
                        title={site.name ?? undefined}
                        shown={shown}
                        onShow={onShow}
                        mark={<i className="row-dot" aria-hidden="true" />}
                        under={{
                          text:
                            site.operator === null
                              ? 'Company not given'
                              : companyName(site.operator),
                          title: site.operator,
                        }}
                      >
                        <td>{SITE_KINDS[site.gathers]}</td>
                        <td className="number">{km.toFixed(1)} km</td>
                      </Row>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="parcel-sources">
                Spare room in a line or a plant, and whether its owner would take your production,
                are not public.
              </p>
              <p className="parcel-sources">
                <span>{source}</span>
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
