// The one thing a parcel's map shows beside the parcel (F-550-3): the well, the parcel sold, the
// licences, the rigs or the site picked in the tables. Null is the parcel alone.

import { ST37_STATUS_LABELS } from '@grain/domain';

import type { SaleParcel } from '../api/landSales';
import type { AroundWell, NearSite } from '../api/around';
import type { HeldAgreement } from '../api/ground';
import type { FoundReserve, FoundRoad, FoundSite } from './onGround';
import { fullDay, type Outline } from '../home/model';
import { companyName } from '../home/names';
import { away, middleOf, type Change, type Point } from '../home/nearby';
import { AROUND_COLOURS, SATELLITE_PIPES, VIEW_COLOURS } from '../styles/tokens';
import type { WayWell } from './way';
import { STAGES } from './way';
import { shortUwi, SITE_KINDS, TYPE_NAMES, type NearWell } from './around';
import { lineSays, type NearLine } from './lines';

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
  /** Land with an outline of its own: a parcel, or what an agreement covers. */
  land: Outline | null;
  mark: 'well' | 'licence' | 'site';
  colour: string;
  /** It was pressed on the map itself, which then stays where it is. */
  still?: true;
}

const distance = (km: number) => `${km.toFixed(1)} km away`;

export const wellId = (uwi: string) => `well:${uwi}`;

export const showWell = (w: NearWell): Shown => ({
  id: wellId(w.uwi),
  name: shortUwi(w.uwi),
  what: `${w.type === null ? 'Other' : TYPE_NAMES[w.type]} well, ${distance(w.km)}`,
  places: [w.at],
  path: w.path,
  land: null,
  mark: 'well',
  colour: AROUND_COLOURS[w.type ?? 'other'],
});

const STATES: ReadonlyMap<string, string> = new Map(Object.entries(ST37_STATUS_LABELS));

/** A well that is not producing, by its state: only the map has it, not the wells' table. */
export const showIdle = (w: AroundWell, km: number): Shown => ({
  id: wellId(w.uwi),
  name: shortUwi(w.uwi),
  what: `${STATES.get(w.statusClass) ?? 'State not known'}, ${distance(km)}`,
  places: [w.surface],
  path: w.path,
  land: null,
  mark: 'well',
  colour: AROUND_COLOURS.other,
});

/** A well on its way: where it is to be, and its line once one is drilled. */
export const showWay = (w: WayWell): Shown => ({
  id: `way:${w.licence}`,
  name: w.licence,
  what: `${STAGES[w.stage]}, ${distance(w.km)}`,
  places: [w.at],
  path: w.path,
  land: null,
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
    land: sold,
    mark: 'licence',
    colour: AROUND_COLOURS.other,
  };
};

/** An agreement's land, around the parcel or over it. */
export const showHolding = (a: HeldAgreement, company: string, where: string): Shown => {
  const from = a.shape[0]?.[0]?.[0];
  return {
    id: `held:${a.id}`,
    name: company,
    what: `${where.charAt(0).toLowerCase()}${where.slice(1)}${where.endsWith('km') ? ' away' : ''}, agreement ${a.number}`,
    places: from ? [from] : [],
    path: null,
    land: { id: `held:${a.id}`, shape: a.shape, centre: null },
    mark: 'licence',
    colour: AROUND_COLOURS.other,
  };
};

/** Another parcel on offer over the same land. */
export const showOffered = (parcel: SaleParcel): Shown => {
  const at = middleOf(parcel);
  return {
    id: `offered:${parcel.id}`,
    name: parcel.contractNo,
    what: `on offer ${fullDay(parcel.saleDate)}`,
    places: at ? [at] : [],
    path: null,
    land: parcel,
    mark: 'licence',
    colour: AROUND_COLOURS.other,
  };
};

export const showSite = (site: NearSite, km: number): Shown => ({
  id: `site:${site.id}`,
  // The list prints names in capitals; only the letters' case changes, as for a company.
  name: site.name === null ? '– no name given' : companyName(site.name),
  what: `${SITE_KINDS[site.gathers]}, ${distance(km)}`,
  places: [site.at],
  path: null,
  land: null,
  mark: 'site',
  colour: AROUND_COLOURS[site.gathers === 'gas' || site.gathers === 'plant' ? 'gas' : 'oil'],
});

/** A pipeline, by its place nearest the parcel; the map draws the line itself with the others. */
export const showLine = (name: string, { pipe, km, at }: NearLine): Shown => ({
  id: `line:${String(pipe.id)}`,
  name,
  what: `${lineSays(pipe).toLowerCase()}, ${km === 0 ? 'on the parcel' : distance(km)}`,
  places: [at],
  path: null,
  land: null,
  mark: 'site',
  colour: SATELLITE_PIPES[pipe.carries],
});

const awayOr = (km: number) => (km === 0 ? 'on the parcel' : distance(Math.max(km, 0.1)));

/** The nearest road of Alberta's map or of the picture, by its place nearest the parcel. */
export const showRoad = (of: 'map' | 'picture', { km, at, seen }: FoundRoad): Shown => ({
  id: `road:${of}`,
  name: of === 'map' ? 'Road on Alberta’s map' : 'Road, picture only',
  what: `${awayOr(km)}${of === 'picture' && seen !== null ? `, seen ${fullDay(seen)}` : ''}`,
  places: [at],
  path: null,
  land: null,
  mark: 'site',
  colour: of === 'map' ? VIEW_COLOURS.road : VIEW_COLOURS.seen,
});

export const showCleared = ({ id, wells, hectares, km, at, seen }: FoundSite): Shown => ({
  id,
  name: wells > 0 ? 'Cleared site with wells' : 'Cleared site, no well listed',
  what: `${wells > 0 ? `${String(wells)} ${wells === 1 ? 'well' : 'wells'}, ` : ''}${hectares.toFixed(1)} ha, ${awayOr(km)}, seen ${fullDay(seen)}`,
  places: [at],
  path: null,
  land: null,
  mark: 'site',
  colour: wells > 0 ? VIEW_COLOURS.road : VIEW_COLOURS.seen,
});

export const showReserve = ({ id, name, shape, km }: FoundReserve): Shown => ({
  id,
  name,
  what: `First Nations reserve, ${awayOr(km)}`,
  places: [],
  path: null,
  land: { id, shape, centre: null },
  mark: 'licence',
  colour: AROUND_COLOURS.other,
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
    land: null,
    mark: 'licence',
    colour: AROUND_COLOURS.licence,
  };
};
