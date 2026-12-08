// The wells answer, in the shape of the Worker's `GET /api/v1/petroleum/st37/wells` as the
// workspace's contract gives it (docs/contracts/map-workspace.md, section 3): only the fields the
// workspace reads. A layer reads one source, the made-up records or the route, never both.

import type { St37StatusClass } from '@grain/domain';

/** A box in degrees, west < east and south < north, inside -180..180 and -90..90. */
export interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface WellRow {
  uwi: string;
  licenceNumber: string;
  wellName: string | null;
  licensee: string | null;
  /** One of the seven, as the Worker classifies them; anything else is never drawn. */
  statusClass: St37StatusClass;
  /** The AER's fluid of the string the loader chose, in its words (`Crude oil`); absent reads as null (F-510-3a). */
  statusFluid?: string | null;
  /** The AER's type of that string (`Injection`, `Source`); absent reads as null. */
  statusType?: string | null;
  /** The AER's two-digit mode of that string; absent reads as null. The route does not send it yet (F-511). */
  statusMode?: string | null;
  spudDate: string | null;
  totalDepthM: number | null;
  surface: [number, number] | null;
  path: [number, number][] | null;
  /** The bottom hole the publisher gives, or null: a marker presented as one is drawn here only. */
  bottom: [number, number] | null;
  /** Where a well with no drilled path is planned to end, or null: never a line to nowhere. */
  plannedBottom: [number, number] | null;
  /** The pool's code, which with `poolName` names the pool (F-475-5); null when not given. */
  poolCode: number | null;
  /** The field's code; with `poolCode` it names the pool, since one pool code is used in many fields (F-485). Absent reads as null. */
  fieldCode?: number | null;
  fieldName: string | null;
  poolName: string | null;
  /** The play the well was loaded under (`duvernay`), or null or absent; with `poolCode` it places a pool (F-475-5b). */
  formation?: string | null;
}

export interface WellsAnswer {
  source: {
    name: string;
    /** When the newest load was written (an ISO time). */
    loadedAt: string;
    /** The date of the publisher's file of the newest load, or null. */
    sourceDate: string | null;
    area: Box | null;
    licenceSource: string | null;
  };
  formations: unknown[];
  truncated: boolean;
  wells: WellRow[];
}

/** The most wells one answer holds (the route's own limit). */
export const WELLS_LIMIT = 20_000;

/** One month's oil per well. Only the made-up records have it (gap G1; B-1 on real data). */
export interface OilMonth {
  /** `YYYY-MM`. */
  month: string;
  /** The unit as an answer names it (`m3`). */
  unit: string;
  preliminary: boolean;
  /** When the month was loaded (`YYYY-MM-DD`). */
  loadedOn: string;
  /** The oil of each well by UWI; null or absent is unknown, never zero. */
  oil: ReadonlyMap<string, number | null>;
}

export interface WellsSource {
  /** Says on screen that the records are made up. */
  readonly madeUp: boolean;
  wellsInBox(box: Box, signal: AbortSignal): Promise<WellsAnswer>;
  /** Absent on a source that has no month of oil per well. */
  readonly oilMonth?: OilMonth;
  /**
   * The whole layer in one answer, for the table's "All" (F-456-7). Only a source that holds every
   * well in memory gives it: the made-up records. The route answers one box at a time, so a source
   * on the route leaves it out, and the table offers "In view" only.
   */
  allWells?(): WellsAnswer;
}
