// The zone a parcel's map asks about (F-554): which ones can be chosen, and which one it opens on. The
// zones the table lists where the survey's model has the land; else those the notices name most often
// and the ones offered, on the scale the rights are read on.

import { formationZone, RIGHTS_SCALE } from '@grain/domain';

import type { SaleParcel } from '../api/landSales';
import { MAIN_ZONES, tellingRows, type Rights } from './ground';
import { onScale, wordsOf } from './holders';

/** The Duvernay: what the platform began with, and what is asked about first where it is offered. */
const FIRST = 68;

export interface ZoneChoice {
  zone: number;
  name: string;
  offered: boolean;
}

export function zoneChoices(parcel: SaleParcel, rights: Rights | null): ZoneChoice[] {
  if (rights)
    return tellingRows(rights.rows).map((r) => ({
      zone: r.zone,
      name: r.name,
      offered: r.offered === 'all' || r.offered === 'part',
    }));
  const offered = onScale(wordsOf(parcel));
  return [...MAIN_ZONES]
    .filter((zone) => RIGHTS_SCALE.has(zone))
    .flatMap((zone) => {
      const name = formationZone(zone)?.short;
      return name === undefined
        ? []
        : [{ zone, name, offered: (offered?.get(zone) ?? 'none') !== 'none' }];
    });
}

export const firstZone = (choices: readonly ZoneChoice[]): number | null =>
  (
    choices.find((c) => c.zone === FIRST && c.offered) ??
    choices.find((c) => c.offered && MAIN_ZONES.has(c.zone)) ??
    choices.find((c) => c.offered) ??
    choices.find((c) => c.zone === FIRST) ??
    choices[0]
  )?.zone ?? null;
