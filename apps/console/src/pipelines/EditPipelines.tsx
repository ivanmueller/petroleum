// "Edit the layer" for Pipelines (F-515-2; the board "Pipelines: the old map's look"): Colour by,
// what the lines carry switched on and off, and the filters (status, smallest size, licensee).
// Nothing here asks for anything: the filters apply to the lines loaded for the view, and their
// counts say so, with the notes on what the view's answer left out (F-515-2-D1-01).

import { useEffect, useRef, type KeyboardEvent } from 'react';

import { count } from '../wells/format';
import { LICENSEE_MAX, passesLicensee, passesSize, SIZE_FLOORS, withStatus } from './filters';
import { STATUS_CLASSES, STATUS_LOOK, statusClassOf, type PipelineStatusClass } from './kinds';
import {
  CoverageNotes,
  filteredInView,
  KindSwitches,
  linesInView,
  pipelinesDate,
  StatusSwatch,
  type PipelinesLayer,
} from './LayerParts';

export function EditPipelines({
  layer,
  onClose,
  attached = false,
}: {
  layer: PipelinesLayer;
  onClose: () => void;
  /** Against the column's right edge while the column is on show, as the other editors. */
  attached?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };
  const { state, filters } = layer;
  const drawn = layer.on && layer.inHiddenGroup !== true;
  // Each status's count among the lines in view that pass the other two filters, as the board.
  const inView = drawn ? linesInView(state) : null;
  const statusCounts = new Map<PipelineStatusClass, number>();
  for (const l of inView ?? []) {
    if (!passesSize(l, filters) || !passesLicensee(l, filters)) continue;
    const s = statusClassOf(l.status);
    statusCounts.set(s, (statusCounts.get(s) ?? 0) + 1);
  }
  const date = pipelinesDate(state, layer.madeUp);
  return (
    <section
      className={attached ? 'edit-layer attached' : 'edit-layer glass'}
      aria-labelledby="edit-pipelines-title"
      onKeyDown={onKeyDown}
    >
      <div className="fly-head">
        <div className="fly-title">
          <span className="small quiet">Edit the layer</span>
          <h2 id="edit-pipelines-title" ref={heading} tabIndex={-1}>
            Pipelines
          </h2>
        </div>
        <button type="button" className="ib" aria-label="Close" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="m3 3 8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      <div className="fly-body">
        <h3 className="fly-section">Lines</h3>
        <label className="pipes-setting">
          <span className="quiet">Colour by</span>
          <select
            value={layer.colourBy}
            onChange={(e) => {
              layer.onColourBy(e.target.value === 'one' ? 'one' : 'carries');
            }}
          >
            <option value="carries">What it carries</option>
            <option value="one">One colour</option>
          </select>
        </label>
        <p className="small quiet">
          Wider for a larger pipe; the thinnest for a pipe under 114.3 mm or one whose size is not
          given.
        </p>
        <h3 className="fly-section">What it carries</h3>
        <KindSwitches
          lines={drawn ? filteredInView(state, filters) : null}
          hidden={layer.hiddenKinds}
          onHidden={layer.onHiddenKinds}
          label="What the pipelines carry, in the editor"
          colourBy={layer.colourBy}
        />
        <h3 className="fly-section">Filters</h3>
        <fieldset className="pipes-statuses">
          <legend className="small quiet">Status</legend>
          {STATUS_CLASSES.map((s) => {
            const on = filters.statuses.includes(s);
            return (
              <label key={s} className="fly-check">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    layer.onFilters({ ...filters, statuses: withStatus(filters.statuses, s, !on) });
                  }}
                />
                <StatusSwatch status={s} />
                <span>{STATUS_LOOK[s].name}</span>
                <span className="num quiet">{inView ? count(statusCounts.get(s) ?? 0) : ''}</span>
              </label>
            );
          })}
        </fieldset>
        <label className="pipes-setting">
          <span className="quiet">Smallest size</span>
          <select
            value={String(filters.minSize)}
            onChange={(e) => {
              const floor = SIZE_FLOORS.find((f) => String(f.mm) === e.target.value);
              layer.onFilters({ ...filters, minSize: floor?.mm ?? 0 });
            }}
          >
            {SIZE_FLOORS.map((f) => (
              <option key={f.mm} value={String(f.mm)}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <p className="small quiet">
          {filters.minSize === 0
            ? 'Every size, those whose size is not given included.'
            : 'A pipeline whose size is not given is left out.'}
        </p>
        <label className="pipes-setting">
          <span className="quiet">Licensee</span>
          <input
            type="search"
            placeholder="Search a licensee"
            maxLength={LICENSEE_MAX}
            value={filters.licensee}
            onChange={(e) => {
              layer.onFilters({ ...filters, licensee: e.target.value.slice(0, LICENSEE_MAX) });
            }}
          />
        </label>
        {inView && (
          <p className="small quiet">The counts are of the pipelines loaded for this view.</p>
        )}
        {drawn && <CoverageNotes state={state} />}
        {!layer.on && (
          <p className="small quiet">
            Pipelines is off: these settings are kept, and apply once it is switched on.
          </p>
        )}
        {layer.on && !drawn && (
          <p className="small quiet">
            Pipelines is hidden with its group: these settings are kept, and apply once the group is
            shown.
          </p>
        )}
        {date && <span className="small quiet">{date}</span>}
      </div>
    </section>
  );
}
