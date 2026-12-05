import { useEffect, useRef, useState } from 'react';
import type { Map as MapboxMap } from 'mapbox-gl';

import { MAP_STYLES, OPENING_VIEW, paintLight, type BaseMapKind } from './baseMap';

/** What the workspace's controls may do to the map. */
export interface MapHandle {
  zoomIn(): void;
  zoomOut(): void;
  flyTo(lon: number, lat: number): void;
}

/**
 * The one map component. Loads Mapbox only when there is a token, so without one (CI's checks,
 * this repository's tests) nothing is fetched from Mapbox and the map says why it is missing.
 */
export function BaseMap({
  token,
  kind,
  onReady,
}: {
  token: string | null;
  kind: BaseMapKind;
  onReady: (handle: MapHandle | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapboxMap | null>(null);
  const [failed, setFailed] = useState(false);
  /** The map type on show, which the style's load reads to know whether to paint the Light map. */
  const shown = useRef(kind);

  useEffect(() => {
    if (!token || !box.current) return;
    const container = box.current;
    let gone = false;
    void Promise.all([import('mapbox-gl'), import('mapbox-gl/dist/mapbox-gl.css')])
      .then(([{ default: mapboxgl }]) => {
        if (gone) return;
        const m = new mapboxgl.Map({
          container,
          accessToken: token,
          style: MAP_STYLES[shown.current],
          center: OPENING_VIEW.center,
          zoom: OPENING_VIEW.zoom,
          attributionControl: false,
        });
        m.addControl(new mapboxgl.AttributionControl({ compact: false }), 'bottom-left');
        m.addControl(new mapboxgl.ScaleControl({ unit: 'metric' }), 'bottom-left');
        m.on('style.load', () => {
          if (shown.current === 'light') paintLight(m);
        });
        // A tile that fails is Mapbox's to retry; nothing of it is shown as data.
        m.on('error', () => undefined);
        map.current = m;
        onReady({
          zoomIn: () => m.zoomIn(),
          zoomOut: () => m.zoomOut(),
          flyTo: (lon, lat) => m.flyTo({ center: [lon, lat], zoom: Math.max(m.getZoom(), 11) }),
        });
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
      onReady(null);
      map.current?.remove();
      map.current = null;
    };
  }, [token, onReady]);

  useEffect(() => {
    const changed = shown.current !== kind;
    shown.current = kind;
    if (changed) map.current?.setStyle(MAP_STYLES[kind]);
  }, [kind]);

  if (!token)
    return (
      <div className="map-missing" role="note">
        The map cannot be shown: no map token.
      </div>
    );
  if (failed)
    return (
      <div className="map-missing" role="note">
        The map could not be loaded. Reload the page to try again.
      </div>
    );
  return <div ref={box} className="map" aria-label="Map" role="region" />;
}
