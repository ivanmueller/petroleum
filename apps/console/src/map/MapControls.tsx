import { useState } from 'react';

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
 * tool in force; the other tools, Add a layer and the table are built with the layers (F-456-5,
 * F-456-6) and until then say so.
 */
export function MapToolbar({
  kind,
  onKind,
  onNotBuilt,
}: {
  kind: BaseMapKind;
  onKind: (kind: BaseMapKind) => void;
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
          type="button"
          className="ib"
          aria-label="Table"
          title="Table"
          aria-pressed={false}
          onClick={() => {
            onNotBuilt('The table is not built yet.');
          }}
        >
          <Icon d={PATHS.table} />
        </button>
      </div>
    </div>
  );
}

/**
 * Zoom and "Show where I am" at the bottom right (F6). The device's position is asked only when the
 * button is pressed, used only to move the map, and sent nowhere by the console.
 */
export function ZoomControls({
  map,
  onNote,
}: {
  map: MapHandle | null;
  onNote: (text: string) => void;
}) {
  const locate = () => {
    if (!map) return;
    if (!('geolocation' in navigator)) {
      onNote('This browser cannot tell where you are.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        map.flyTo(position.coords.longitude, position.coords.latitude);
      },
      () => {
        onNote('Your location could not be found.');
      },
      { maximumAge: 60_000, timeout: 15_000 },
    );
  };
  return (
    <div className="ctl glass">
      <button
        type="button"
        className="ib"
        aria-label="Show where I am"
        disabled={!map}
        onClick={locate}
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
