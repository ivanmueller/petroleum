// The wells on their way beside a parcel (F-552-3): each licence once, put together by its number from
// the daily list of new licences, the daily drilling list and the wells' file. How far along is only
// what one of them says; what none says is never guessed.

import type { AroundWell, AroundWells } from '../api/around';
import type { DailyLists } from '../api/lists';
import { shortDay } from '../home/model';
import { companyName } from '../home/names';
import { kilometres, NEAR_KM, type Point } from '../home/nearby';
import { yearsBefore } from '../home/useNearby';

/** In order; the last is where a well leaves this list for the wells nearby. */
export const STAGES = ['Licensed', 'Drilling started', 'Drilled', 'Producing'] as const;

export interface WayWell {
  licence: string;
  company: string | null;
  /** Its place in STAGES: never the last. */
  stage: 0 | 1 | 2;
  /** What its own record says that of it. */
  why: string;
  /** The newest thing dated, and what it was. */
  news: { day: string; what: string } | null;
  km: number;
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

/** The closest first (the board). */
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
          ...(drilled
            ? { stage: 2, why: 'Drilled and waiting to produce, in the list of wells' }
            : rig
              ? { stage: 1, why: 'A rig was listed at it, and may have left since' }
              : well?.statusClass === 'drilling'
                ? { stage: 1, why: 'Being drilled, in the list of wells' }
                : well?.spudDate != null
                  ? { stage: 1, why: 'Its drilling has a first day in the list of wells' }
                  : { stage: 0, why: 'No rig is listed at it in the lists held' }),
          news: news[0] ?? null,
          km,
        },
      ];
    })
    .sort((a, b) => a.km - b.km || a.licence.localeCompare(b.licence));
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

/** "Nov 2 to 15 or Nov 21 to Jan 1"; null with none. */
export function gapsText(gaps: readonly { from: string; to: string }[]): string | null {
  const said = gaps.map(({ from, to }) =>
    from.slice(0, 7) === to.slice(0, 7)
      ? `${shortDay(from)} to ${String(Number(to.slice(8)))}`
      : `${shortDay(from)} to ${shortDay(to)}`,
  );
  const last = said.pop();
  if (last === undefined) return null;
  return said.length === 0 ? last : `${said.join(', ')} or ${last}`;
}
