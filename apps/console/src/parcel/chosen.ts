// Which of the wells around a parcel have their production asked for (F-569-5b). Where the wells near
// parcels are loaded, whatever their zone (`near`), the 24 are chosen after what can be compared is
// known, for each comparison; until then, they are the closest 24 whatever they are, as before.

import { placeOfWell, RIGHTS_SCALE } from '@grain/domain';

import type { AroundWells } from '../api/around';
import type { NearWell } from './around';

/** The most wells whose production is asked for, for one comparison. */
export const WELLS_ASKED = 24;

type Loaded = Pick<AroundWells, 'near' | 'productionFrom'>;

/** The one zone a well makes oil or gas from, of every zone there is; null when mixed or not settled. */
export function comparedIn(well: NearWell): number | null {
  const place = placeOfWell(well, RIGHTS_SCALE);
  return well.type !== null && place.kind === 'zone' ? place.zone : null;
}

/** Its start can be in the months loaded: a well spudded before the first of them has none that is known. */
const canStart = ({ spudDate }: NearWell, { productionFrom }: Loaded) =>
  productionFrom === null || (spudDate !== null && spudDate >= `${productionFrom}-01`);

/** The closest wells whose rates the page lists and takes a middle of, be their zones what they are. */
export const closestRead = (wells: readonly NearWell[], loaded: Loaded): NearWell[] =>
  (loaded.near === null ? wells : wells.filter((w) => comparedIn(w) !== null)).slice(
    0,
    WELLS_ASKED,
  );

/** Those whose first year is looked for: in the zones compared, started in the months loaded. */
export const firstYearRead = (
  wells: readonly NearWell[],
  loaded: Loaded,
  zones: ReadonlySet<number>,
): NearWell[] =>
  (loaded.near === null
    ? wells
    : wells.filter((w) => zones.has(comparedIn(w) ?? -1) && canStart(w, loaded))
  ).slice(0, WELLS_ASKED);

/** All of both, each once, the closest first. */
export function askedFor(
  wells: readonly NearWell[],
  loaded: Loaded,
  zones: ReadonlySet<number>,
): NearWell[] {
  const asked = new Set([...closestRead(wells, loaded), ...firstYearRead(wells, loaded, zones)]);
  return wells.filter((w) => asked.has(w));
}

/** Those a chart answers for: the ones read, and those with no start in the months loaded. */
export function drawnFrom(wells: readonly NearWell[], loaded: Loaded): NearWell[] {
  const read = new Set(sideBySide(wells, loaded));
  return wells.filter((w) => w.type !== null && (read.has(w) || !canStart(w, loaded)));
}

/** Of the same, the closest whose latest rate the Wells page lists, whenever they started (F-575). */
export function listedRead(wells: readonly NearWell[], loaded: Loaded): NearWell[] {
  const typed = wells.filter((w) => w.type !== null);
  return loaded.near === null ? typed : typed.slice(0, WELLS_ASKED);
}

/** Of the wells of one zone, or of those listed, the ones set side by side on the Wells page. */
export function sideBySide(wells: readonly NearWell[], loaded: Loaded): NearWell[] {
  const typed = wells.filter((w) => w.type !== null);
  return loaded.near === null
    ? typed
    : typed.filter((w) => canStart(w, loaded)).slice(0, WELLS_ASKED);
}
