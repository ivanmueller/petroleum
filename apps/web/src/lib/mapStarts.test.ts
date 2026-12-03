import { mapSettingsSchema } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import { MAP_STARTS, mapStart, startLayers } from './mapStarts';

// The home page's starting points (F-426): each one only what the map can do.

describe('MAP_STARTS', () => {
  it('holds only settings the map accepts, under unique, well-formed keys', () => {
    for (const start of MAP_STARTS) {
      expect(mapSettingsSchema.parse(start.settings)).toEqual(start.settings);
      expect(start.key).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(start.name.length).toBeGreaterThan(0);
      expect(startLayers(start).length).toBeGreaterThan(0);
    }
    expect(new Set(MAP_STARTS.map((s) => s.key)).size).toBe(MAP_STARTS.length);
  });

  it('turns on operating gas pipelines with both filters set, so lines are drawn (F-426-D1-02)', () => {
    expect(mapStart('gas-pipelines')?.settings.pipelines).toEqual({
      on: true,
      statuses: ['Operating'],
      substances: ['gas'],
    });
  });

  it('shows only held Duvernay sales, and only expiring Crown agreements (F-426-R1-02, -03)', () => {
    expect(mapStart('duvernay')?.settings.sales?.states).toEqual(['sold', 'no_offers']);
    expect(mapStart('land-expiring')?.settings.land).toEqual({
      on: true,
      kinds: ['agreements'],
      terms: ['expiring'],
    });
  });

  it('finds a starting point by its key, and nothing for any other', () => {
    expect(mapStart('recent-rigs')?.name).toBe('Recent rig activity');
    expect(mapStart('nonsense')).toBeNull();
    expect(mapStart(null)).toBeNull();
  });

  it('names the layers a starting point turns on, as the map names them', () => {
    const duvernay = mapStart('duvernay');
    expect(duvernay && startLayers(duvernay)).toEqual(['Land sales', 'Wells & licences']);
  });
});
