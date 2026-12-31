// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/stripe/home-with-today-figures-and-overview-cards.jpg
// Follows: docs/design/references/novi/well-sticks-by-operator-with-decline-and-total-charts.jpg
//
// Who holds the land around a parcel and what else is on the same land (F-552-4), drawn again in
// F-557-4 (the board "4. Land"): figures first, then rows of two lines, each company behind the colour it
// has on the page's map, a short status on its tint beside the date or the name it is about. A row
// picked is outlined on that map.

import { useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { shortDay, type Day } from '../home/model';
import { Head, Waiting } from '../home/sections';
import type { Holding } from './ground';
import { LAND_KM, mostHeld, runsOut, TOUCHING_KM, type LandAround } from './holders';
import { colourOf, type Holders } from './landView';
import { All, FEW, Row } from './Nearby';
import { showHolding, showOffered, type Shown } from './shown';
import { agreementRights, endsText, type SourceId } from './sources';
import { SourceMark } from './SourceView';

type OnShow = (thing: Shown) => void;
/** The companies with a colour of their own on the map; null while it is not known. */
type Named = Holders['named'] | null;

/** Its colour on the map; while that is not known, no colour rather than a wrong one. */
const Swatch = ({ named, holder }: { named: Named; holder: string | null }) => (
  <i
    className="holder-swatch"
    style={named ? { background: colourOf(named, holder) } : undefined}
  />
);

const Figure = ({ name, many, of }: { name: ReactNode; many: number; of: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>
      {many} <span>{of}</span>
    </dd>
  </div>
);

/** Who holds the most, what comes open soon, and what lies against the parcel. */
function Figures({
  holdings,
  today,
  named,
}: {
  holdings: LandAround['holdings'];
  today: Day;
  named: Named;
}) {
  const most = mostHeld(holdings);
  const first = most?.companies[0];
  const lease = (many: number) => (many === 1 ? 'lease' : 'leases');
  const soon = holdings.filter((h) => runsOut(h.agreement.ends, today)?.soon).length;
  const touching = holdings.filter((h) => h.km <= TOUCHING_KM).length;
  return (
    <dl className="parcel-figures">
      {most && first !== undefined && (
        <Figure
          name={
            most.companies.length === 1 ? (
              <span className="holder-most">
                <Swatch
                  named={named}
                  holder={holdings.find((h) => h.company === first)?.agreement.holder ?? null}
                />
                {first}
              </span>
            ) : (
              `Most, by ${String(most.companies.length)} companies`
            )
          }
          many={most.leases}
          of={`of ${String(holdings.length)} ${lease(holdings.length)}${most.companies.length > 1 ? ' each' : ''}`}
        />
      )}
      <Figure name="Run out within a year" many={soon} of={lease(soon)} />
      <Figure name="Touching the parcel" many={touching} of={lease(touching)} />
    </dl>
  );
}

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

const rightsUnder = (zone: string | null) => ({ text: agreementRights(zone), title: zone });

export const awayText = (km: number) =>
  km <= TOUCHING_KM ? 'Touching' : `${Math.max(km, 0.1).toFixed(1)} km`;

export function HeldAround({
  phase,
  around,
  named,
  today,
  source,
  shown,
  onShow,
  onRetry,
}: {
  phase: 'loading' | 'failed' | 'ready';
  /** Null when no land is loaded here. */
  around: LandAround | null;
  named: Named;
  today: Day;
  /** The mark that opens how it is worked out. */
  source: ReactNode;
  shown: string | null;
  onShow: OnShow;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const holdings = around?.holdings ?? [];
  const reach = `within ${String(LAND_KM)} km`;
  return (
    <section aria-label="Who holds the land around it">
      <div className="home-head">
        <h2>
          Who holds the land around it{' '}
          {holdings.length > 0 && (
            <span className="parcel-note">
              {holdings.length} {reach}
            </span>
          )}
        </h2>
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
            <>
              <Figures holdings={holdings} today={today} named={named} />
              <div className="data-table parcel-table parcel-two parcel-around">
                <table>
                  <thead>
                    <tr>
                      <th scope="col" data-column="holder">
                        Company and its rights
                      </th>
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
                        mark={<Swatch named={named} holder={h.agreement.holder} />}
                        under={rightsUnder(h.agreement.zone)}
                        shown={shown}
                        onShow={onShow}
                      >
                        <td>
                          <Ends ends={h.agreement.ends} today={today} />
                        </td>
                        <td className="number">{awayText(h.km)}</td>
                      </Row>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="parcel-sources">
                Land agents sometimes hold rights for another company, so the holder may not be the
                final owner.
              </p>
            </>
          )}
          <p className="parcel-sources">
            <span>{source}</span>
          </p>
        </>
      )}
    </section>
  );
}

export function SameLand({
  parcel,
  others,
  named,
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
  named: Named;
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
        <div className="data-table parcel-table parcel-two parcel-same">
          <table>
            <thead>
              <tr>
                <th scope="col" data-column="holder">
                  Who, and the rights
                </th>
                <th scope="col" data-column="until">
                  Runs out
                </th>
              </tr>
            </thead>
            <tbody>
              {others.map((p) => (
                <Row
                  key={p.id}
                  thing={showOffered(p)}
                  title={`Parcel ${p.contractNo}`}
                  // As the map's key draws a parcel also on offer.
                  mark={<i className="holder-swatch holder-offered" />}
                  tag={
                    <>
                      <span className="tag tag-good">
                        {p.saleDate === parcel.saleDate
                          ? 'In this sale'
                          : `On offer ${shortDay(p.saleDate)}`}
                      </span>
                      <SourceMark
                        id={`notice:${p.id}`}
                        kind="notice"
                        open={open}
                        onOpen={onSource}
                        about={`Parcel ${p.contractNo}`}
                      />
                    </>
                  }
                  under={rightsUnder(p.zone)}
                  shown={shown}
                  onShow={onShow}
                >
                  <td>–</td>
                </Row>
              ))}
              {holdings?.map((h) => (
                <Row
                  key={h.agreement.id}
                  thing={showHolding(h.agreement, h.company, 'On this land')}
                  title={`${h.company}, agreement ${h.agreement.number}`}
                  mark={<Swatch named={named} holder={h.agreement.holder} />}
                  tag={<span className="tag">Held now</span>}
                  under={rightsUnder(h.agreement.zone)}
                  shown={shown}
                  onShow={onShow}
                >
                  <td>
                    <Ends ends={h.agreement.ends} today={today} />
                  </td>
                </Row>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(holdings?.length ?? 0) > 0 && (
        <p className="parcel-sources">
          <span>
            <SourceMark
              id="held"
              kind="worked"
              open={open}
              onOpen={onSource}
              about="Rights held now"
              name="How the rights held are found"
            />
          </span>
        </p>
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
