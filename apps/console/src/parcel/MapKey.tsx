// Follows: docs/design/references/felt/legend-over-the-map.jpg
// Follows: docs/design/references/novi/land-grid-with-well-sticks-and-legend-table.jpg
//
// The key over a parcel's map (F-554; the board "Map for each tab"): after Felt's legend, a white card
// at the map's top left that says what is drawn, each row a colour, a name and how many, as Novi's
// table of operators. It folds, and holds the map's own choices: rights or rock, the zone, the measure.

import { GROUND_KM } from '@grain/domain';
import { useState, type ReactNode } from 'react';

import { Info } from '../home/Info';
import { albertaDay, fullDay } from '../home/model';
import { Fold } from '../home/SavedViews';
import { Waiting } from '../home/sections';
import { AROUND_COLOURS, SATELLITE_PIPES } from '../styles/tokens';
import type { ZoneRow } from './ground';
import { MAP_KM, type LandView } from './landView';
import type { RockMeasureKey } from './rockView';
import { monthName } from './months';
import { seenText, wasRead } from './onGround';
import { NOT_MODELLED } from './RightsGeology';
import { metres } from './sources';
import type { WellsState } from './useAround';
import type { RightsMode, TabView } from './useTabView';
import type { ZoneChoice } from './zones';

const TITLES = {
  zone: 'Who holds this zone',
  rock: 'Rock under the land',
  wells: 'Wells nearby',
  land: 'Who holds the land',
  access: 'Getting there',
} as const;
const MODES: readonly [RightsMode, string][] = [
  ['held', 'Rights held'],
  ['rock', 'Geology'],
];
/** What the rock could show besides, were it loaded. */
const NOT_LOADED = ['Porosity', 'Pressure', 'Organic carbon', 'Condensate'];
const PIPES = [
  ['gas', 'Gas'],
  ['oil', 'Oil'],
  ['water', 'Water'],
  ['other', 'Other'],
] as const;

function KeyRow({
  colour,
  mark = '',
  name,
  count,
}: {
  colour?: string;
  mark?: string;
  name: string;
  count?: number;
}) {
  return (
    <li>
      <i className={mark} style={colour === undefined ? undefined : { background: colour }} />
      <span title={name}>{name}</span>
      {count !== undefined && <b>{count.toLocaleString('en-CA')}</b>}
    </li>
  );
}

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

function LandKey({ tab, whole }: { tab: TabView; whole: boolean }) {
  const { data, picture, view } = tab;
  if (data.land.phase !== 'ready') return <Waiting phase={data.land.phase} onRetry={data.retry} />;
  const { loadedAt, notCrown, notCrownAt } = data.land.answer;
  if (loadedAt === null || !view?.land)
    return <p className="map-key-note">– not known: the land held is not loaded here.</p>;
  const land: LandView = view.land;
  const some = (notCrown ?? []).length > 0;
  return (
    <>
      <ul>
        {land.key.map((k) => (
          <KeyRow key={k.name} colour={k.colour} name={k.name} count={k.leases} />
        ))}
        {land.stripes && (
          <KeyRow
            mark="map-key-stripes"
            name={picture === 'land' ? 'Two holders, by depth' : 'Two holders'}
          />
        )}
        {(view.offered ?? []).length > 0 && <KeyRow mark="map-key-offered" name="Also on offer" />}
        {some && (
          <KeyRow
            mark="map-key-hatch"
            name={notCrown?.some((f) => f.federal) ? 'Private, park or reserve' : 'Private land'}
          />
        )}
      </ul>
      <p className="map-key-note">
        {picture === 'land'
          ? `Any depth, within ${String(MAP_KM)} km. Numbers count leases.`
          : `Blank land within ${String(MAP_KM)} km: nobody listed in this zone.`}
        {land.unread > 0 &&
          ` Not drawn: ${String(land.unread)} ${land.unread === 1 ? 'lease' : 'leases'} whose zones could not be read.`}
        {!whole && ' Some of this land is not loaded, and may be held.'}
        {notCrown === null && ' Private land is not known here.'} Leases loaded{' '}
        {fullDay(albertaDay(loadedAt))}
        {some && notCrownAt !== null && `, private land ${fullDay(albertaDay(notCrownAt))}`}
      </p>
    </>
  );
}

function RockKey({ tab, row }: { tab: TabView; row: ZoneRow | undefined }) {
  const { data, view, measure } = tab;
  const rock = view?.rock;
  if (data.rock.phase !== 'ready') return <Waiting phase={data.rock.phase} onRetry={data.retry} />;
  const here = row && (measure === 'depth' ? row.depth : row.thickness).middle;
  const [first, last] = [rock?.bands[0], rock?.bands.at(-1)];
  return (
    <>
      <select
        aria-label="What to show"
        value={measure}
        onChange={(e) => {
          tab.setMeasure(e.target.value as RockMeasureKey);
        }}
      >
        <option value="depth">Depth to top</option>
        <option value="thickness">Thickness</option>
        {NOT_LOADED.map((name) => (
          <option key={name} disabled>
            {name}: not loaded
          </option>
        ))}
      </select>
      <ZoneMenu tab={tab} />
      {!rock || !first || !last ? (
        <p className="map-key-note">– not known: {NOT_MODELLED}.</p>
      ) : (
        <>
          <div className="map-key-ramp" aria-hidden="true">
            {rock.bands.map((b) => (
              <i key={b.from} style={{ background: b.colour }} />
            ))}
          </div>
          <p className="map-key-ends">
            <span>{metres(first.from)}</span>
            <span>{metres(last.to)}</span>
          </p>
          <p className="map-key-note">
            {here !== undefined && <span className="home-strong">{metres(here)} here. </span>}
            The survey’s regional map, not a measurement on this land.{' '}
            {data.rock.answer.date === null ? 'Undated' : `Dated ${fullDay(data.rock.answer.date)}`}
          </p>
        </>
      )}
    </>
  );
}

const datesOf = (wells: WellsState) =>
  wells.phase === 'ready'
    ? [...new Set(wells.answer.dates.values())]
        .map((d) => (d === null ? 'undated' : fullDay(d)))
        .join(' and ')
    : '';

function WellsKey({ wells, onRetry }: { wells: WellsState; onRetry: () => void }) {
  if (wells.phase !== 'ready') return <Waiting phase={wells.phase} onRetry={onRetry} />;
  const count = (type: string | null) => wells.wells.filter((w) => w.type === type).length;
  return (
    <>
      <ul>
        <KeyRow colour={AROUND_COLOURS.oil} name="Oil well" count={count('oil')} />
        <KeyRow colour={AROUND_COLOURS.gas} name="Gas well" count={count('gas')} />
        {count(null) > 0 && (
          <KeyRow colour={AROUND_COLOURS.other} name="Other well" count={count(null)} />
        )}
      </ul>
      <p className="map-key-note">
        Producing, within 10 km. The dot is the wellhead, the line is where it runs. As of{' '}
        {datesOf(wells)}
      </p>
    </>
  );
}

/** The picture's day over the parcel, or the closer picture, which the map gives without its date. */
function PictureSwitch({ tab, seen }: { tab: TabView; seen: { to: string } }) {
  return (
    <div className="switcher" role="group" aria-label="Picture">
      {(
        [
          [false, monthName(seen.to.slice(0, 7))],
          [true, 'Close-up'],
        ] as const
      ).map(([close, name]) => (
        <button
          key={name}
          type="button"
          aria-pressed={tab.closeUp === close}
          onClick={() => {
            tab.setCloseUp(close);
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function Tick({ name, on, onTick }: { name: string; on: boolean; onTick: (on: boolean) => void }) {
  return (
    <label>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          onTick(e.target.checked);
        }}
      />
      {name}
    </label>
  );
}

function AccessKey({
  tab,
  wells,
  onRetry,
}: {
  tab: TabView;
  wells: WellsState;
  onRetry: () => void;
}) {
  const { pipes, ground: asked, picture } = tab.data;
  const { closed, ground, dated } = tab;
  const near = pipes.phase === 'ready' && pipes.answer !== 'none' ? pipes.answer : null;
  const shows = typeof dated === 'object' && !tab.closeUp;
  const lost = asked.phase === 'failed' || picture.phase === 'failed' || dated === 'failed';
  const reserved = ground?.reserves.some((r) => r.km <= MAP_KM);
  return (
    <>
      {typeof dated === 'object' && ground?.seen && <PictureSwitch tab={tab} seen={ground.seen} />}
      <ul>
        {ground && (
          <>
            <KeyRow mark="ground-mark" name="Road on Alberta’s map" />
            {/* Where the land was not read, no count is said: it is not none. */}
            {wasRead(ground.around) && (
              <>
                <KeyRow mark="ground-mark ground-seen" name="Road, picture only" />
                <KeyRow
                  mark="ground-mark ground-site"
                  name="Cleared site, wells"
                  count={ground.sites.listed.length}
                />
                <KeyRow
                  mark="ground-mark ground-site ground-seen"
                  name="Cleared site, no wells"
                  count={ground.sites.unlisted.length}
                />
              </>
            )}
            {reserved && <KeyRow mark="ground-mark ground-reserve" name="First Nations reserve" />}
          </>
        )}
        {(closed?.shape.length ?? 0) > 0 && (
          <KeyRow mark="map-key-closed" name="No surface access" />
        )}
        <li className="map-key-ticks">
          <Tick name="Wells" on={tab.headed} onTick={tab.setHeaded} />
          <Tick name="Pipelines" on={tab.piped} onTick={tab.setPiped} />
        </li>
        {tab.headed && wells.phase === 'ready' && (
          <KeyRow mark="map-key-head" name="Wellhead" count={tab.heads} />
        )}
        {tab.piped &&
          PIPES.map(([carries, name]) => {
            const count = near?.lines.filter((l) => l.carries === carries).length ?? 0;
            return (
              count > 0 && (
                <KeyRow
                  key={carries}
                  mark="map-key-pipe"
                  colour={SATELLITE_PIPES[carries]}
                  name={name}
                  count={count}
                />
              )
            );
          })}
      </ul>
      {tab.headed && wells.phase !== 'ready' && <Waiting phase={wells.phase} onRetry={onRetry} />}
      {(lost || (tab.piped && pipes.phase === 'failed')) && (
        <Waiting phase="failed" onRetry={tab.data.retry} />
      )}
      {!lost &&
        (asked.phase === 'loading' ||
          picture.phase === 'loading' ||
          dated === 'loading' ||
          (tab.piped && pipes.phase === 'loading')) && (
          <Waiting phase="loading" onRetry={tab.data.retry} />
        )}
      <p className="map-key-note">
        {shows && ground?.seen
          ? `Picture of ${seenText(ground.seen)}. `
          : dated !== 'loading' && 'This picture’s date is not given. '}
        {ground && wasRead(ground.around) && `Cleared sites within ${String(GROUND_KM)} km. `}A road
        you can see is not a right to use it.
        {ground && asked.phase === 'ready' && asked.answer !== 'none' && (
          <>
            {' '}
            Alberta’s roads{reserved && ' and reserves'} loaded{' '}
            {fullDay(albertaDay(asked.answer.loadedAt))}.
          </>
        )}
        {closed &&
          !closed.whole &&
          ` ${closed.shape.length > 0 ? 'More' : 'Some'} of the parcel has no surface access: the notice does not outline it.`}
        {tab.headed && wells.phase === 'ready' && ` Wells as of ${datesOf(wells)}.`}
        {tab.piped &&
          pipes.phase === 'ready' &&
          (near
            ? ` Pipelines as of ${near.fileDate === null ? 'an undated file' : fullDay(near.fileDate)}, without those abandoned${near.truncated ? '; not all are drawn' : ''}.`
            : ' No pipelines are loaded.')}
      </p>
    </>
  );
}

export function MapKey({
  tab,
  row,
  whole,
  wells,
  open,
  onOpen,
  onRetry,
}: {
  tab: TabView;
  /** The chosen zone under the parcel, as the table has it. */
  row: ZoneRow | undefined;
  /** The land loaded reaches all that is drawn. */
  whole: boolean;
  wells: WellsState;
  open: boolean;
  onOpen: (open: boolean) => void;
  onRetry: () => void;
}) {
  const { picture } = tab;
  if (picture === null) return null;
  const inside: Record<typeof picture, () => ReactNode> = {
    zone: () => (
      <>
        <ZoneMenu tab={tab} />
        <LandKey tab={tab} whole={whole} />
      </>
    ),
    rock: () => <RockKey tab={tab} row={row} />,
    wells: () => <WellsKey wells={wells} onRetry={onRetry} />,
    land: () => <LandKey tab={tab} whole={whole} />,
    access: () => <AccessKey tab={tab} wells={wells} onRetry={onRetry} />,
  };
  return (
    <section className="map-key" aria-label="Map key">
      {(picture === 'zone' || picture === 'rock') && (
        <div className="switcher" role="group" aria-label="What the map shows">
          {MODES.map(([mode, name]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={tab.mode === mode}
              onClick={() => {
                tab.setMode(mode);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            onOpen(!open);
          }}
        >
          {TITLES[picture]}
          <Fold open={open} />
        </button>
      </h2>
      {open && inside[picture]()}
    </section>
  );
}

/** Under the Overview's map (F-558): a row for what is drawn, and what is missing from it said. */
export function UnderKey({
  tab,
  wells,
  onRetry,
}: {
  tab: TabView;
  wells: WellsState;
  onRetry: () => void;
}) {
  const { closed } = tab;
  const has = (type: string | null) =>
    wells.phase === 'ready' && wells.wells.some((w) => w.type === type);
  const partly = closed !== null && !closed.whole;
  return (
    <section className="under-key" aria-label="Map key">
      <ul>
        {has('oil') && <KeyRow colour={AROUND_COLOURS.oil} name="Oil well" />}
        {has('gas') && <KeyRow colour={AROUND_COLOURS.gas} name="Gas well" />}
        {has(null) && <KeyRow colour={AROUND_COLOURS.other} name="Other well" />}
        {(closed?.shape.length ?? 0) > 0 && (
          <KeyRow mark="map-key-closed" name="No surface access" />
        )}
        {wells.phase === 'ready' && wells.wells.length > 0 && (
          <li>
            <Info label="About this map">
              Producing wells within 10 km, as of {datesOf(wells)}. The dot is the wellhead, the
              line is where it runs.
            </Info>
          </li>
        )}
      </ul>
      {wells.phase === 'loading' && <p>The wells are loading…</p>}
      {wells.phase === 'failed' && (
        <p role="alert">
          The wells could not be loaded.{' '}
          <button type="button" className="link" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      {wells.phase === 'ready' && wells.answer.truncated && <p>Not every well is drawn.</p>}
      {partly && (
        <p>
          {closed.shape.length > 0 ? 'More' : 'Some'} of the parcel has no surface access: the
          notice does not outline it.
        </p>
      )}
    </section>
  );
}

/** The key's width and the space beside it: what of the map it lies over. */
export const KEY_WIDE = 208;
/** On a phone it would cover the map: it starts folded there. */
export const useKeyOpen = () => useState(() => window.innerWidth > 700);
