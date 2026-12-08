// The layers "Add a layer" offers (F-481; the board "Add a layer: search, scroll, a plus and Add &
// filter (made-up records)"): one list, the layers the console can draw first, then the data the
// platform holds that no layer draws yet, each marked "Not built yet". The search runs over this fixed
// list in memory: nothing is asked for and nothing is sent.

import type { LayerKey } from './column';

export interface CatalogueEntry {
  /** The console's layer, or null for data no layer draws yet. */
  key: LayerKey | null;
  name: string;
  /** What kind of data it is, shown on the row's right. */
  kind: string;
  /** Its fields, found by the search. */
  fields: readonly string[];
}

const BUILT: readonly CatalogueEntry[] = [
  { key: 'forms', name: 'Formations', kind: 'Geology', fields: ['Formation', 'Pool', 'Zone'] },
  {
    key: 'sales',
    name: 'Land sales',
    kind: 'Land',
    fields: ['Sale date', 'Rights', 'Bonus', 'Hectares'],
  },
  {
    key: 'pipes',
    name: 'Pipelines',
    kind: 'Infrastructure',
    fields: ['Substance', 'Status', 'Licensee', 'Outside diameter'],
  },
  {
    key: 'wells',
    name: 'Wells',
    kind: 'Wells',
    fields: ['Status', 'Operator', 'Spud date', 'Licence number'],
  },
];

const NOT_BUILT: readonly CatalogueEntry[] = [
  {
    key: null,
    name: 'Drilling rigs',
    kind: 'Daily lists',
    fields: ['Rig number', 'Contractor', 'Well licence'],
  },
  {
    key: null,
    name: 'Facilities',
    kind: 'Infrastructure',
    fields: ['Facility type', 'Operator', 'Status'],
  },
  { key: null, name: 'Fields and pools', kind: 'Geology', fields: ['Field', 'Pool', 'Formation'] },
  { key: null, name: 'Frac jobs', kind: 'Completions', fields: ['Fluid', 'Proppant', 'Stages'] },
  { key: null, name: 'Land held', kind: 'Land', fields: ['Agreement', 'Holder', 'Expiry'] },
  {
    key: null,
    name: 'Licence transfers',
    kind: 'Daily lists',
    fields: ['From', 'To', 'Licence number'],
  },
  {
    key: null,
    name: 'Licences issued',
    kind: 'Daily lists',
    fields: ['Licensee', 'Licence number', 'Purpose'],
  },
  { key: null, name: 'Production', kind: 'Production', fields: ['Oil', 'Gas', 'Water', 'Month'] },
];

/** The whole list, in the order shown: the layers that can be added first, each part by name. */
export const CATALOGUE: readonly CatalogueEntry[] = [...BUILT, ...NOT_BUILT];

/** The longest search kept: the input refuses more. */
export const SEARCH_MAX = 100;

export interface Found {
  entry: CatalogueEntry;
  /** The fields the search found, where it matched no name or kind; empty otherwise. */
  fieldHits: readonly string[];
}

/**
 * The entries a search finds, in the list's order: those whose name or kind holds the words, then
 * also those whose fields do (with the fields named). Case is ignored; the search is trimmed and cut
 * to its limit. An empty search finds every entry.
 */
export function findLayers(search: string): Found[] {
  const q = search.slice(0, SEARCH_MAX).trim().toLowerCase();
  const out: Found[] = [];
  for (const entry of CATALOGUE) {
    if (!q || `${entry.name} ${entry.kind}`.toLowerCase().includes(q)) {
      out.push({ entry, fieldHits: [] });
      continue;
    }
    const fieldHits = entry.fields.filter((f) => f.toLowerCase().includes(q));
    if (fieldHits.length) out.push({ entry, fieldHits });
  }
  return out;
}
