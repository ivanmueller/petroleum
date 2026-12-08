// "Edit the layer" for Formations (F-475-5a; the board's flyout): each formation switched on and off,
// and the Zones switch. The counts and the pool and zone ticks that limit the wells are 5b's.
// Nothing here asks for anything: the layer's hook does.

import { FORMATION_OUTLINES } from '@grain/domain';
import { Fragment, useEffect, useRef, type KeyboardEvent } from 'react';

import { LimitLists } from './LimitLists';
import { withTicks } from './limit';
import { poolOptions, zoneWells } from './ticks';
import {
  FORMATION_GROUPS,
  FormationSwatch,
  formationsDate,
  type FormationsLayer,
} from './LayerParts';
import type { FormationItem } from './useFormations';

const NO_TICKS = { only: false, pools: [], zones: [] } as const;
const NO_ITEMS: Readonly<Record<string, FormationItem>> = {};

export function EditFormations({
  layer,
  onClose,
  attached = false,
}: {
  layer: FormationsLayer;
  onClose: () => void;
  /** Against the column's right edge, as the board draws the editor, while the column is on show (F-505). */
  attached?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  // Shown on the map: its own eye on, and no group hiding it. Hidden, the limit lists are not drawn
  // (nothing loads, and the ticks limit nothing), as with its own eye off (F-495-R2-01).
  const drawn = layer.on && !layer.inHiddenGroup;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };
  const { shown } = layer;
  const items = layer.state.phase === 'on' ? layer.state.items : NO_ITEMS;
  const outlineOf = (key: string) => {
    const item = items[key];
    return item?.phase === 'ready' ? item.answer.outline : null;
  };
  // The lists show whether or not the limit tick is on (F-487), so their counts are always worked out.
  const zoneCountsOf = (key: string): number[] | null => {
    const item = items[key];
    const zones = item?.phase === 'ready' ? item.answer.zones : null;
    return layer.wells && zones ? zoneWells(zones, layer.wells, outlineOf(key)) : null;
  };
  return (
    <section
      className={attached ? 'edit-layer attached' : 'edit-layer glass'}
      aria-labelledby="edit-formations-title"
      onKeyDown={onKeyDown}
    >
      <div className="fly-head">
        <div className="fly-title">
          <span className="small quiet">Edit the layer</span>
          <h2 id="edit-formations-title" ref={heading} tabIndex={-1}>
            Formations
          </h2>
        </div>
        <button type="button" className="ib" aria-label="Close" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="m3 3 8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      <div className="fly-body">
        <div className="fly-setting fly-switch-row">
          <span className="fly-switch-text">
            <span>Zones</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={layer.zones}
            aria-label="Zones"
            className="switch"
            onClick={() => {
              layer.onZones(!layer.zones);
            }}
          >
            <span className="track">
              <span className="knob" />
            </span>
          </button>
        </div>
        {FORMATION_GROUPS.map((g) => (
          <div key={g.source} className="formation-group" role="group" aria-label={g.title}>
            <span className="small quiet">{g.title}</span>
            {FORMATION_OUTLINES.filter((f) => f.source === g.source).map((f) => {
              const on = shown.includes(f.key);
              return (
                <Fragment key={f.key}>
                  <div className="formation-row">
                    <FormationSwatch k={f.key} tone={layer.tone} />
                    <span className="fly-switch-text">
                      <span>{f.name}</span>
                      <span className="small quiet">{f.age}</span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={`Show ${f.name}`}
                      className="switch"
                      onClick={() => {
                        const next = new Set(shown);
                        if (on) next.delete(f.key);
                        else next.add(f.key);
                        // In the catalogue's order, whatever the order they were switched on in.
                        layer.onShown(
                          FORMATION_OUTLINES.filter((o) => next.has(o.key)).map((o) => o.key),
                        );
                      }}
                    >
                      <span className="track">
                        <span className="knob" />
                      </span>
                    </button>
                  </div>
                  {on && drawn && (
                    <LimitLists
                      name={f.name}
                      item={items[f.key]}
                      ticks={layer.limit[f.key] ?? NO_TICKS}
                      zoneCounts={zoneCountsOf(f.key)}
                      pools={
                        layer.poolWells
                          ? poolOptions(
                              layer.poolWells,
                              outlineOf(f.key),
                              (layer.limit[f.key] ?? NO_TICKS).pools,
                            )
                          : null
                      }
                      onTicks={(change) => {
                        layer.onLimit(withTicks(layer.limit, f.key, change));
                      }}
                    />
                  )}
                </Fragment>
              );
            })}
          </div>
        ))}
        {!layer.on && (
          <p className="small quiet">
            Formations is off: the zones and pools ticked are kept, and limit nothing until it is
            switched on.
          </p>
        )}
        {layer.on && !drawn && (
          <p className="small quiet">
            Formations is hidden with its group: the zones and pools ticked are kept, and limit
            nothing until the group is shown.
          </p>
        )}
        <span className="small quiet">{formationsDate(layer.madeUp)}</span>
      </div>
    </section>
  );
}
