// The regulator's daily lists as a parcel's Wells reads them (F-552-3): the same two answers as
// activity.ts, for as long back as the Worker offers, with each list's own newest day, the days a
// drilling list is held for, and what a licensed well is for. Refused whole when out of shape.

import {
  licenceOf,
  parseLicences,
  parseRigs,
  parseUnplacedRigs,
  type Licence,
  type Rig,
} from './activity';

/** The longest the Worker offers. */
export const LIST_DAYS = 90;

export interface DailyLists {
  /** `type` is what the well is for, as published: PRODUCTION, DISPOSAL, OBSERVATION. */
  licences: (Licence & { type: string })[];
  /** `at` is null where the list's own row could not be placed: its licence may be. */
  rigs: (Omit<Rig, 'at'> & { at: Rig['at'] | null })[];
  /** The first and the last day new licences are held for, and the last of the drilling lists. */
  licencesFrom: string | null;
  licencesTo: string | null;
  rigsTo: string | null;
  /** Each day a drilling list is held for, the oldest first. */
  rigDays: string[];
  /** Rows no place is known for, anywhere in the province. */
  unplaced: number;
  truncated: boolean;
}

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function parseLists(licences: unknown, rigs: unknown): DailyLists | null {
  const st1 = parseLicences(licences, ['wellType']);
  const st49 = parseRigs(rigs);
  const unplaced = parseUnplacedRigs(rigs);
  if (!st1 || !st49 || !unplaced) return null;
  const days: unknown = (rigs as { listDates?: unknown }).listDates;
  if (!Array.isArray(days) || !days.every(isDay)) return null;
  return {
    licences: st1.rows.map((row) => ({ ...licenceOf(row), type: row.text('wellType') })),
    rigs: [...st49.rigs, ...unplaced.map((rig) => ({ ...rig, at: null }))],
    licencesFrom: st1.rows.reduce<string | null>(
      (first, { day }) => (first !== null && first < day ? first : day),
      null,
    ),
    licencesTo: st1.latest,
    rigsTo: st49.latest,
    rigDays: [...days].sort(),
    unplaced: st1.unplaced + st49.unplaced,
    truncated: st1.truncated || st49.truncated,
  };
}
