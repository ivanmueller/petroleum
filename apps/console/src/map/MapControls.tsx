import { useEffect, useRef, useState, type RefObject } from 'react';

import { Icon, PATHS } from '../frame/icons';
import type { BaseMapKind } from './baseMap';
import type { MapHandle } from './BaseMap';
import { askWhereIAm, type WhereIAm } from './whereIAm';

const TOOLS = [
  { key: 'select', name: 'Select', icon: PATHS.select },
  { key: 'area', name: 'Draw an area', icon: PATHS.area },
  { key: 'measure', name: 'Measure a distance', icon: PATHS.measure },
  { key: 'figures', name: 'Figures and charts', icon: PATHS.figures },
] as const;

const KINDS: { kind: BaseMapKind; name: string }[] = [
  { kind: 'light', name: 'Light' },
  { kind: 'satellite', name: 'Satellite' },
];

/**
 * The map tools at the bottom (F7, the map type of F5), as the board draws them. Select is the
 * tool in force; the Table button opens and closes the table (F-456-7); the other tools and Add a
 * layer are not built yet and say so.
 */
export function MapToolbar({
  kind,
  onKind,
  tableOpen,
  tableButton,
  onTable,
  onNotBuilt,
}: {
  kind: BaseMapKind;
  onKind: (kind: BaseMapKind) => void;
  tableOpen: boolean;
  tableButton: RefObject<HTMLButtonElement | null>;
  onTable: () => void;
  onNotBuilt: (what: string) => void;
}) {
  const [typesOpen, setTypesOpen] = useState(false);
  return (
    <div className="toolbar">
      {typesOpen && (
        <div className="glass map-types" role="group" aria-label="Map type">
          {KINDS.map((choice) => (
            <button
              key={choice.kind}
              type="button"
              className="map-type"
              aria-pressed={kind === choice.kind}
              onClick={() => {
                onKind(choice.kind);
                setTypesOpen(false);
              }}
            >
              <span className={`thumb thumb-${choice.kind}`} />
              <span>{choice.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="glass tools" role="toolbar" aria-label="Map tools">
        {TOOLS.map((tool) => (
          <button
            key={tool.key}
            type="button"
            className="ib"
            aria-label={tool.name}
            title={tool.name}
            aria-pressed={tool.key === 'select'}
            onClick={() => {
              if (tool.key !== 'select') onNotBuilt(`${tool.name} is not built yet.`);
            }}
          >
            <Icon d={tool.icon} />
          </button>
        ))}
        <span className="sep" aria-hidden="true" />
        <button
          type="button"
          className="ib"
          aria-label="Add a layer"
          title="Add a layer"
          onClick={() => {
            onNotBuilt('Layers are not built yet.');
          }}
        >
          <Icon d={PATHS.addLayer} />
        </button>
        <button
          type="button"
          className="ib"
          aria-label="Map type"
          title="Map type"
          aria-expanded={typesOpen}
          onClick={() => {
            setTypesOpen((o) => !o);
          }}
        >
          <Icon d={PATHS.mapType} />
        </button>
        <span className="sep" aria-hidden="true" />
        <button
          ref={tableButton}
          type="button"
          className="ib"
          aria-label="Table"
          title="Table"
          aria-pressed={tableOpen}
          onClick={onTable}
        >
          <Icon d={PATHS.table} />
        </button>
      </div>
    </div>
  );
}

/** Whether the page was served securely; a browser that does not say is taken at its word. */
function secureContext(): boolean {
  if (typeof window === 'undefined') return false;
  const secure: unknown = window.isSecureContext;
  return secure !== false;
}

/**
 * Zoom and "Show where I am" at the bottom right (F6). Show where I am asks the browser for the
 * position once per click, only while the map is ready, and hands the answer to the workspace,
 * which moves the map (F-456-13). While the browser has not answered, another click asks nothing.
 * An answer after the controls are gone (sign-out) is dropped.
 */
export function ZoomControls({
  map,
  onWhereIAm,
}: {
  map: MapHandle | null;
  onWhereIAm: (answer: WhereIAm) => void;
}) {
  const [asking, setAsking] = useState(false);
  const alive = useRef(true);
  const latest = useRef(onWhereIAm);
  useEffect(() => {
    latest.current = onWhereIAm;
  }, [onWhereIAm]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (
    <div className="ctl glass">
      <button
        type="button"
        className="ib"
        aria-label="Show where I am"
        aria-busy={asking}
        disabled={!map}
        onClick={() => {
          if (asking) return;
          setAsking(true);
          askWhereIAm(
            typeof navigator === 'undefined' ? undefined : navigator.geolocation,
            secureContext(),
            (answer) => {
              if (!alive.current) return;
              setAsking(false);
              latest.current(answer);
            },
          );
        }}
      >
        <Icon d={PATHS.locate} />
      </button>
      <button
        type="button"
        className="ib"
        aria-label="Zoom out"
        disabled={!map}
        onClick={() => map?.zoomOut()}
      >
        <Icon d={PATHS.zoomOut} />
      </button>
      <button
        type="button"
        className="ib"
        aria-label="Zoom in"
        disabled={!map}
        onClick={() => map?.zoomIn()}
      >
        <Icon d={PATHS.zoomIn} />
      </button>
    </div>
  );
}
