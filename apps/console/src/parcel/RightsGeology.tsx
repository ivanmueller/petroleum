// Follows: docs/design/references/novi/land-grid-with-well-sticks-and-legend-table.jpg
// Follows: docs/design/references/tradingview/screener-table-small-chart-card-and-filter-list.jpg
//
// Page 2 of a parcel's page (F-552-2; the board "2. Rights and geology"): the zones under it from the
// top down, after Novi's legend table, a column of rock beside the rows whose colour says what is
// offered; the notice's own words; and the rock's samples, each row with its small chart, after
// TradingView's. Porosity, pressure and what reports say are on the board and not here: no record
// loaded holds them.

import { useState } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { CHANGE_KINDS, HOME_PATHS } from '../home/icons';
import { zoneText } from '../home/names';
import { Head, Waiting } from '../home/sections';
import {
  SAMPLES_KM,
  tellingRows,
  type Column,
  type Holding,
  type Rights,
  type RockMeasure,
  type ZoneRow,
} from './ground';
import {
  agreementRights,
  endsText,
  metres,
  REACH,
  rockRange,
  rockText,
  shareText,
  type SourceId,
} from './sources';
import { SourceMark } from './SourceView';
import type { GroundState } from './useGround';

type OnSource = (id: SourceId) => void;

export const NOT_MODELLED = 'the survey’s model of the ground is not loaded for this land';

export function Offered({ row }: { row: ZoneRow }) {
  if (row.offered === null) return <>– not settled</>;
  if (row.offered === 'part') return <span className="tag">{REACH.part}</span>;
  const yes = row.offered === 'all';
  return (
    <span
      className={`offered-mark ${yes ? 'offered-yes' : 'offered-no'}`}
      title={REACH[row.offered]}
    >
      <Icon d={yes ? CHANGE_KINDS[2].icon : HOME_PATHS.close} size={12} />
      <span className="home-hidden">{REACH[row.offered]}</span>
    </span>
  );
}

function HeldBy({ holders }: { holders: ZoneRow['holders'] }) {
  if (holders === null) return <>– not settled</>;
  if (holders.length === 0) return <span className="parcel-known">Nobody listed</span>;
  const text = holders.map((h) => `${h.name}${h.whole ? '' : ' (part)'}`).join(', ');
  return <span title={text}>{text}</span>;
}

function Zones({
  rights,
  zone,
  onZone,
  open,
  onSource,
}: {
  rights: Rights;
  zone: number | null;
  onZone: (zone: number) => void;
  open: SourceId | null;
  onSource: OnSource;
}) {
  const [all, setAll] = useState(false);
  const telling = tellingRows(rights.rows);
  const rows = all ? rights.rows : telling;
  const { points, onParcel } = rights.column;
  return (
    <section aria-label="Zones, from the top down">
      <div className="home-head">
        <h2>
          Zones, from the top down{' '}
          <span className="parcel-note">
            {rows.length < rights.rows.length
              ? `${String(rows.length)} of ${String(rights.rows.length)}`
              : String(rows.length)}
          </span>
        </h2>
        {telling.length < rights.rows.length && (
          <button
            type="button"
            className="link"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : 'View all'}
          </button>
        )}
      </div>
      {rights.unread.length > 0 && (
        <p className="home-warning">
          Which zones are offered is not settled: {rights.unread.map(zoneText).join(', ')} could not
          be set against the zones here.
        </p>
      )}
      <div className="data-table parcel-zones">
        <table>
          <thead>
            <tr>
              <td data-column="rock" />
              <th scope="col" data-column="zone">
                Zone
              </th>
              <th scope="col" data-column="offered">
                Offered
              </th>
              <th scope="col" className="number" data-column="depth">
                Depth to top
              </th>
              <th scope="col" className="number" data-column="thick">
                Thickness
              </th>
              <th scope="col" data-column="held">
                Rights held now by
              </th>
              <th
                scope="col"
                className="number"
                data-column="wells"
                title="Producing wells within 10 km"
              >
                Wells
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.zone}
                className={row.zone === zone ? 'picked' : undefined}
                onClick={() => {
                  onZone(row.zone);
                }}
              >
                <td className="zone-rock" data-offered={row.offered ?? 'unknown'} />
                <th scope="row">
                  {/* Its press goes up to the row. */}
                  <button type="button" title={row.name} aria-pressed={row.zone === zone}>
                    {row.name}
                  </button>
                </th>
                <td>
                  <Offered row={row} />
                </td>
                <td className="number">{metres(row.depth.middle)}</td>
                <td className="number">{metres(row.thickness.middle)}</td>
                <td className="zone-held">
                  <HeldBy holders={row.holders} />
                </td>
                <td className="number" title={row.wells === null ? 'Not known' : undefined}>
                  {row.wells === null ? '–' : row.wells === 0 ? 'None' : row.wells}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="parcel-sources">
        <span>
          Offered:{' '}
          <SourceMark
            id="offered"
            kind="worked"
            name="Our reading"
            open={open}
            onOpen={onSource}
            about="Offered"
          />
        </span>
        <span>
          Depth and thickness:{' '}
          <SourceMark
            id="depth"
            kind="worked"
            name={`Survey model, ${onParcel ? String(points) : 'nearest'} point${onParcel && points !== 1 ? 's' : ''}`}
            open={open}
            onOpen={onSource}
            about="Depth and thickness"
          />
        </span>
        {rights.holdings && (
          <span>
            Held by:{' '}
            <SourceMark id="held" kind="worked" open={open} onOpen={onSource} about="Held by" />
          </span>
        )}
      </p>
    </section>
  );
}

/** Who holds rights over the parcel, where there are no zones to set them beside. */
function Held({
  holdings,
  open,
  onSource,
}: {
  holdings: readonly Holding[] | null;
  open: SourceId | null;
  onSource: OnSource;
}) {
  return (
    <section aria-label="Rights held now">
      <Head title="Rights held now">
        {holdings && (
          <SourceMark id="held" kind="worked" open={open} onOpen={onSource} about="Held now" />
        )}
      </Head>
      {holdings === null ? (
        <p className="home-empty">– not known: the land held is not loaded whole here.</p>
      ) : holdings.length === 0 ? (
        <p className="home-empty">No agreement in force lies over this parcel.</p>
      ) : (
        <div className="data-table parcel-glance parcel-held">
          <table>
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col" data-column="depths">
                  Rights
                </th>
                <th scope="col" data-column="share">
                  Of parcel
                </th>
                <th scope="col" data-column="ends">
                  Runs to
                </th>
              </tr>
            </thead>
            <tbody>
              {holdings.map((h) => (
                <tr key={h.agreement.id}>
                  <th scope="row" title={h.company}>
                    {h.company}
                  </th>
                  <td>{agreementRights(h.agreement.zone)}</td>
                  <td>{shareText(h.share)}</td>
                  <td>{endsText(h.agreement.ends)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Range({ measure: { here, all } }: { measure: RockMeasure }) {
  const along = (n: number) =>
    `${String(all.high === all.low ? 50 : ((n - all.low) / (all.high - all.low)) * 100)}%`;
  return (
    <span className="range" aria-hidden="true">
      <i style={{ left: along(all.quarter), right: `calc(100% - ${along(all.threeQuarters)})` }} />
      <b style={{ left: along(here.middle) }} />
    </span>
  );
}

function Rock({
  state,
  measures,
  open,
  onSource,
  onRetry,
}: {
  state: GroundState['samples'];
  measures: readonly RockMeasure[];
  open: SourceId | null;
  onSource: OnSource;
  onRetry: () => void;
}) {
  const title = state.phase === 'ready' ? `Rock, ${state.answer.play}` : 'Rock';
  return (
    <section aria-label="Rock">
      <div className="home-head">
        <h2>
          {title}{' '}
          {measures.length > 0 && (
            <span className="parcel-note">
              blue is the middle nearby sample, grey the middle half of all
            </span>
          )}
        </h2>
        {measures.length > 0 && (
          <SourceMark id="rock" kind="worked" open={open} onOpen={onSource} about="Rock" />
        )}
      </div>
      {state.phase !== 'ready' ? (
        <Waiting phase={state.phase} onRetry={onRetry} />
      ) : measures.length === 0 ? (
        <p className="home-empty">
          Too few samples of the {state.answer.play} within {SAMPLES_KM} km to say anything.
        </p>
      ) : (
        <>
          <div className="data-table parcel-glance parcel-rock">
            <table>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col" className="number" data-column="here">
                    Nearby
                  </th>
                  <th scope="col" className="number" data-column="spread">
                    Lowest to highest
                  </th>
                  <th scope="col" data-column="against">
                    Against all samples
                  </th>
                </tr>
              </thead>
              <tbody>
                {measures.map((m) => (
                  <tr key={m.name}>
                    <th scope="row">{m.name}</th>
                    <td className="number">
                      <span className="home-strong">{rockText(m.here.middle, m.unit)}</span>
                    </td>
                    <td className="number">{rockRange(m.here.low, m.here.high)}</td>
                    <td>
                      <Range measure={m} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="parcel-sources">
            Samples within {SAMPLES_KM} km. None was taken on this land.
          </p>
        </>
      )}
    </section>
  );
}

export function RightsGeology({
  parcel,
  ground,
  column,
  rights,
  holdings,
  measures,
  zone,
  onZone,
  open,
  onSource,
  onRetry,
}: {
  parcel: SaleParcel;
  ground: GroundState;
  /** Null when the model has nothing here, or is not read. */
  column: Column | null;
  rights: Rights | null;
  holdings: readonly Holding[] | null;
  measures: readonly RockMeasure[];
  /** The zone the map shows, which a row chooses. */
  zone: number | null;
  onZone: (zone: number) => void;
  open: SourceId | null;
  onSource: OnSource;
  onRetry: () => void;
}) {
  const words = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const { layers, held } = ground;
  return (
    <>
      {rights ? (
        <>
          {held.phase === 'failed' && (
            <p className="home-warning" role="alert">
              Who holds the rights now could not be loaded.{' '}
              <button type="button" className="link" onClick={onRetry}>
                Try again
              </button>
            </p>
          )}
          <Zones rights={rights} zone={zone} onZone={onZone} open={open} onSource={onSource} />
        </>
      ) : (
        <>
          <section aria-label="Zones, from the top down">
            <Head title="Zones, from the top down" />
            {layers.phase === 'ready' ? (
              <p className="home-empty">– not known: {NOT_MODELLED}.</p>
            ) : (
              <Waiting phase={layers.phase} onRetry={onRetry} />
            )}
          </section>
          {layers.phase === 'ready' &&
            (held.phase === 'ready' ? (
              <Held holdings={holdings} open={open} onSource={onSource} />
            ) : (
              <section aria-label="Rights held now">
                <Head title="Rights held now" />
                <Waiting phase={held.phase} onRetry={onRetry} />
              </section>
            ))}
        </>
      )}
      <section aria-label="As the notice writes it">
        <Head title="As the notice writes it">
          <SourceMark
            id="notice"
            kind="notice"
            open={open}
            onOpen={onSource}
            about="As the notice writes it"
          />
        </Head>
        <dl className="source-page">
          <div>
            <dt>Land</dt>
            <dd>{parcel.land}</dd>
          </div>
          <div>
            <dt>Rights</dt>
            <dd>
              {words.length === 0
                ? '– none given'
                : words.map((text, i) => (
                    <p key={`${String(i)}:${text}`}>
                      <mark>{text}</mark>
                    </p>
                  ))}
            </dd>
          </div>
        </dl>
      </section>
      {/* The samples are the Duvernay's: said only where the model has it, or has nothing to say. */}
      {(column === null || column.zones.some((z) => z.zone === ROCK_ZONE)) && (
        <Rock
          state={ground.samples}
          measures={measures}
          open={open}
          onSource={onSource}
          onRetry={onRetry}
        />
      )}
    </>
  );
}

/** The Duvernay's zone in the model. */
const ROCK_ZONE = 68;
