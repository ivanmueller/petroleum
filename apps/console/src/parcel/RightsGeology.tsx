// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
// Follows: docs/design/references/novi/land-grid-with-well-sticks-and-legend-table.jpg
//
// docs/design/console/parcel-frame-rights-1798699731-b763.dc.html
// docs/design/console/parcel-frame-rights-short-1798797513-18e2.dc.html
// docs/design/console/parcel-frame-rights-unread-1798797513-18e2.dc.html
// Page 2 of a parcel's page (F-558-6, its approved board): three figures across the page; the zones
// under it from the top down, those offered first shown alone; and, folded, the rock's samples, how the
// depths were found and the notice's own words. Nothing slides in here (the owner, 2026-12-31): a
// figure and a chain icon say how they were come by, and a press opens the whole of it over the page.

import { useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import { Icon } from '../frame/icons';
import { Info } from '../home/Info';
import { count } from '../home/model';
import { Waiting } from '../home/sections';
import { Fact, NoticeChain, RowsChain, Worked } from './Facts';
import { commonName, lower, offeredRows, type Figure } from './glance';
import {
  SAMPLES_KM,
  standing,
  type Column,
  type Holding,
  type Rights,
  type RockMeasure,
  type ZoneRow,
} from './ground';
import { wordsOf } from './holders';
import type { RowsOf } from './Overview';
import { samplesText, wellsIn, type NoticeWords, type RowsBox } from './overviewBoxes';
import { clausesOf } from './rightsFacts';
import { agreementRights, endsText, REACH, rockText, shareText, wholeMetres } from './sources';
import type { GroundState } from './useGround';
import {
  depthsOf,
  FEW,
  isFold,
  namedLine,
  thickOf,
  unbroken,
  unreadLine,
  wellsLine,
  zoneList,
  type Fold,
} from './zoneList';
import { firstZone } from './zones';

export const NOT_MODELLED = 'the survey’s model of the ground is not loaded for this land';

const CHECK = 'M3.5 8.5l3 3 6-7';

/** What says where a part of the page comes from, and opens it. */
interface Behind {
  /** The notice's own words of the rights. */
  notice: { title: string; contractNo: string; rights: NoticeWords | null };
  onNotice: (entry: string) => void;
  /** Null for what is not known. */
  rowsOf: (box: RowsOf) => RowsBox | null;
  onBox: (box: RowsOf) => void;
}

const FromNotice = ({ about, notice, onNotice }: Behind & { about: string }) => (
  <NoticeChain
    {...{ about, onNotice }}
    title={notice.title}
    contractNo={notice.contractNo}
    words={notice.rights}
  />
);
const FromRows = ({ about, box, rowsOf, onBox }: Behind & { about: string; box: RowsOf }) => (
  <RowsChain
    about={about}
    rows={rowsOf(box)}
    onOpen={() => {
      onBox(box);
    }}
  />
);

/** Across the page, over the map and the table. */
export function RightsFacts({
  zones,
  held,
  wells,
  ...behind
}: Behind & { zones: Figure; held: Figure; wells: Figure }) {
  const rows = behind.rowsOf('offered');
  return (
    <dl className="parcel-facts" aria-label="Rights at a glance">
      <Fact
        name="Zones you would get"
        figure={zones}
        beside={<FromNotice {...behind} about="the zones you would get" />}
      />
      <Fact
        name="Who holds those zones now"
        figure={held}
        beside={<FromRows {...behind} about="who holds those zones" box="held" />}
      />
      <Fact name="Wells in those zones" figure={wells}>
        {rows && (
          <Worked
            answer={wells.answer}
            rows={rows}
            onOpen={() => {
              behind.onBox('offered');
            }}
          />
        )}
      </Fact>
    </dl>
  );
}

export function Offered({ row: { offered } }: { row: Pick<ZoneRow, 'offered'> }) {
  if (offered === null)
    return (
      <>
        –<span className="home-hidden"> not settled</span>
      </>
    );
  if (offered === 'part') return <span className="zone-part">{REACH.part}</span>;
  if (offered === 'none') return <>{REACH.none}</>;
  return (
    <span className="zone-yes">
      <Icon d={CHECK} size={14} />
      {REACH.all}
    </span>
  );
}

const heldText = (holders: ZoneRow['holders']) =>
  holders === null
    ? '– not settled'
    : holders.length === 0
      ? 'Nobody listed'
      : holders.map((h) => `${h.name}${h.whole ? '' : ' (part)'}`).join(', ');

/** The producing wells in some neighbouring zones, one or a fold's. */
function WellsIn({ zones, ...behind }: Behind & { zones: readonly ZoneRow[] }) {
  const [first, last] = [zones[0], zones.at(-1)];
  const total = wellsIn(zones);
  const all = zones.every((r) => r.counted);
  if (!first || !last || (total === 0 && zones.some((r) => r.wells === null)))
    return (
      <span title="Not known">
        –<span className="home-hidden"> not known</span>
      </span>
    );
  const box =
    zones.length === 1
      ? (`zone:${String(first.zone)}` as RowsOf)
      : (`zones:${String(first.zone)}-${String(last.zone)}` as RowsOf);
  const rows = behind.rowsOf(box);
  if (rows === null) return <>None</>;
  return (
    <Worked
      answer={`${zones.length === 1 || all ? '' : 'At least '}${String(total)}`}
      about={
        zones.length === 1 ? `in the ${commonName(first)}` : `in ${count(zones.length, 'zone')}`
      }
      rows={rows}
      onOpen={() => {
        behind.onBox(box);
      }}
    />
  );
}

const range = ({ top, base }: { top: number; base: number }) =>
  `${wholeMetres(top)} to ${wholeMetres(base)} m`;

function Zones({
  rights,
  words,
  zone,
  onZone,
  ...behind
}: Behind & {
  rights: Rights;
  /** The notice's own, one statement a tract. */
  words: readonly string[];
  zone: number | null;
  onZone: (zone: number) => void;
}) {
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
  const offered = offeredRows(rights);
  const unread = rights.unread.length > 0;
  // With none offered there is nothing to leave out.
  const some = !unread && offered.length > 0;
  // What the map opens on, and goes back to when the zone it shows is left out again.
  const opening = firstZone(offered.map((r) => ({ zone: r.zone, name: r.name, offered: true })));
  const list = some ? zoneList(rights.rows, opening) : [...rights.rows];
  const isOpen = (fold: Fold) => fold.rows.every((r) => opened.has(r.zone));
  // The map's own list, or another part, can choose any zone: it is never one the table leaves out.
  if (some && !all && zone !== null && !offered.some((r) => r.zone === zone)) setAll(true);
  const around = list.find((e) => isFold(e) && e.rows.some((r) => r.zone === zone));
  if (around && isFold(around) && !isOpen(around))
    setOpened(new Set([...opened, ...around.rows.map((r) => r.zone)]));
  const turn = () => {
    if (all && some && opening !== null && !offered.some((r) => r.zone === zone)) onZone(opening);
    setAll(!all);
  };
  const turnFold = (fold: Fold) => {
    const zones = fold.rows.map((r) => r.zone);
    if (!isOpen(fold)) {
      setOpened(new Set([...opened, ...zones]));
      return;
    }
    if (zone !== null && zones.includes(zone) && opening !== null) onZone(opening);
    setOpened(new Set([...opened].filter((z) => !zones.includes(z))));
  };
  const long = some && offered.length > FEW;
  const depths = long ? depthsOf(offered) : null;
  const wells = long ? wellsLine(offered) : null;
  const shownRows = list.flatMap((e): { entry: ZoneRow | Fold; inside: boolean }[] =>
    isFold(e)
      ? [
          { entry: e, inside: false },
          ...(isOpen(e) ? e.rows.map((r) => ({ entry: r, inside: true })) : []),
        ]
      : some && !all && e.offered === 'none'
        ? []
        : [{ entry: e, inside: false }],
  );
  const { rights: paper } = behind.notice;
  return (
    <section aria-label="Zones, from the top down">
      <div className="over-head">
        <h2>Zones, from the top down</h2>
        <Info label="About this table">
          Choose a zone to show it on the map. Wells are those producing within 10 km.
          {long && ` ${namedLine(offered, opening)}`}
        </Info>
        <FromNotice {...behind} about="the zones offered" />
        {(some || unread) && (
          <button type="button" className="link" aria-expanded={all} onClick={turn}>
            {unread
              ? all
                ? 'Hide the zones'
                : `Show all ${count(rights.rows.length, 'zone')}`
              : all
                ? 'Show only the zones offered'
                : 'Show the zones not offered'}
          </button>
        )}
      </div>
      {depths && (
        <p className="zone-sum">
          {unbroken(rights.rows) ? (
            <>
              <b>{range(depths)}</b> on offer.
            </>
          ) : (
            <>
              On offer within <b>{range(depths)}</b>.
            </>
          )}
          {wells !== null && ` ${wells}`}
        </p>
      )}
      {unread && (
        <div className="zone-unread">
          <p>We can’t tell which zones are on offer</p>
          <p>{unreadLine(words, rights.unread, rights.rows.length)}</p>
          {paper && (
            <button
              type="button"
              className="button"
              onClick={() => {
                behind.onNotice(paper.entry);
              }}
            >
              Open the notice
            </button>
          )}
        </div>
      )}
      {(!unread || all) && (
        <div className="zone-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Zone</th>
                <th scope="col">Offered</th>
                <th scope="col" className="number">
                  Top (m)
                </th>
                <th scope="col" className="number zone-wide">
                  Thick (m)
                </th>
                <th scope="col" className="zone-wide">
                  Held by
                </th>
                <th scope="col" className="number">
                  Wells
                </th>
              </tr>
            </thead>
            <tbody>
              {shownRows.map(({ entry, inside }) => {
                const fold = isFold(entry) ? entry : null;
                const zones = isFold(entry) ? entry.rows : [entry];
                const row = zones[0];
                const at = depthsOf(zones);
                if (!row || !at) return null;
                const chosen = fold === null && row.zone === zone;
                const held = heldText(row.holders);
                return (
                  <tr
                    key={`${fold ? 'fold' : 'zone'}:${String(row.zone)}`}
                    data-offered={row.offered ?? 'unknown'}
                    className={chosen ? 'picked' : fold ? 'zone-fold' : undefined}
                    data-inside={inside || undefined}
                  >
                    <th scope="row">
                      {fold ? (
                        <button
                          type="button"
                          aria-expanded={isOpen(fold)}
                          onClick={() => {
                            turnFold(fold);
                          }}
                        >
                          {zones.length} more zones
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-pressed={chosen}
                          onClick={() => {
                            onZone(row.zone);
                          }}
                        >
                          {row.name}
                        </button>
                      )}
                      <span className="zone-under">
                        {fold ? range(at) : `${wholeMetres(row.thickness.middle)} m thick`}. {held}
                      </span>
                    </th>
                    <td>
                      <Offered row={row} />
                    </td>
                    <td className="number">{wholeMetres(at.top)}</td>
                    <td className="number zone-wide">{wholeMetres(thickOf(zones))}</td>
                    <td className="zone-wide">{held}</td>
                    <td className="number">
                      <WellsIn {...behind} zones={zones} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Who holds rights over the parcel, where there are no zones to set them beside. */
function Held({ holdings, ...behind }: Behind & { holdings: readonly Holding[] | null }) {
  return (
    <section aria-label="Rights held now">
      <div className="over-head">
        <h2>Rights held now</h2>
        <FromRows {...behind} about="rights held now" box="held" />
      </div>
      {holdings === null ? (
        <p className="home-empty">– not known: the land held is not loaded whole here.</p>
      ) : holdings.length === 0 ? (
        <p className="home-empty">No agreement in force lies over this parcel.</p>
      ) : (
        <div className="data-table parcel-held">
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

/** A line that opens to what is behind it; what it comes to stands at its end. */
const More = ({
  title,
  brief,
  children,
}: {
  title: string;
  brief: string;
  children: ReactNode;
}) => (
  <details>
    <summary>
      {title}
      <span>{brief}</span>
    </summary>
    <div>{children}</div>
  </details>
);

const SHORT = { 'Organic carbon': ' carbon', Maturity: '' } as const;

function Rock({
  state,
  measures,
  onRetry,
  ...behind
}: Behind & {
  state: GroundState['samples'];
  measures: readonly RockMeasure[];
  onRetry: () => void;
}) {
  if (state.phase !== 'ready')
    return (
      <More title="Rock samples" brief={state.phase === 'loading' ? '…' : 'Could not be loaded'}>
        <Waiting phase={state.phase} onRetry={onRetry} />
      </More>
    );
  const { play } = state.answer;
  if (measures.length === 0)
    return (
      <More title={`Rock samples, ${play}`} brief="Too few nearby">
        <p className="fold-note">
          Too few samples of the {play} within {SAMPLES_KM} km to say anything.
        </p>
      </More>
    );
  return (
    <More
      title={`Rock samples, ${play}`}
      brief={measures.map((m) => rockText(m.here.middle, m.unit) + SHORT[m.name]).join(', ')}
    >
      <dl>
        {measures.map((m) => (
          <div key={m.name}>
            <dt>{m.name}</dt>
            <dd>
              {rockText(m.here.middle, m.unit)}, {lower(standing(m))} of all samples
            </dd>
          </div>
        ))}
      </dl>
      <p className="fold-note">
        Samples {samplesText(measures)}.
        <FromRows {...behind} about="the rock samples" box="rock" />
      </p>
    </More>
  );
}

function Depths({ column: { points, onParcel, zones }, ...behind }: Behind & { column: Column }) {
  const some = zones.some((z) => z.points < points)
    ? ' A zone found at only some of them is read there.'
    : '';
  return (
    <More
      title="How depths were found"
      brief={`Survey model, ${onParcel ? count(points, 'point') : 'the nearest point'}`}
    >
      <p className="fold-note">
        {!onParcel
          ? 'Top and thickness are from the nearest point of the Alberta Geological Survey’s model: none lies on the parcel.'
          : points === 1
            ? 'Top and thickness are from the one point of the Alberta Geological Survey’s model on the parcel.'
            : `Top and thickness are the middle of ${String(points)} points of the Alberta Geological Survey’s model over the parcel.${some}`}{' '}
        A model, not a measurement.
        <FromRows {...behind} about="the depths" box="depth" />
      </p>
    </More>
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
  onRetry,
  ...behind
}: Behind & {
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
  onRetry: () => void;
}) {
  const clauses = clausesOf(wordsOf(parcel));
  const { layers, held } = ground;
  return (
    <div className="over">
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
          <Zones {...{ rights, zone, onZone }} words={wordsOf(parcel)} {...behind} />
        </>
      ) : (
        <>
          <section aria-label="Zones, from the top down">
            <div className="over-head">
              <h2>Zones, from the top down</h2>
              <FromNotice {...behind} about="the zones offered" />
            </div>
            {layers.phase === 'ready' ? (
              <p className="home-empty">– not known: {NOT_MODELLED}.</p>
            ) : (
              <Waiting phase={layers.phase} onRetry={onRetry} />
            )}
          </section>
          {layers.phase === 'ready' &&
            (held.phase === 'ready' ? (
              <Held holdings={holdings} {...behind} />
            ) : (
              <section aria-label="Rights held now">
                <div className="over-head">
                  <h2>Rights held now</h2>
                </div>
                <Waiting phase={held.phase} onRetry={onRetry} />
              </section>
            ))}
        </>
      )}
      <section aria-label="More about these rights">
        <div className="over-head">
          <h2>More about these rights</h2>
        </div>
        <div className="folds">
          {/* The samples are the Duvernay's: said only where the model has it, or has nothing to say. */}
          {(column === null || column.zones.some((z) => z.zone === ROCK_ZONE)) && (
            <Rock state={ground.samples} {...{ measures, onRetry }} {...behind} />
          )}
          {rights && <Depths column={rights.column} {...behind} />}
          <More
            title="Rights as the notice writes them"
            brief={clauses.length === 0 ? '– none given' : count(clauses.length, 'clause')}
          >
            {clauses.length === 0 ? (
              <p>– none given</p>
            ) : (
              clauses.map((text, i) => <p key={`${String(i)}:${text}`}>{text}</p>)
            )}
          </More>
        </div>
      </section>
    </div>
  );
}

/** The Duvernay's zone in the model. */
const ROCK_ZONE = 68;
