// Follows: docs/design/references/stripe/invoices-table-with-status-tabs-and-row-menu.jpg
// Follows: docs/design/references/felt/detail-panel-beside-the-map.jpg
//
// How a parcel is reached and what is already there (F-552-5; the board "5. Access"), after Stripe's
// list of invoices: thin rows, the name first in the text's own black, the figure at the right. A row
// picked is marked on the Satellite picture beside it, as Felt's panel is about what its map shows.

import { useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { count, fullDay } from '../home/model';
import { companyName } from '../home/names';
import { NEAR_KM } from '../home/nearby';
import { Waiting } from '../home/sections';
import { SITE_KINDS } from './around';
import { MAP_KM } from './landView';
import { lineAway, lineSays, type LinesNear } from './lines';
import { All, FEW, NEARBY, Row } from './Nearby';
import { showLine, showSite, type Shown } from './shown';
import type { SitesState } from './useAround';

type OnShow = (thing: Shown) => void;

/** The notice's conditions on using the land. The loader keeps their codes, not yet what each means. */
export function Conditions({ parcel, source }: { parcel: SaleParcel; source: ReactNode }) {
  const codes = parcel.restrictions?.split(' ').filter((c) => c !== '') ?? [];
  return (
    <section aria-label="What the notice says about the surface">
      <div className="home-head">
        <h2>
          What the notice says about the surface{' '}
          {codes.length > 0 && (
            <span className="parcel-note">{count(codes.length, 'condition')}</span>
          )}
        </h2>
        {source}
      </div>
      {codes.length === 0 ? (
        <p className="home-empty">The notice lists no condition on this land.</p>
      ) : (
        <>
          <p className="parcel-codes">
            {codes.map((code) => (
              <span key={code} className="tag">
                {code}
              </span>
            ))}
          </p>
          <p className="parcel-sources">
            What each code means, and which of the land it covers, is in the notice and is not
            loaded yet.
          </p>
        </>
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
    <section aria-label="What is already there">
      <div className="home-head">
        <h2>
          What is already there{' '}
          <span className="parcel-note">the nearest pipeline in use, within {MAP_KM} km</span>
        </h2>
        {lines && source}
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
          <div className="data-table parcel-table parcel-lines">
            <table>
              <thead>
                <tr>
                  <th scope="col" data-column="line">
                    To reach it
                  </th>
                  <th scope="col">Carries</th>
                  <th scope="col" data-column="holder">
                    Company
                  </th>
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
                      <td colSpan={2}>{lines.whole ? 'None in use here' : '– not known'}</td>
                      <td className="number">–</td>
                    </tr>
                  ) : (
                    <Row
                      key={name}
                      thing={showLine(name, nearest)}
                      title={`Licence ${nearest.pipe.line}`}
                      shown={shown}
                      onShow={onShow}
                    >
                      <td>{lineSays(nearest.pipe)}</td>
                      <td title={nearest.pipe.licensee ?? undefined}>
                        {nearest.pipe.licensee === null
                          ? '– not given'
                          : companyName(nearest.pipe.licensee)}
                      </td>
                      <td className="number">{lineAway(nearest.km)}</td>
                    </Row>
                  ),
                )}
              </tbody>
            </table>
          </div>
          <p className="parcel-sources">
            {lines.fileDate === null
              ? 'The pipelines’ file came undated. '
              : `Pipelines of ${fullDay(lines.fileDate)}. `}
            Roads and cleared sites are not loaded: look at the map.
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
        {near.length > 0 && source}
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
              <div className="data-table parcel-table parcel-sites">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Site</th>
                      <th scope="col" data-column="holder">
                        Company
                      </th>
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
                      >
                        <td title={site.operator ?? undefined}>
                          {site.operator === null ? '– not given' : companyName(site.operator)}
                        </td>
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
            </>
          )}
        </>
      )}
    </section>
  );
}
