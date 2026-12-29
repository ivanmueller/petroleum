import { describe, expect, it, vi } from 'vitest';

import { JAN_13, madeUpParcel } from '../test/landSales';
import type { WellsMap } from '../wells/mapLayer';
import { PARCEL_DOTS, PARCEL_SHAPES, drawParcels, parcelFeatures } from './parcelLayer';

const drawn = [1, 2].map((id) => ({
  parcel: madeUpParcel(id, JAN_13, 'PLAINS', '1'),
  colour: '#123456',
}));

describe('the parcels on the map', () => {
  it('each a shape and a dot at its middle, the picked one marked', () => {
    const { shapes, dots } = parcelFeatures(drawn, '2');
    expect(shapes.features).toHaveLength(2);
    expect(dots.features[1]).toMatchObject({
      geometry: { type: 'Point' },
      properties: { id: '2', colour: '#123456', picked: true },
    });
  });

  it('a parcel with no shape is not drawn anywhere', () => {
    const none = { parcel: madeUpParcel(3, JAN_13, null, null, { shape: [] }), colour: '#123456' };
    expect(parcelFeatures([none], null).dots.features).toEqual([]);
  });

  it('adds its layers once, then only changes what they show', () => {
    const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
    const layers = new Set<string>();
    const map = {
      getSource: (id: string) => sources.get(id),
      addSource: (id: string) => void sources.set(id, { setData: vi.fn() }),
      getLayer: (id: string) => layers.has(id),
      addLayer: vi.fn((layer: { id: string }) => void layers.add(layer.id)),
    };
    drawParcels(map as unknown as WellsMap, drawn, null);
    drawParcels(map as unknown as WellsMap, [], null);
    expect(map.addLayer).toHaveBeenCalledTimes(4);
    for (const id of [PARCEL_SHAPES, PARCEL_DOTS])
      expect(sources.get(id)?.setData).toHaveBeenCalledWith({
        type: 'FeatureCollection',
        features: [],
      });
  });
});
