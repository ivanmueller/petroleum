// The Formations layer's row in Layers and its group in the Legend (F-475-5a), as the board draws
// them: a swatch in the Duvernay's colour for the layer, the name, the date line, the switch and More.
// Every outline and zone of the made-up records says it is made up (F-475-5a-D1-04), and each list's
// caveat stays beside its formations: warnings stay with the data they qualify.

import { FORMATION_OUTLINES } from '@grain/domain';

import { LayerMenu } from '../wells/LayerMenu';
import { FORMATION_COLOURS } from '../styles/tokens';
import type { WellRow } from '../wells/answer';
import type { Tone } from './answer';
import type { FormsLimit } from './limit';
import type { FormationsState } from './useFormations';

/** What the workspace hands the Layers panel for the Formations layer. */
export interface FormationsLayer {
  state: FormationsState;
  madeUp: boolean;
  on: boolean;
  onToggle: () => void;
  /** The formations that are on, by key. */
  shown: readonly string[];
  onShown: (next: string[]) => void;
  zones: boolean;
  onZones: (next: boolean) => void;
  onRetry: (key: string) => void;
  /** The base map's kind: the swatches use the palette the map draws with (F-475-5a-R1-01). */
  tone: Tone;
  /** The pools and zones ticked under each formation, and their change (F-475-5b). */
  limit: FormsLimit;
  onLimit: (next: FormsLimit) => void;
  /** The wells in view (counts and the pools offered are of these), or null before they load. */
  wells: readonly WellRow[] | null;
}

/** The two lists, by where the outlines come from, with the Survey's caveat for each. */
export const FORMATION_GROUPS = [
  {
    source: 'shale-report',
    title: 'Shale plays',
    note: 'The areas the Alberta Geological Survey evaluated for its 2012 shale report, not each formation’s full extent.',
  },
  {
    source: 'model',
    title: 'Other formations',
    note: 'Where each unit of the Survey’s 3D model of Alberta is present. Some units join formations; the one asked for is in brackets.',
  },
] as const;

export const FORMATION_NAMES: ReadonlyMap<string, string> = new Map(
  FORMATION_OUTLINES.map((f) => [f.key, f.name]),
);

/** A swatch in a formation's own colour on the map's kind (the row's, the legend's, the editor's). */
export function FormationSwatch({ k, tone }: { k: string; tone: Tone }) {
  const c = FORMATION_COLOURS[tone][k] ?? FORMATION_COLOURS[tone].duvernay;
  return (
    <span
      className="formation-swatch"
      style={{ borderColor: c, background: `${c ?? ''}24` }}
      aria-hidden="true"
    />
  );
}

/**
 * The layer's date line. The made-up records say so. The files have no load date: they are kept
 * with the app, and the Survey's caveat stays with them (the report's areas and the model's
 * extents are not each formation's full extent).
 */
export function formationsDate(madeUp: boolean): string {
  return madeUp
    ? 'Outlines and zones made up'
    : 'Outlines kept with the app, not each formation’s full extent';
}

function sub(layer: FormationsLayer): string {
  const { state, on, shown } = layer;
  if (!on) return 'Hidden';
  if (state.phase === 'no-map') return 'Waiting for the map';
  if (shown.length === 0) return 'No formation is switched on';
  if (state.phase !== 'on') return 'Loading';
  const items = shown.map((k) => state.items[k]);
  if (items.some((i) => i === undefined || i.phase === 'loading')) return 'Loading';
  if (items.every((i) => i?.phase === 'failed')) return 'Could not be loaded';
  return formationsDate(layer.madeUp);
}

export function FormationsRow({
  layer,
  opener,
  onEdit,
  onNotBuilt,
}: {
  layer: FormationsLayer;
  opener: React.RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
  onNotBuilt: (text: string) => void;
}) {
  return (
    <div className="layer-row">
      <div className="layer-name">
        <FormationSwatch k="duvernay" tone={layer.tone} />
        <span className="layer-text">
          <span>Formations</span>
          <span className="small quiet num">{sub(layer)}</span>
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={layer.on}
        aria-label="Show Formations"
        className="switch"
        onClick={layer.onToggle}
      >
        <span className="track">
          <span className="knob" />
        </span>
      </button>
      <LayerMenu name="Formations" opener={opener} onEdit={onEdit} onNotBuilt={onNotBuilt} />
    </div>
  );
}

export function FormationsLegend({ layer }: { layer: FormationsLayer }) {
  const { state, shown } = layer;
  if (state.phase === 'off') return null;
  const items = state.phase === 'on' ? state.items : {};
  const sources = new Set(
    FORMATION_OUTLINES.filter((f) => shown.includes(f.key)).map((f) => f.source),
  );
  return (
    <div className="legend-group">
      <h2>Formations</h2>
      <span className="small quiet">{formationsDate(layer.madeUp)}</span>
      {state.phase === 'no-map' && (
        <p className="quiet">The formations are drawn once the map has loaded.</p>
      )}
      {state.phase === 'on' && shown.length === 0 && (
        <p className="quiet">No formation is switched on. Switch one on in Edit the layer.</p>
      )}
      <ul className="legend-rows" aria-label="Formations on the map">
        {shown.map((k) => {
          const item = items[k];
          return (
            <li key={k}>
              <FormationSwatch k={k} tone={layer.tone} />
              <span>
                {FORMATION_NAMES.get(k) ?? k}
                {item?.phase === 'loading' && <span className="small quiet"> Loading…</span>}
                {item?.phase === 'failed' && (
                  <span className="small quiet">
                    {' '}
                    Not loaded.{' '}
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        layer.onRetry(k);
                      }}
                    >
                      Try again
                    </button>
                  </span>
                )}
                {layer.zones && item?.phase === 'ready' && item.answer.zones === null && (
                  <span className="small quiet"> No zones available</span>
                )}
                {layer.zones && item?.phase === 'ready' && item.answer.zones?.length === 0 && (
                  <span className="small quiet"> No zones found</span>
                )}
              </span>
              <span />
            </li>
          );
        })}
      </ul>
      {FORMATION_GROUPS.filter((g) => sources.has(g.source)).map((g) => (
        <p key={g.source} className="small quiet">
          {g.title}: {g.note}
        </p>
      ))}
    </div>
  );
}
