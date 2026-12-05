import { useState, type RefObject } from 'react';

import { Icon, PATHS } from '../frame/icons';
import type { BaseMapKind } from './baseMap';
import type { MapHandle } from './BaseMap';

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

/**
 * Zoom and "Show where I am" at the bottom right (F6). Moving the map to the device's position
 * would have Mapbox send the map around it, which tells Mapbox roughly where the person is; that
 * waits for the owner's word (F-456-4-R1-02), so the button says it is not built yet and the
 * browser is never asked for the position.
 */
export function ZoomControls({
  map,
  onNotBuilt,
}: {
  map: MapHandle | null;
  onNotBuilt: (what: string) => void;
}) {
  return (
    <div className="ctl glass">
      <button
        type="button"
        className="ib"
        aria-label="Show where I am"
        onClick={() => {
          onNotBuilt('Show where I am is not built yet.');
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
