import { useEffect, useRef, useState, type RefObject } from 'react';

import { Icon, PATHS } from '../frame/icons';
import { GridSetting, type GridSettingProps } from '../grid/GridSetting';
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
 * The map tools at the bottom (F7), as the board draws them. Select is the tool in force; the Table
 * button opens and closes the table (F-456-7); the other tools and Add a layer are not built yet and
 * say so. Map settings (F-468, the map type of F5 renamed) opens Light and Satellite and, under them,
 * the Township grid's switch.
 *
 * Map settings and the keyboard (F-468-D1-02): opening it moves the focus to the base map chosen, so
 * forward Tab reaches Light, Satellite, then the grid's switch; choosing a base map closes it, and so
 * does Escape inside it, the focus back on Map settings. It is not modal; the grid's switch leaves it
 * open.
 */
export function MapToolbar({
  kind,
  onKind,
  grid,
  tableOpen,
  tableButton,
  onTable,
  onNotBuilt,
  onAddLayer,
}: {
  /** Opens "Add a layer" beside the layers column (F-481-1; the board). */
  onAddLayer?: (() => void) | undefined;
  kind: BaseMapKind;
  onKind: (kind: BaseMapKind) => void;
  grid: GridSettingProps;
  tableOpen: boolean;
  tableButton: RefObject<HTMLButtonElement | null>;
  onTable: () => void;
  onNotBuilt: (what: string) => void;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const chosen = useRef<HTMLButtonElement>(null);
  // Opened: the focus goes into it, on the base map chosen.
  const [focusIn, setFocusIn] = useState(0);
  useEffect(() => {
    if (focusIn > 0) chosen.current?.focus();
  }, [focusIn]);
  const closeSettings = () => {
    setSettingsOpen(false);
    settingsButton.current?.focus();
  };
  return (
    <div className="toolbar">
      {settingsOpen && (
        <div
          id="map-settings"
          className="glass map-settings"
          role="group"
          aria-label="Map settings"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              closeSettings();
            }
          }}
        >
          <div className="map-types">
            {KINDS.map((choice) => (
              <button
                key={choice.kind}
                ref={kind === choice.kind ? chosen : undefined}
                type="button"
                className="map-type"
                aria-pressed={kind === choice.kind}
                onClick={() => {
                  onKind(choice.kind);
                  closeSettings();
                }}
              >
                <span className={`thumb thumb-${choice.kind}`} />
                <span>{choice.name}</span>
              </button>
            ))}
          </div>
          <span className="map-settings-divider" aria-hidden="true" />
          <GridSetting {...grid} />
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
            if (onAddLayer) onAddLayer();
            else onNotBuilt('Layers are not built yet.');
          }}
        >
          <Icon d={PATHS.addLayer} />
        </button>
        <button
          ref={settingsButton}
          type="button"
          className="ib"
          aria-label="Map settings"
          title="Map settings"
          aria-expanded={settingsOpen}
          aria-controls={settingsOpen ? 'map-settings' : undefined}
          onClick={() => {
            if (settingsOpen) {
              setSettingsOpen(false);
            } else {
              setSettingsOpen(true);
              setFocusIn((n) => n + 1);
            }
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
