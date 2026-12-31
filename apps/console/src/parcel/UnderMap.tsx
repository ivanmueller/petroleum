// Follows: docs/design/references/felt/legend-over-the-map.jpg
//
// Under the map of Rights and geology (F-558-7; the board parcel-frame-rights): what the map shows, then
// what its colours mean. A line is added only where the map alone would mislead: land not loaded, rights
// not read, land that is not the province's.

import type { ReactNode } from 'react';

import { Info } from '../home/Info';
import { albertaDay, fullDay } from '../home/model';
import { Waiting } from '../home/sections';
import { HOLDER_OWN } from '../styles/tokens';
import type { ZoneRow } from './ground';
import { KeyRow } from './MapKey';
import { NOT_MODELLED } from './RightsGeology';
import { metres } from './sources';
import type { RightsMode, TabView } from './useTabView';
import type { ZoneChoice } from './zones';

const MODES: readonly [RightsMode, string][] = [
  ['held', 'Rights held'],
  ['depth', 'Depth'],
  ['thickness', 'Thickness'],
];

/** Where the model has no zones here there is no table to choose one in. */
function ZoneMenu({ tab }: { tab: TabView }) {
  const option = (z: ZoneChoice) => (
    <option key={z.zone} value={z.zone}>
      {z.name}
      {z.offered ? ', offered' : ''}
    </option>
  );
  const others = tab.zones.filter((z) => z.other);
  return (
    <select
      aria-label="Zone"
      value={tab.zone ?? ''}
      onChange={(e) => {
        tab.setZone(Number(e.target.value));
      }}
    >
      {tab.zones.filter((z) => !z.other).map(option)}
      {others.length > 0 && <optgroup label="Others offered">{others.map(option)}</optgroup>}
    </select>
  );
}

const Titled = ({ title, about }: { title: string; about: ReactNode }) => (
  <h2>
    {title}
    {about !== null && <Info label="About this map">{about}</Info>}
  </h2>
);

function HeldKey({ tab, name, row }: { tab: TabView; name: string; row: ZoneRow | undefined }) {
  const { data, key, view } = tab;
  const title = `Who holds the ${name}`;
  const land = data.land.phase === 'ready' ? data.land.answer : null;
  if (data.land.phase !== 'ready' || !land?.loadedAt || !land.area || !key)
    return (
      <>
        <Titled title={title} about={null} />
        {data.land.phase === 'ready' ? (
          <p>– not known: the land held is not loaded here.</p>
        ) : (
          <Waiting phase={data.land.phase} onRetry={data.retry} />
        )}
      </>
    );
  const { notCrown, notCrownAt, loadedAt } = land;
  // What the map sets apart as lying over the parcel.
  const own = view?.land?.leases.some((l) => l.own) ? (row?.holders ?? []) : [];
  const whole = key.loaded && key.unread === 0;
  const some = (notCrown ?? []).length > 0;
  return (
    <>
      <Titled
        title={title}
        about={
          <>
            Numbers count the leases in view.{' '}
            {whole
              ? 'Blank land has nobody listed in this zone.'
              : 'Blank land may be held: not all of it is known here.'}{' '}
            Leases loaded {fullDay(albertaDay(loadedAt))}
            {some && notCrownAt !== null && `, private land ${fullDay(albertaDay(notCrownAt))}`}.
          </>
        }
      />
      <ul>
        {key.rows.map((r) => (
          <KeyRow key={r.name} colour={r.colour} name={r.name} count={r.leases} />
        ))}
        {own.map((h) => (
          <KeyRow
            key={`own:${h.name}`}
            colour={HOLDER_OWN}
            name={`${h.name}${h.whole ? '' : ' (part)'}, on this parcel`}
          />
        ))}
        {key.stripes && <KeyRow mark="map-key-stripes" name="Two holders" />}
        {some && (
          <KeyRow
            mark="map-key-hatch"
            name={notCrown?.some((f) => f.federal) ? 'Private, park or reserve' : 'Private land'}
          />
        )}
      </ul>
      {key.rows.length === 0 && own.length === 0 && (
        <p>{whole ? 'Nobody listed in view.' : 'Nobody found in what could be read.'}</p>
      )}
      {key.unread > 0 && (
        <p>
          Not drawn: {key.unread} {key.unread === 1 ? 'lease' : 'leases'} whose zones could not be
          read.
        </p>
      )}
      {!key.loaded && <p>Some of the land in view is not loaded, and may be held.</p>}
      {notCrown === null && <p>Private land is not known here.</p>}
    </>
  );
}

function RockKey({ tab, name, row }: { tab: TabView; name: string; row: ZoneRow | undefined }) {
  const { data, view, mode } = tab;
  const title = `${mode === 'depth' ? 'Depth to the top' : 'Thickness'} of the ${name}`;
  const bands = view?.rock?.bands ?? [];
  const [first, last] = [bands[0], bands.at(-1)];
  if (data.rock.phase !== 'ready' || !first || !last)
    return (
      <>
        <Titled title={title} about={null} />
        {data.rock.phase !== 'ready' ? (
          <Waiting phase={data.rock.phase} onRetry={data.retry} />
        ) : (
          <p>
            – not known:{' '}
            {data.rock.answer.cells === 0 ? NOT_MODELLED : 'the survey’s model has none of it here'}
            .
          </p>
        )}
      </>
    );
  const here = row && (mode === 'depth' ? row.depth : row.thickness).middle;
  const { date } = data.rock.answer;
  return (
    <>
      <Titled
        title={title}
        about={
          <>
            The survey’s regional map, not a measurement on this land.{' '}
            {date === null ? 'Undated' : `Dated ${fullDay(date)}`}.
          </>
        }
      />
      <div className="under-ramp" aria-hidden="true">
        {bands.map((b) => (
          <i key={b.from} style={{ background: b.colour }} />
        ))}
      </div>
      <p className="under-ends">
        <span>{metres(first.from)}</span>
        <b>{here === undefined ? '– not known here' : `${metres(here)} here`}</b>
        <span>{last.to > first.from && metres(last.to)}</span>
      </p>
    </>
  );
}

export function UnderMap({
  tab,
  row,
  tabled,
}: {
  tab: TabView;
  /** The chosen zone under the parcel, as the table has it. */
  row: ZoneRow | undefined;
  /** The page has its table of zones. */
  tabled: boolean;
}) {
  const name = tab.zones.find((z) => z.zone === tab.zone)?.name;
  return (
    <section className="under-map" aria-label="Map key">
      <div className="switcher" role="group" aria-label="What the map shows">
        {MODES.map(([mode, text]) => (
          <button
            key={mode}
            type="button"
            aria-pressed={tab.mode === mode}
            onClick={() => {
              tab.setMode(mode);
            }}
          >
            {text}
          </button>
        ))}
      </div>
      {!tabled && <ZoneMenu tab={tab} />}
      {name !== undefined &&
        (tab.mode === 'held' ? (
          <HeldKey tab={tab} name={name} row={row} />
        ) : (
          <RockKey tab={tab} name={name} row={row} />
        ))}
    </section>
  );
}
