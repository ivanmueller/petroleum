import { MAP_SECTION_NAMES, type MapSection, type MapSettings } from '@grain/domain';

/**
 * The home page's "Start from" library (F-426): fixed starting points, each a set of the map's
 * own settings applied once when the map opens at `/map?start=<key>`, through the same path as
 * the Ask the map bar. Each says only what the map does with it: a test checks every set
 * against the map's settings, and the words were checked against what each layer draws
 * (F-426-D1-01 to -03).
 */
export interface MapStart {
  key: string;
  name: string;
  /** One line: what the map shows once it opens. */
  description: string;
  settings: MapSettings;
}

export const MAP_STARTS: readonly MapStart[] = [
  {
    key: 'duvernay',
    name: 'Duvernay',
    description:
      'Zooms to the Duvernay: every well in its area, and the land sales held in the last year whose rights include it.',
    settings: {
      open: 'wells',
      goTo: 'duvernay',
      wells: { on: true, play: 'duvernay' },
      // Held sales only: the default states include upcoming parcels (F-426-R1-02).
      sales: { on: true, rights: 'duvernay', period: '1', states: ['sold', 'no_offers'] },
    },
  },
  {
    key: 'land-expiring',
    name: 'Land expiring',
    description: 'Crown agreements whose term ends within 12 months, where land is loaded.',
    // Agreements only: the expiry filter does not apply to offsets or freehold (F-426-R1-03).
    settings: { open: 'land', land: { on: true, kinds: ['agreements'], terms: ['expiring'] } },
  },
  {
    key: 'recent-rigs',
    name: 'Recent rig activity',
    description:
      'Each rig at its latest reported start within 30 days; the AER does not report when a rig leaves.',
    settings: { open: 'rigs', rigs: { on: true, period: 'now' } },
  },
  {
    key: 'gas-pipelines',
    name: 'Operating gas pipelines',
    description: 'Pipelines the AER lists as operating and carrying natural gas.',
    settings: {
      open: 'pipelines',
      pipelines: { on: true, statuses: ['Operating'], substances: ['gas'] },
    },
  },
  {
    key: 'gas-prices',
    name: 'Gas prices',
    description: 'The province’s gas reference price by month, beside the map.',
    settings: { open: 'prices', prices: { on: true, product: 'gas' } },
  },
];

/** The starting point of a key, or null for a key not in the library. */
export function mapStart(key: string | null): MapStart | null {
  return MAP_STARTS.find((start) => start.key === key) ?? null;
}

/** The layers a starting point turns on, by the map's own names, in the side card's order. */
export function startLayers(start: MapStart): string[] {
  const on = (Object.keys(MAP_SECTION_NAMES) as MapSection[]).filter(
    (section) => (start.settings[section] as { on?: boolean } | undefined)?.on === true,
  );
  return on.map((section) => MAP_SECTION_NAMES[section]);
}
