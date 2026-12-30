// The wells on their way beside a parcel (F-552-3): each licence once, put together by its number from
// the daily list of new licences, the daily drilling list and the wells' file. How far along is only
// what one of them says; what none says is never guessed.

import type { AroundWell, AroundWells } from '../api/around';
import type { DailyLists } from '../api/lists';
import { companyName, zoneName } from '../home/names';
import { kilometres, NEAR_KM, type Point } from '../home/nearby';
import { yearsBefore } from '../home/useNearby';

/** In order; the last is where a well leaves this list for the wells nearby. */
export const STAGES = ['Licensed', 'Drilling started', 'Drilled', 'Producing'] as const;

export interface WayWell {
  licence: string;
  company: string | null;
  zone: string | null;
  /** Its place in STAGES: never the last. */
  stage: 0 | 1 | 2;
  /** The newest thing dated, and what it was. */
  news: { day: string; what: string } | null;
  at: Point;
  path: Point[] | null;
  km: number;
  /** Which of the three it is in. */
  found: { licences: boolean; rigs: boolean; file: boolean };
}

/** Made oil or gas once, or closed: not on its way. */
const OVER = new Set(['producing', 'inactive', 'suspended', 'abandoned']);
/** PRODUCTION and PRODUCTION (SCHEME); not a well to dispose, inject, observe or test oil sands. */
const TO_PRODUCE = /^PRODUCTION\b/;

const newest = <T extends { licenceNumber: string; day: string }>(rows: readonly T[]) => {
  const kept = new Map<string, T>();
  for (const row of rows) {
    const before = kept.get(row.licenceNumber);
    if (!before || row.day > before.day) kept.set(row.licenceNumber, row);
  }
  return kept;
};
const given = (text: string | null | undefined) => (text?.trim() ? text : null);

/** The furthest along first, then the newest. */
export function wellsOnTheWay(
  at: Point,
  answer: AroundWells,
  lists: DailyLists,
  today: string,
): WayWell[] {
  const licences = newest(lists.licences);
  const rigs = newest(lists.rigs);
  const legs = new Map<string, AroundWell[]>();
  for (const w of answer.wells)
    legs.set(w.licenceNumber, [...(legs.get(w.licenceNumber) ?? []), w]);
  const since = yearsBefore(today, 1);
  const recent = (w: AroundWell) => (w.licenceDate ?? '') >= since || (w.spudDate ?? '') >= since;
  return [...new Set([...licences.keys(), ...rigs.keys(), ...legs.keys()])]
    .flatMap((licence): WayWell[] => {
      const issued = licences.get(licence);
      const rig = rigs.get(licence);
      const own = legs.get(licence) ?? [];
      if (issued && !TO_PRODUCE.test(issued.type.trim())) return [];
      if (own.some((w) => OVER.has(w.statusClass))) return [];
      // A licence left unused for years is not on its way.
      if (!issued && !rig && !own.some(recent)) return [];
      const drilled = own.find((w) => w.statusClass === 'awaiting');
      const well = drilled ?? own.find((w) => w.statusClass === 'drilling') ?? own[0];
      const place = well?.surface ?? rig?.at ?? issued?.at;
      if (!place) return [];
      const km = kilometres(at, place);
      if (km > NEAR_KM) return [];
      const company = given(rig?.company) ?? given(issued?.company) ?? given(well?.licensee);
      const zone =
        given(issued?.zone) ?? given(rig?.zone) ?? given(well?.planned) ?? given(well?.poolName);
      const news = [
        ...own.flatMap((w) => [
          ...(w.licenceDate === null ? [] : [{ day: w.licenceDate, what: 'Licensed' }]),
          ...(w.spudDate === null ? [] : [{ day: w.spudDate, what: 'Spud' }]),
        ]),
        ...(issued ? [{ day: issued.day, what: 'Licensed' }] : []),
        ...(rig ? [{ day: rig.day, what: 'Rig listed' }] : []),
      ].sort((a, b) => b.day.localeCompare(a.day));
      return [
        {
          licence,
          company: company === null ? null : companyName(company),
          zone:
            zone === null
              ? well?.formation != null
                ? (answer.plays.get(well.formation) ?? null)
                : null
              : zoneName(zone),
          stage: drilled
            ? 2
            : rig || well?.statusClass === 'drilling' || well?.spudDate != null
              ? 1
              : 0,
          news: news[0] ?? null,
          at: place,
          path: well?.path ?? null,
          km,
          found: { licences: !!issued, rigs: !!rig, file: own.length > 0 },
        },
      ];
    })
    .sort(
      (a, b) =>
        b.stage - a.stage ||
        (b.news?.day ?? '').localeCompare(a.news?.day ?? '') ||
        a.licence.localeCompare(b.licence),
    );
}

const DAY = 86_400_000;
const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

/** The stretches of more than a long weekend no drilling list is held for: first and last day. */
export function gapsIn(days: readonly string[]): { from: string; to: string }[] {
  return days.flatMap((day, i) => {
    const next = days[i + 1];
    return next !== undefined && Date.parse(next) - Date.parse(day) > 4 * DAY
      ? [{ from: dayAfter(day, 1), to: dayAfter(next, -1) }]
      : [];
  });
}
