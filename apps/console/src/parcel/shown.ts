// The one thing a parcel's map shows beside the parcel (F-550-3): the well, the parcel sold, the
// licences, the rigs or the site picked in the tables. Null is the parcel alone.

import type { SaleParcel } from '../api/landSales';
import type { NearSite } from '../api/around';
import { fullDay } from '../home/model';
import { companyName } from '../home/names';
import { away, middleOf, type Change, type Point } from '../home/nearby';
import { AROUND_COLOURS } from '../styles/tokens';
import type { WayWell } from './way';
import { STAGES } from './way';
import { GATHERS, shortUwi, TYPE_NAMES, type NearWell } from './around';

export interface Shown {
  /** Its kind and its own ID: the rows of the same thing are marked together. */
  id: string;
  name: string;
  /** What it is, to read after its name. */
  what: string;
  /** Where it is: each place a dot, but a parcel's, which is its outline. */
  places: readonly Point[];
  /** A well's drilled line. */
  path: readonly Point[] | null;
  sold: SaleParcel | null;
  mark: 'well' | 'licence' | 'site';
  colour: string;
}

const distance = (km: number) => `${km.toFixed(1)} km away`;

export const wellId = (uwi: string) => `well:${uwi}`;

export const showWell = (w: NearWell): Shown => ({
  id: wellId(w.uwi),
  name: shortUwi(w.uwi),
  what: `${w.type === null ? 'Other' : TYPE_NAMES[w.type]} well, ${distance(w.km)}`,
  places: [w.at],
  path: w.path,
  sold: null,
  mark: 'well',
  colour: AROUND_COLOURS[w.type ?? 'other'],
});

/** A well on its way: where it is to be, and its line once one is drilled. */
export const showWay = (w: WayWell): Shown => ({
  id: `way:${w.licence}`,
  name: w.licence,
  what: `${STAGES[w.stage]}, ${distance(w.km)}`,
  places: [w.at],
  path: w.path,
  sold: null,
  mark: 'licence',
  colour: AROUND_COLOURS.licence,
});

export const showSold = (sold: SaleParcel, km: number): Shown => {
  const at = middleOf(sold);
  return {
    id: `sold:${sold.id}`,
    name: sold.contractNo,
    what: `sold ${fullDay(sold.saleDate)}, ${distance(km)}`,
    places: at ? [at] : [],
    path: null,
    sold,
    mark: 'licence',
    colour: AROUND_COLOURS.other,
  };
};

export const showSite = (site: NearSite, km: number): Shown => ({
  id: `site:${site.id}`,
  // The list prints names in capitals; only the letters' case changes, as for a company.
  name: site.name === null ? '– no name given' : companyName(site.name),
  what: `${GATHERS[site.gathers]} site, ${distance(km)}`,
  places: [site.at],
  path: null,
  sold: null,
  mark: 'site',
  colour: AROUND_COLOURS[site.gathers === 'gas' ? 'gas' : 'oil'],
});

/** A line of What changed: the parcel it says was sold, or the places of its licences or rigs. */
export const showChange = (change: Change, past: readonly SaleParcel[]): Shown => {
  const sold =
    change.kind === 'result' && past.find((p) => change.id.startsWith(`result:${p.id}:`));
  if (sold) return showSold(sold, change.km);
  return {
    id: change.id,
    name: change.name,
    what: `${change.what}, ${away(change)} away`,
    places: change.places,
    path: null,
    sold: null,
    mark: 'licence',
    colour: AROUND_COLOURS.licence,
  };
};
