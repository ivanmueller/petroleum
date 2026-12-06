// The Formations layer's answer (F-475-5a; the contract, section 3a): one formation's outline and,
// where the source has them, its zones. A layer reads one source, the made-up records or the real
// one (5c), never both. Nothing here is sent anywhere.

import type { BaseMapKind } from '../map/baseMap';

/** A point `[lon, lat]` in degrees. */
export type Point = [number, number];
/** A closed ring: its first and last points are the same, four points at least. */
export type Ring = Point[];
/** One polygon: its outer ring, then any holes (the Survey's outlines have holes where the formation is absent). */
export type Polygon = Ring[];

export interface Zone {
  /** How many drilled wells the zone holds (a count, never a name: G8). */
  wells: number;
  ring: Ring;
}

export interface FormationAnswer {
  outline: Polygon[];
  /**
   * The zones of this formation. `null` is not available (the source has none for it): its outline
   * is still drawn. A list, even an empty one, is what the source holds (F-475-5a-D1-05).
   */
  zones: Zone[] | null;
  /** When the zones were made, or null where they are unknown or not available. */
  zonesDate: string | null;
}

export interface FormationsSource {
  /** Says on screen that the outlines and zones are made up. */
  readonly madeUp: boolean;
  /** One formation, by its key (`FORMATION_OUTLINES`). A refusal or an invalid answer is a failure. */
  formation(key: string, signal: AbortSignal): Promise<unknown>;
}

/** The tone of the map under the layer chooses its colours. */
export type Tone = BaseMapKind;
