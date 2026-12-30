// Follows: docs/design/references/stripe/invoices-table-with-status-tabs-and-row-menu.jpg
//
// Who holds the land around a parcel and what else is on the same land (F-552-4; the board "4. Land"),
// after Stripe's list of invoices: thin rows, a short status on its tint beside the date it is about,
// the name first in the text's own black. A row picked is outlined on the page's map.

import { useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { shortDay, type Day } from '../home/model';
import { Head, Waiting } from '../home/sections';
import type { Holding } from './ground';
import { LAND_KM, runsOut, TOUCHING_KM, type LandAround } from './holders';
import { All, FEW, Row } from './Nearby';
import { showHolding, showOffered, type Shown } from './shown';
import { agreementRights, endsText, type SourceId } from './sources';
import { SourceMark } from './SourceView';

type OnShow = (thing: Shown) => void;

function Ends({ ends, today }: { ends: string | null; today: Day }) {
  const runs = runsOut(ends, today);
  return (
    <>
      {endsText(ends)}
      {runs && (
        <>
          {' '}
          <span
            className={`tag${runs.soon ? ' tag-review' : ''}`}
            title={runs.soon ? 'Until it runs out' : 'Still listed as in force'}
          >
            {runs.text}
          </span>
        </>
      )}
    </>
  );
}

export const awayText = (km: number) =>
  km <= TOUCHING_KM ? 'Touching' : `${Math.max(km, 0.1).toFixed(1)} km`;

export function HeldAround({
  phase,
  around,
  today,
  source,
  shown,
  onShow,
  onRetry,
}: {
  phase: 'loading' | 'failed' | 'ready';
  /** Null when no land is loaded here. */
  around: LandAround | null;
  today: Day;
  /** The mark that opens how it is worked out. */
  source: ReactNode;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const holdings = around?.holdings ?? [];
  const soon = holdings.filter((h) => runsOut(h.agreement.ends, today)?.soon).length;
  const reach = `within ${String(LAND_KM)} km`;
  return (
    <section aria-label="Who holds the land around it">
      <div className="home-head">
        <h2>
          Who holds the land around it{' '}
          {holdings.length > 0 && (
            <span className="parcel-note">
              {holdings.length} {reach}
              {soon > 0 && `, ${String(soon)} ${soon === 1 ? 'runs' : 'run'} out within a year`}
            </span>
          )}
        </h2>
        {around && source}
        {holdings.length > FEW && <All all={all} onAll={setAll} />}
      </div>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : around === null ? (
        <p className="home-empty">– not known: the land held is not loaded here.</p>
      ) : (
        <>
          {!around.whole && (
            <p className="home-warning">
              The land loaded does not reach all of the {LAND_KM} km: others may hold land here.
            </p>
          )}
          {!around.read && (
            <p className="home-warning">
              Which zones are offered is not settled, so every depth is listed.
            </p>
          )}
          {holdings.length === 0 ? (
            <p className="home-empty">
              No Crown agreement in the zones offered is in force {reach}.
            </p>
          ) : (
            <div className="data-table parcel-table parcel-around">
              <table>
                <thead>
                  <tr>
                    <th scope="col" data-column="holder">
                      Company
                    </th>
                    <th scope="col">Rights they hold</th>
                    <th scope="col" data-column="ends">
                      Runs out
                    </th>
                    <th scope="col" className="number" data-column="away">
                      Away
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(all ? holdings : holdings.slice(0, FEW)).map((h) => (
                    <Row
                      key={h.agreement.id}
                      thing={showHolding(h.agreement, h.company, awayText(h.km))}
                      title={`${h.company}, agreement ${h.agreement.number}`}
                      shown={shown}
                      onShow={onShow}
                    >
                      <td title={h.agreement.zone ?? undefined}>
                        {agreementRights(h.agreement.zone)}
                      </td>
                      <td>
                        <Ends ends={h.agreement.ends} today={today} />
                      </td>
                      <td className="number">{awayText(h.km)}</td>
                    </Row>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {holdings.length > 0 && (
            <p className="parcel-sources">
              Land agents sometimes hold rights for another company, so the holder may not be the
              final owner.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function SameLand({
  parcel,
  others,
  phase,
  holdings,
  today,
  open,
  onSource,
  shown,
  onShow,
  onRetry,
}: {
  parcel: SaleParcel;
  /** The other parcels on offer over the same land. */
  others: readonly SaleParcel[];
  phase: 'loading' | 'failed' | 'ready';
  /** The agreements over the parcel; null when that is not settled. */
  holdings: readonly Holding[] | null;
  today: Day;
  open: SourceId | null;
  onSource: (id: SourceId) => void;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const rows = others.length + (holdings?.length ?? 0);
  return (
    <section aria-label="Same land, other depths">
      <Head title="Same land, other depths" />
      {rows > 0 && (
        <div className="data-table parcel-table parcel-same">
          <table>
            <thead>
              <tr>
                <th scope="col" data-column="holder">
                  Who
                </th>
                <th scope="col" data-column="what">
                  What
                </th>
                <th scope="col">Rights</th>
                <th scope="col" data-column="until">
                  Runs out
                </th>
                <th scope="col" className="number" data-column="source">
                  Source
                </th>
              </tr>
            </thead>
            <tbody>
              {others.map((p) => (
                <Row
                  key={p.id}
                  thing={showOffered(p)}
                  title={`Parcel ${p.contractNo}`}
                  shown={shown}
                  onShow={onShow}
                >
                  <td>
                    {p.saleDate === parcel.saleDate
                      ? 'In this sale'
                      : `On offer ${shortDay(p.saleDate)}`}
                  </td>
                  <td title={p.zone ?? undefined}>{agreementRights(p.zone)}</td>
                  <td>–</td>
                  <td className="number">
                    <SourceMark
                      id={`notice:${p.id}`}
                      kind="notice"
                      open={open}
                      onOpen={onSource}
                      about={`Parcel ${p.contractNo}`}
                    />
                  </td>
                </Row>
              ))}
              {holdings?.map((h) => (
                <Row
                  key={h.agreement.id}
                  thing={showHolding(h.agreement, h.company, 'On this land')}
                  title={`${h.company}, agreement ${h.agreement.number}`}
                  shown={shown}
                  onShow={onShow}
                >
                  <td>Held now</td>
                  <td title={h.agreement.zone ?? undefined}>{agreementRights(h.agreement.zone)}</td>
                  <td>
                    <Ends ends={h.agreement.ends} today={today} />
                  </td>
                  <td className="number">
                    <SourceMark
                      id="held"
                      kind="worked"
                      open={open}
                      onOpen={onSource}
                      about={`Agreement ${h.agreement.number}`}
                    />
                  </td>
                </Row>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : holdings === null ? (
        <p className="home-empty">
          – who holds it now is not known: the land held is not loaded whole here.
        </p>
      ) : (
        rows === 0 && (
          <p className="home-empty">
            Nothing else on this land is on offer, and no Crown agreement in force lies over it.
          </p>
        )
      )}
    </section>
  );
}
