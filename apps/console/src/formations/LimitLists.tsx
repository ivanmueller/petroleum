// Under a formation that is on: its own tick to limit the wells to it (F-484, off at first, so the
// formation is drawn and the wells outside it stay), and, always (F-487), the zones and pools to
// refine within it (F-475-5b); ticking one switches the limit on: a title, "Show all" while any is ticked, one checkbox each with
// the wells in view it holds.
// A zone has a count and a place, never a name (G8), so it is "Zone 1, 2 …". Nothing here asks for
// anything.

import { useRef, type ReactNode } from 'react';

import { count } from '../wells/format';
import type { FormationItem } from './useFormations';
import type { FormationTicks } from './limit';
import type { PoolOption } from './ticks';

function Head({
  title,
  note,
  any,
  onAll,
}: {
  title: string;
  note: string;
  any: boolean;
  onAll: () => void;
}) {
  return (
    <div className="tick-head">
      <span className="fly-switch-text">
        <span className="small">{title}</span>
        <span className="small quiet">{note}</span>
      </span>
      {any && (
        <button type="button" className="fly-text-button" onClick={onAll}>
          Show all
        </button>
      )}
    </div>
  );
}

function Tick({
  checked,
  label,
  wells,
  onChange,
}: {
  checked: boolean;
  label: string;
  wells: ReactNode;
  onChange: () => void;
}) {
  return (
    <label className="tick">
      <input type="checkbox" checked={checked} aria-label={label} onChange={onChange} />
      <span />
      <span>{label}</span>
      <span className="num quiet">{wells}</span>
    </label>
  );
}

const toggle = <T,>(list: readonly T[], n: T): T[] =>
  list.includes(n) ? list.filter((v) => v !== n) : [...list, n];

export function LimitLists({
  name,
  item,
  ticks,
  zoneCounts,
  pools,
  onTicks,
}: {
  name: string;
  item: FormationItem | undefined;
  ticks: FormationTicks;
  /** The wells in view in each zone, or null before the wells have loaded. */
  zoneCounts: readonly number[] | null;
  pools: readonly PoolOption[] | null;
  onTicks: (change: Partial<FormationTicks>) => void;
}) {
  // "Show all" unmounts the button that was focused: the group takes the focus, so the editor still
  // hears Escape (F-475-5b-R1-02).
  const group = useRef<HTMLDivElement>(null);
  const zones = item?.phase === 'ready' ? item.answer.zones : null;
  const nothing =
    item?.phase === 'failed'
      ? 'Could not be loaded'
      : item?.phase === 'ready'
        ? zones === null
          ? 'No zones available'
          : zones.length === 0
            ? 'No zones found'
            : null
        : 'Loading zones…';
  return (
    <div
      ref={group}
      tabIndex={-1}
      className="formation-limit"
      role="group"
      aria-label={`Wells of ${name}`}
    >
      <Tick
        checked={ticks.only}
        label={`Limit the wells to ${name}`}
        wells=""
        onChange={() => {
          onTicks({ only: !ticks.only });
        }}
      />
      <Head
        title="Zones"
        note="Where its drilled wells cluster"
        any={ticks.zones.length > 0}
        onAll={() => {
          group.current?.focus();
          onTicks({ zones: [] });
        }}
      />
      {nothing !== null && <p className="small quiet">{nothing}</p>}
      {zones?.length ? (
        <fieldset className="tick-list">
          <legend className="visually-hidden">{`Zones of ${name}`}</legend>
          {zones.map((_, i) => (
            <Tick
              key={i}
              checked={ticks.zones.includes(i)}
              label={`Zone ${String(i + 1)}`}
              wells={zoneCounts ? `${count(zoneCounts[i] ?? 0)} wells` : ''}
              onChange={() => {
                // Ticking a zone switches the limit on by itself; unticking leaves it (F-487).
                onTicks({
                  zones: toggle(ticks.zones, i),
                  ...(ticks.zones.includes(i) ? {} : { only: true }),
                });
              }}
            />
          ))}
        </fieldset>
      ) : null}
      {ticks.zones.length > 0 && zones !== null && ticks.zones.some((n) => n >= zones.length) && (
        <p className="small quiet">
          A zone ticked is no longer in the list; no well is shown for it.
        </p>
      )}
      <Head
        title="Pools"
        note="A pool is a field’s producing layer"
        any={ticks.pools.length > 0}
        onAll={() => {
          group.current?.focus();
          onTicks({ pools: [] });
        }}
      />
      {/* Only once the outline is held: before that, or if it failed, the line above says so. */}
      {item?.phase === 'ready' && pools === null && (
        <p className="small quiet">Pools show once the wells in view have loaded.</p>
      )}
      {item?.phase === 'ready' && pools?.length === 0 && (
        <p className="small quiet">No pool among the wells in view.</p>
      )}
      {pools?.length ? (
        <fieldset className="tick-list">
          <legend className="visually-hidden">{`Pools of ${name}`}</legend>
          {pools.map((p) => (
            <Tick
              key={p.key}
              checked={ticks.pools.includes(p.key)}
              label={p.name}
              wells={item?.phase === 'ready' ? `${count(p.wells)} wells` : ''}
              onChange={() => {
                // Ticking a pool switches the limit on by itself; unticking leaves it (F-487).
                onTicks({
                  pools: toggle(ticks.pools, p.key),
                  ...(ticks.pools.includes(p.key) ? {} : { only: true }),
                });
              }}
            />
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
