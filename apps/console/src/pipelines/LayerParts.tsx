// The Pipelines layer's row in Layers and its group in the Legend (F12; F-456-10; F-515, the board
// "Pipelines: the old map's look"): the row folds open to what the lines carry, each kind switched
// on and off with its count of the lines loaded for the view; the Legend gives the kinds shown with
// their counts, the statuses' key, the date of the load (the publisher's file and the load, named
// apart), and says when the zoom sends only the larger or longer lines.

import { useState } from 'react';

import { day, dayOf } from '../wells/format';
import { LayerName } from '../layers/LayerName';
import { LayerEye } from '../wells/LayerEye';
import { LayerMenu } from '../wells/LayerMenu';
import { PIPELINE_COLOUR, PIPELINE_KIND_COLOURS } from '../styles/tokens';
import { SymbolBox } from '../wells/SymbolSwitches';
import { count } from '../wells/format';
import type { PipelineLoad } from './answer';
import { passes, type PipelineColourBy, type PipelineFilters } from './filters';
import {
  kindOf,
  PIPELINE_KINDS,
  sizeText,
  STATUS_CLASSES,
  STATUS_LOOK,
  statusClassOf,
  type PipelineKind,
  type PipelineStatusClass,
} from './kinds';
import { lineInBox, type PipelineLine } from './lines';
import type { PipelinesState } from './usePipelines';

/** What the workspace hands the Layers panel for the Pipelines layer. */
export interface PipelinesLayer {
  /** Its group's eye hides it, its own eye apart (F-495). */
  inHiddenGroup?: boolean;
  state: PipelinesState;
  madeUp: boolean;
  on: boolean;
  onToggle: () => void;
  onRetry: () => void;
  /** What the lines carry, switched off (F-515). */
  hiddenKinds: readonly PipelineKind[];
  onHiddenKinds: (next: readonly PipelineKind[]) => void;
  /** The filters and the colouring, from the layer's editor (F-515-2). */
  filters: PipelineFilters;
  onFilters: (next: PipelineFilters) => void;
  colourBy: PipelineColourBy;
  onColourBy: (next: PipelineColourBy) => void;
}

/** A picked segment's facts, from the line the view holds: what is not given is said so (F-515). */
export function segmentRows(line: PipelineLine): [string, string][] {
  const who = line.licensee?.name ?? line.licensee?.code ?? null;
  return [
    ['Status', statusText(line.status)],
    [
      'Carries',
      line.substance === null || line.substance.trim() === '' ? 'Not stated' : line.substance,
    ],
    ['Size', sizeText(line.diameterMm)],
    ['Licensee', who ?? 'Licensee not given'],
  ];
}

/**
 * A status as the panel gives it: one of the five as the file words it; else "Status not given",
 * the legend's class, with the file's own word after it when it gives one (F-515-1-R1-01).
 */
export function statusText(status: string | null): string {
  if (statusClassOf(status) !== 'unknown') return status ?? '';
  const word = status?.trim() ?? '';
  return word === '' ? 'Status not given' : `Status not given (the file says “${word}”)`;
}

/** The lines of a ready view that lie in it, as the legend and the column count them. */
export function linesInView(state: PipelinesState): PipelineLine[] | null {
  if (state.phase !== 'ready' || state.load === null) return null;
  return state.lines.filter((l) => lineInBox(l, state.view));
}

/**
 * The lines of a ready view that lie in it and pass the filters (F-515-2): what the column, the
 * editor and the legend count, among the lines loaded for the view only.
 */
export function filteredInView(
  state: PipelinesState,
  filters: PipelineFilters,
): PipelineLine[] | null {
  return linesInView(state)?.filter((l) => passes(l, filters)) ?? null;
}

/**
 * What the counts leave out, said beside them (F-515-2-D1-01): far out only the larger or longer
 * lines are sent, and a square may be cut short.
 */
export function CoverageNotes({ state }: { state: PipelinesState }) {
  if (state.phase !== 'ready' || state.load === null) return null;
  return (
    <>
      {(state.level === 'far' || state.level === 'mid') && (
        <p className="small quiet">Zoomed out, only the larger or longer lines are drawn.</p>
      )}
      {state.truncated && <p className="small">Not every pipeline in view is shown.</p>}
    </>
  );
}

/** Each kind's count among these lines. */
export function kindCounts(lines: readonly PipelineLine[]): Map<PipelineKind, number> {
  const counts = new Map<PipelineKind, number>();
  for (const l of lines) {
    const k = kindOf(l.substance);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/** A load's date line: the publisher's file and the load, named apart. */
export function loadDate(load: PipelineLoad, madeUp: boolean): string {
  const { fileDate, loadedAt } = load;
  const loaded = `loaded ${dayOf(loadedAt)}`;
  const line = fileDate ? `File of ${day(fileDate)}, ${loaded}` : `Loaded ${dayOf(loadedAt)}`;
  return madeUp ? `${line} (made up)` : line;
}

/** The layer's date line, from its load; null when there is no answer to date it. */
export function pipelinesDate(state: PipelinesState, madeUp: boolean): string | null {
  if (state.phase !== 'ready') return null;
  if (state.load === null) return 'No pipeline was loaded';
  return loadDate(state.load, madeUp);
}

function waiting(state: PipelinesState): string | null {
  switch (state.phase) {
    case 'no-map':
      return 'The pipelines are drawn once the map has loaded.';
    case 'loading':
      return 'Loading the pipelines in view…';
    case 'no-view':
      return 'No pipelines can be asked for in this view.';
    case 'too-wide':
      return 'This view is too wide for the pipelines. Zoom in to see them.';
    default:
      return null;
  }
}

/** The row's line: three of the kinds' colours (tokens). */
function LineSwatch() {
  return <span className="pipeline-swatch kinds" aria-hidden="true" />;
}

/** A kind's line, in its colour, or the layer's one colour when all are drawn in it (F-515-2). */
export function KindSwatch({ kind, colourBy }: { kind: PipelineKind; colourBy: PipelineColourBy }) {
  return (
    <span
      className="pipeline-swatch"
      aria-hidden="true"
      style={{ background: colourBy === 'one' ? PIPELINE_COLOUR : PIPELINE_KIND_COLOURS[kind] }}
    />
  );
}

/** A status's line in the legend: solid, dashed or dotted, at its strength. */
export function StatusSwatch({ status }: { status: PipelineStatusClass }) {
  const look = STATUS_LOOK[status];
  const dash = look.dash === 'dashed' ? '4 3' : look.dash === 'dotted' ? '0.1 3' : undefined;
  return (
    <svg className="pipeline-status" width="16" height="4" viewBox="0 0 16 4" aria-hidden="true">
      <path
        d="M1 2H15"
        stroke="currentColor"
        strokeWidth="2"
        strokeOpacity={look.strength}
        strokeDasharray={dash}
        strokeLinecap={look.dash === 'dashed' ? 'butt' : 'round'}
      />
    </svg>
  );
}

/**
 * The kinds' switches (the console's switch rows, as the wells' symbols have them, F-512): Toggle
 * all, then each kind with its tick, its line and its count of the lines loaded for the view that
 * pass the filters.
 */
export function KindSwitches({
  lines,
  hidden,
  onHidden,
  label,
  colourBy,
}: {
  /** The lines counted; null while there are none to count. */
  lines: readonly PipelineLine[] | null;
  hidden: readonly PipelineKind[];
  onHidden: (next: readonly PipelineKind[]) => void;
  label: string;
  colourBy: PipelineColourBy;
}) {
  const counts = lines ? kindCounts(lines) : null;
  const n = (k: number) => (counts ? count(k) : '');
  const off = new Set(hidden);
  const shown = PIPELINE_KINDS.reduce(
    (t, k) => t + (off.has(k.key) ? 0 : (counts?.get(k.key) ?? 0)),
    0,
  );
  const allOn = off.size === 0;
  const allOff = PIPELINE_KINDS.every((k) => off.has(k.key));
  return (
    <div className="symbol-rows in-tree kinds" role="group" aria-label={label}>
      <button
        type="button"
        className="symbol-row symbol-all"
        aria-pressed={allOn ? 'true' : allOff ? 'false' : 'mixed'}
        onClick={() => {
          onHidden(allOn ? PIPELINE_KINDS.map((k) => k.key) : []);
        }}
      >
        <SymbolBox on={allOn} some={!allOn && !allOff} />
        <span>Toggle all</span>
        <span className="num quiet">{n(shown)}</span>
      </button>
      {PIPELINE_KINDS.map((k) => {
        const on = !off.has(k.key);
        return (
          <button
            key={k.key}
            type="button"
            className={on ? 'symbol-row' : 'symbol-row off'}
            aria-pressed={on}
            onClick={() => {
              // Kept in the column's order, so two ways to the same set are the same setting.
              const next = on
                ? PIPELINE_KINDS.map((x) => x.key).filter((x) => x === k.key || off.has(x))
                : hidden.filter((h) => h !== k.key);
              onHidden(next);
            }}
          >
            <SymbolBox on={on} some={false} />
            <KindSwatch kind={k.key} colourBy={colourBy} />
            <span>{k.name}</span>
            <span className="num quiet">{on ? n(counts?.get(k.key) ?? 0) : 'Off'}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PipelinesRow({
  layer,
  opener,
  onEdit,
  onNotBuilt,
}: {
  layer: PipelinesLayer;
  /** More for Pipelines: the editor gives the focus back to it (F-515-2). */
  opener: React.RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
  onNotBuilt: (text: string) => void;
}) {
  const [unfolded, setUnfolded] = useState(false);
  const { state, on } = layer;
  return (
    <>
      <div className="layer-row has-fold">
        <button
          type="button"
          className="ib ib-small tree-fold"
          aria-expanded={unfolded}
          aria-label={unfolded ? 'Fold Pipelines' : 'Unfold Pipelines'}
          onClick={() => {
            setUnfolded((u) => !u);
          }}
        >
          <svg
            className={unfolded ? 'tree-chevron open' : 'tree-chevron'}
            width="9"
            height="9"
            viewBox="0 0 10 10"
            fill="currentColor"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M3 1.5 7.5 5 3 8.5z" />
          </svg>
        </button>
        <LayerName
          path={['pipes']}
          swatch={<LineSwatch />}
          name="Pipelines"
          failed={on && state.phase === 'failed'}
          groupHidden={on && layer.inHiddenGroup === true}
        />
        <LayerMenu name="Pipelines" opener={opener} onEdit={onEdit} onNotBuilt={onNotBuilt} />
        <LayerEye name="Pipelines" on={on} onToggle={layer.onToggle} />
      </div>
      {unfolded && (
        <div className="parts-tree" role="group" aria-label="Parts of Pipelines">
          <span className="small quiet tree-caption">What it carries</span>
          <KindSwitches
            lines={filteredInView(state, layer.filters)}
            hidden={layer.hiddenKinds}
            onHidden={layer.onHiddenKinds}
            label="What the pipelines carry, in the column"
            colourBy={layer.colourBy}
          />
        </div>
      )}
    </>
  );
}

export function PipelinesLegend({ layer }: { layer: PipelinesLayer }) {
  const { state } = layer;
  if (state.phase === 'off') return null;
  const note = waiting(state);
  const date = pipelinesDate(state, layer.madeUp);
  return (
    <div className="legend-group">
      <h2>Pipelines</h2>
      {date && <span className="small quiet">{date}</span>}
      {note && <p className="quiet">{note}</p>}
      {state.phase === 'failed' && (
        <p className="quiet">
          The pipelines could not be loaded.{' '}
          <button type="button" className="link" onClick={layer.onRetry}>
            Try again
          </button>
        </p>
      )}
      {state.phase === 'ready' && state.load !== null && (
        <PipelinesKey
          lines={filteredInView(state, layer.filters) ?? []}
          hidden={layer.hiddenKinds}
          colourBy={layer.colourBy}
        />
      )}
      <CoverageNotes state={state} />
    </div>
  );
}

/** The legend's kinds shown, with their counts, and the key of the statuses among them. */
function PipelinesKey({
  lines,
  hidden,
  colourBy,
}: {
  lines: readonly PipelineLine[];
  hidden: readonly PipelineKind[];
  colourBy: PipelineColourBy;
}) {
  const off = new Set(hidden);
  const shown = lines.filter((l) => !off.has(kindOf(l.substance)));
  const counts = kindCounts(shown);
  const kinds = PIPELINE_KINDS.filter((k) => (counts.get(k.key) ?? 0) > 0);
  const present = new Set(shown.map((l) => statusClassOf(l.status)));
  const statuses = STATUS_CLASSES.filter((s) => present.has(s));
  if (kinds.length === 0)
    return (
      <p className="quiet">
        No pipeline loaded for this view matches the filters and the kinds switched on.
      </p>
    );
  return (
    <>
      <span className="small quiet">In view</span>
      <ul className="legend-rows" aria-label="What the pipelines carry">
        {kinds.map((k) => (
          <li key={k.key}>
            <KindSwatch kind={k.key} colourBy={colourBy} />
            <span>{k.name}</span>
            <span className="num">{count(counts.get(k.key) ?? 0)}</span>
          </li>
        ))}
      </ul>
      <ul className="legend-rows" aria-label="The pipelines’ statuses">
        {statuses.map((s) => (
          <li key={s}>
            <StatusSwatch status={s} />
            <span>{STATUS_LOOK[s].name}</span>
            <span />
          </li>
        ))}
      </ul>
    </>
  );
}
