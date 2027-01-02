// What the nearby wells made in their first year, and how much less in each year after (F-552-6): what
// the parcel's value starts from. Only wells in a zone offered, and only years with every month known:
// a month not known leaves the year out, never counted as zero.

import { BBL_PER_M3, RIGHTS_SCALE, zoneOfWellPool } from '@grain/domain';

import type { SaleParcel } from '../api/landSales';
import { median } from '../home/nearby';
import { addMonths, type ProductionAnswer } from '../wells/production';
import { MIDDLE_OF, startOf, type NearWell } from './around';
import { firstYearRead } from './chosen';
import { onScale, wordsOf } from './holders';
import type { WellsState } from './useAround';

/** The Duvernay's place among the Survey's zones: the one the companies' figures are for. */
export const DUVERNAY = 68;

/** The zones offered, by their place among the Survey's; null when the notice's words are not settled. */
export const zonesOffered = (parcel: SaleParcel) => zonesIn(wordsOf(parcel));
function zonesIn(words: readonly string[]): ReadonlySet<number> | null {
  const reaches = words.length === 0 ? null : onScale(words);
  if (!reaches) return null;
  return new Set([...reaches].filter(([, much]) => much !== 'none').map(([zone]) => zone));
}

/**
 * Those of them whose wells' first year the value starts from. The companies' costs are of Duvernay
 * wells: where it is offered, so are the wells counted. None while the notice's words are not settled.
 */
export function zonesCounted(words: readonly string[]): ReadonlySet<number> {
  const offered = zonesIn(words);
  return offered?.has(DUVERNAY) ? new Set([DUVERNAY]) : (offered ?? new Set());
}

const daysIn = (month: string) => {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const LIQUIDS = ['oil', 'condensate'] as const;

/**
 * A well's oil and condensate a day in each whole year on production, in barrels, for as long as every
 * month is known. A product it never made is none; one missing in some months is not known.
 */
export function yearsOf(answer: ProductionAnswer, start: string): number[] {
  const made = LIQUIDS.filter((p) => answer.months.some((m) => m[p] !== null));
  if (made.length === 0) return [];
  const unread = new Set(answer.notRead);
  const months = new Map(answer.months.map((m) => [m.month, m]));
  const years: number[] = [];
  for (let year = 0; ; year += 1) {
    let [volume, days] = [0, 0];
    for (let i = 0; i < 12; i += 1) {
      const month = addMonths(start, year * 12 + i);
      const row = months.get(month);
      if (!row || unread.has(month)) return years;
      for (const p of made) {
        const v = row[p];
        if (v === null) return years;
        volume += v;
      }
      days += daysIn(month);
    }
    years.push((volume / days) * Number(BBL_PER_M3));
  }
}

/** The value a share of the way up a list, between the two it falls between. */
export function quantile(values: readonly number[], share: number): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * share;
  const low = sorted[Math.floor(at)];
  const high = sorted[Math.ceil(at)];
  return low === undefined || high === undefined ? null : low + (high - low) * (at % 1);
}

export interface FirstYear {
  /** They are those started in the months loaded, of the zones offered alone (`chosen.ts`). */
  started: boolean;
  /** The producing wells in the zones offered whose production was read. */
  read: number;
  /** The nearby wells asked for whose production could not be loaded, of any zone. */
  failed: number;
  wells: { well: NearWell; years: number[] }[];
  /** Null under MIDDLE_OF wells. In barrels a day. */
  middle: number | null;
  low: number | null;
  high: number | null;
  /** How much less the second year made than the first, per cent, in the middle well; null under MIDDLE_OF. */
  second: { pct: number; of: number } | null;
  /** The same from each well's last whole year but one to its last, the third or later. */
  after: { pct: number; of: number } | null;
}

function fallOf(pairs: readonly (readonly [number, number])[]) {
  const falls = pairs.filter(([before]) => before > 0).map(([a, b]) => (1 - b / a) * 100);
  const pct = falls.length < MIDDLE_OF ? null : median(falls);
  // Wells that made more, not less, say nothing of how a well falls.
  return pct === null || pct < 0 ? null : { pct, of: falls.length };
}

/** Null while production is asked for, or when the zones offered are not settled. */
export function firstYearOf(parcel: SaleParcel, state: WellsState): FirstYear | null {
  if (state.phase !== 'ready' || state.production === null) return null;
  if (!zonesOffered(parcel)) return null;
  const zones = zonesCounted(wordsOf(parcel));
  const { answer: loaded, production } = state;
  const read = firstYearRead(state.wells, loaded, zones).flatMap((well) => {
    const zone = zoneOfWellPool(well, RIGHTS_SCALE);
    const answer = production.get(well.uwi);
    return zone === null || !answer || !zones.has(zone) ? [] : [{ well, answer }];
  });
  const wells = read.flatMap(({ well, answer }) => {
    const start = startOf(well, answer);
    const years = start?.first ? yearsOf(answer, start.month) : [];
    return years.length === 0 ? [] : [{ well, years }];
  });
  const first = wells.flatMap(({ years }) => years.slice(0, 1));
  const enough = first.length >= MIDDLE_OF;
  return {
    started: loaded.near !== null && loaded.productionFrom !== null,
    read: read.length,
    failed: state.failed,
    wells,
    middle: enough ? median(first) : null,
    low: enough ? quantile(first, 0.25) : null,
    high: enough ? quantile(first, 0.75) : null,
    second: fallOf(
      wells.flatMap(({ years: [a, b] }) => (a === undefined || b === undefined ? [] : [[a, b]])),
    ),
    after: fallOf(
      wells.flatMap(({ years }) => {
        const [a, b] = years.slice(-2);
        return years.length < 3 || a === undefined || b === undefined ? [] : [[a, b]];
      }),
    ),
  };
}
